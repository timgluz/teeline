use std::sync::Arc;

use std::time::Duration;

use async_trait::async_trait;
use teeline::tsp::{DistanceBackend, opt_tour, tsplib, validate_tour};

use crate::models::{request::TourValidationRequest, response::TourValidationResponse};

pub const DEFAULT_TSPLIB_BASE_URL: &str = "https://static.tspsolver.com/tsplib";
const MAX_PROBLEM_ID_LEN: usize = 100;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ProblemSourceError {
    InvalidProblemId(String),
    HttpStatus(u16),
    Request(String),
}

impl std::fmt::Display for ProblemSourceError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::InvalidProblemId(msg) => write!(f, "{msg}"),
            Self::HttpStatus(status) => write!(f, "problem dataset source returned HTTP {status}"),
            Self::Request(msg) => write!(f, "problem dataset source request failed: {msg}"),
        }
    }
}

impl std::error::Error for ProblemSourceError {}

#[async_trait]
pub trait ProblemSource: Send + Sync {
    async fn fetch_tsplib(&self, problem_id: &str) -> Result<String, ProblemSourceError>;
}

pub struct HttpProblemSource {
    base_url: Arc<str>,
    client: reqwest::Client,
}

impl HttpProblemSource {
    pub fn new(base_url: impl Into<Arc<str>>) -> Self {
        let base_url = base_url.into().trim_end_matches('/').to_string();
        Self {
            base_url: base_url.into(),
            client: reqwest::Client::builder()
                .timeout(Duration::from_secs(10))
                .build()
                .expect("reqwest client with only a timeout configured always builds"),
        }
    }

    pub fn default_source() -> Self {
        Self::new(DEFAULT_TSPLIB_BASE_URL)
    }
}

fn validate_problem_id(problem_id: &str) -> Result<(), ProblemSourceError> {
    let valid = !problem_id.is_empty()
        && problem_id.len() <= MAX_PROBLEM_ID_LEN
        && problem_id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    if valid {
        Ok(())
    } else {
        Err(ProblemSourceError::InvalidProblemId(format!(
            "invalid problem id: {problem_id}"
        )))
    }
}

fn problem_url(base_url: &str, problem_id: &str) -> Result<String, ProblemSourceError> {
    validate_problem_id(problem_id)?;
    Ok(format!(
        "{}/{problem_id}.tsp",
        base_url.trim_end_matches('/')
    ))
}

#[async_trait]
impl ProblemSource for HttpProblemSource {
    async fn fetch_tsplib(&self, problem_id: &str) -> Result<String, ProblemSourceError> {
        let url = problem_url(&self.base_url, problem_id)?;
        let response = self
            .client
            .get(&url)
            .send()
            .await
            .map_err(|e| ProblemSourceError::Request(e.to_string()))?;
        let status = response.status();
        if !status.is_success() {
            return Err(ProblemSourceError::HttpStatus(status.as_u16()));
        }
        response
            .text()
            .await
            .map_err(|e| ProblemSourceError::Request(e.to_string()))
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TourValidationError {
    Invalid(String),
    Unavailable(String),
}

impl std::fmt::Display for TourValidationError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Invalid(msg) | Self::Unavailable(msg) => write!(f, "{msg}"),
        }
    }
}

impl std::error::Error for TourValidationError {}

#[async_trait]
pub trait TourValidationService: Send + Sync {
    async fn validate(
        &self,
        req: &TourValidationRequest,
    ) -> Result<TourValidationResponse, TourValidationError>;
}

pub struct TourValidation<P> {
    source: P,
}

impl<P> TourValidation<P> {
    pub fn new(source: P) -> Self {
        Self { source }
    }
}

#[async_trait]
impl<P: ProblemSource> TourValidationService for TourValidation<P> {
    async fn validate(
        &self,
        req: &TourValidationRequest,
    ) -> Result<TourValidationResponse, TourValidationError> {
        if req.expected_cities == 0 {
            return Err(TourValidationError::Invalid(
                "expected_cities must be positive".to_string(),
            ));
        }
        let parsed =
            opt_tour::parse_uploaded_tour(&req.tour).map_err(TourValidationError::Invalid)?;
        if parsed.route.len() != req.expected_cities || parsed.dimension != req.expected_cities {
            return Err(TourValidationError::Invalid(format!(
                "tour has {} cities but {} expects {}",
                parsed.route.len(),
                req.problem_id,
                req.expected_cities
            )));
        }
        let unique: std::collections::HashSet<usize> = parsed.route.iter().copied().collect();
        if unique.len() != parsed.route.len() {
            return Err(TourValidationError::Invalid(
                "tour contains duplicate city IDs".to_string(),
            ));
        }

        let dataset = self
            .source
            .fetch_tsplib(&req.problem_id)
            .await
            .map_err(|err| match err {
                ProblemSourceError::InvalidProblemId(msg) => TourValidationError::Invalid(msg),
                other => TourValidationError::Unavailable(other.to_string()),
            })?;

        let problem_id = req.problem_id.clone();
        let expected_cities = req.expected_cities;
        let response = tokio::task::spawn_blocking(move || {
            let data = tsplib::read_from_str(&dataset).map_err(|e| {
                TourValidationError::Unavailable(format!(
                    "problem dataset could not be parsed: {e}"
                ))
            })?;
            let dimension = data.len();
            if dimension != expected_cities {
                return Err(TourValidationError::Invalid(format!(
                    "expected {expected_cities} cities but {problem_id} has {dimension}"
                )));
            }
            // A tour cost only reads n edges; a coordinate instance does not need
            // the O(n^2) matrix just to sum them, while EXPLICIT still needs its matrix.
            let backend = if data.has_explicit_weights() {
                DistanceBackend::Matrix
            } else {
                DistanceBackend::OnTheFly
            };
            let problem = data.into_problem(backend).map_err(|e| {
                TourValidationError::Unavailable(format!("problem dataset could not be built: {e}"))
            })?;
            validate_tour(&parsed.route, &problem.cities).map_err(TourValidationError::Invalid)?;
            let tour_cost = problem.distances.tour_length(&parsed.route);
            Ok(TourValidationResponse {
                tour_cost,
                dimension,
                tour: parsed.route,
            })
        })
        .await
        .map_err(|e| {
            TourValidationError::Unavailable(format!("validation task panicked: {e}"))
        })??;
        Ok(response)
    }
}

/// Placeholder service for routers/tests that do not exercise internal routes.
pub struct NullTourValidationService;

#[async_trait]
impl TourValidationService for NullTourValidationService {
    async fn validate(
        &self,
        _req: &TourValidationRequest,
    ) -> Result<TourValidationResponse, TourValidationError> {
        Err(TourValidationError::Unavailable(
            "tour validation service is not configured".to_string(),
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const TINY_TSP: &str = "\
NAME: tiny
TYPE: TSP
DIMENSION: 2
EDGE_WEIGHT_TYPE: EUC_2D
NODE_COORD_SECTION
1 0 0
2 3 4
EOF
";

    struct StaticSource {
        response: Result<String, ProblemSourceError>,
    }

    #[async_trait]
    impl ProblemSource for StaticSource {
        async fn fetch_tsplib(&self, _problem_id: &str) -> Result<String, ProblemSourceError> {
            self.response.clone()
        }
    }

    fn request(tour: &str, expected_cities: usize) -> TourValidationRequest {
        TourValidationRequest {
            problem_id: "tiny".to_string(),
            expected_cities,
            tour: tour.to_string(),
        }
    }

    #[test]
    fn problem_url_accepts_known_id_shapes() {
        assert_eq!(
            problem_url(DEFAULT_TSPLIB_BASE_URL, "berlin52").unwrap(),
            "https://static.tspsolver.com/tsplib/berlin52.tsp"
        );
        assert_eq!(
            problem_url("https://example.test/tsplib/", "kroA100").unwrap(),
            "https://example.test/tsplib/kroA100.tsp"
        );
        assert_eq!(
            problem_url("https://example.test", "ring6_explicit-1").unwrap(),
            "https://example.test/ring6_explicit-1.tsp"
        );
    }

    #[test]
    fn problem_url_rejects_unsafe_ids() {
        for bad in [
            "",
            "../etc/passwd",
            "a/b",
            "a.b",
            "a b",
            "a?b",
            "a#b",
            "ümlaut",
            &"a".repeat(MAX_PROBLEM_ID_LEN + 1),
        ] {
            let err = problem_url(DEFAULT_TSPLIB_BASE_URL, bad).unwrap_err();
            assert!(
                matches!(err, ProblemSourceError::InvalidProblemId(_)),
                "expected InvalidProblemId for {bad:?}, got {err:?}"
            );
        }
    }

    struct CountingSource {
        calls: Arc<std::sync::atomic::AtomicUsize>,
        response: Result<String, ProblemSourceError>,
    }

    #[async_trait]
    impl ProblemSource for CountingSource {
        async fn fetch_tsplib(&self, _problem_id: &str) -> Result<String, ProblemSourceError> {
            self.calls.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            self.response.clone()
        }
    }

    #[tokio::test]
    async fn invalid_tours_fail_before_fetching_the_problem() {
        let calls = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let service = TourValidation::new(CountingSource {
            calls: Arc::clone(&calls),
            response: Ok(TINY_TSP.to_string()),
        });
        for (tour, expected) in [
            ("NAME: x\nTOUR_SECTION\n1\n1\n-1\n", 2),
            ("NAME: x\nTOUR_SECTION\n1\nnope\n-1\n", 2),
            ("TOUR_SECTION\n1\n2\n-1\n", 0),
            ("TOUR_SECTION\n1\n2\n-1\n", 3),
        ] {
            let err = service
                .validate(&request(tour, expected))
                .await
                .unwrap_err();
            assert!(matches!(err, TourValidationError::Invalid(_)));
        }
        assert_eq!(calls.load(std::sync::atomic::Ordering::SeqCst), 0);
    }

    #[tokio::test]
    async fn validate_returns_cost_for_valid_tour() {
        let service = TourValidation::new(StaticSource {
            response: Ok(TINY_TSP.to_string()),
        });
        let result = service
            .validate(&request("NAME: t\nTOUR_SECTION\n1\n2\n-1\nEOF", 2))
            .await
            .unwrap();
        assert_eq!(result.dimension, 2);
        assert_eq!(result.tour, vec![1, 2]);
        assert!((result.tour_cost - 10.0).abs() < f32::EPSILON);
    }

    #[tokio::test]
    async fn validate_maps_invalid_problem_id_to_invalid() {
        let service = TourValidation::new(StaticSource {
            response: Err(ProblemSourceError::InvalidProblemId("bad id".to_string())),
        });
        let err = service
            .validate(&request("TOUR_SECTION\n1\n2\n-1", 2))
            .await
            .unwrap_err();
        assert!(matches!(err, TourValidationError::Invalid(_)));
    }

    #[tokio::test]
    async fn validate_maps_source_failures_to_unavailable() {
        for source_err in [
            ProblemSourceError::HttpStatus(404),
            ProblemSourceError::Request("timeout".to_string()),
        ] {
            let service = TourValidation::new(StaticSource {
                response: Err(source_err),
            });
            let err = service
                .validate(&request("TOUR_SECTION\n1\n2\n-1", 2))
                .await
                .unwrap_err();
            assert!(
                matches!(err, TourValidationError::Unavailable(_)),
                "got {err:?}"
            );
        }
    }

    #[tokio::test]
    async fn http_source_fetches_from_fixed_path() {
        use axum::{Router, routing::get};

        let app = Router::new().route(
            "/tsplib/tiny.tsp",
            get(|| async { TINY_TSP.as_bytes().to_vec() }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            axum::serve(listener, app).await.unwrap();
        });

        let source = HttpProblemSource::new(format!("http://{addr}/tsplib/"));
        let text = source.fetch_tsplib("tiny").await.unwrap();
        assert_eq!(text, TINY_TSP);
        server.abort();
    }

    #[tokio::test]
    async fn http_source_reports_non_success_status() {
        use axum::{Router, http::StatusCode, routing::get};

        let app = Router::new().route(
            "/tsplib/missing.tsp",
            get(|| async { StatusCode::NOT_FOUND }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            axum::serve(listener, app).await.unwrap();
        });

        let source = HttpProblemSource::new(format!("http://{addr}/tsplib"));
        let err = source.fetch_tsplib("missing").await.unwrap_err();
        assert_eq!(err, ProblemSourceError::HttpStatus(404));
        server.abort();
    }
}
