use std::collections::HashMap;
use std::sync::Arc;

use async_trait::async_trait;
use axum::body::Body;
use axum::http::{Request, StatusCode};
use teeline_api::{
    AppState,
    metrics::MetricsState,
    services::{
        NullTourValidationService, ProblemSource, ProblemSourceError, SolverRegistry,
        TourValidation, TourValidationService, TspService,
    },
};
use tower::ServiceExt;

const BERLIN52_TSP: &str = include_str!("../../tests/fixtures/berlin52.tsp");
const BERLIN52_TOUR: &str = include_str!("../../tests/fixtures/berlin52.opt.tour");
const ATT48_TSP: &str = include_str!("../../tests/fixtures/att48.tsp");
const ATT48_TOUR: &str = include_str!("../../tests/fixtures/att48.opt.tour");
const ULYSSES16_TSP: &str = include_str!("../../tests/fixtures/ulysses16.tsp");
const ULYSSES16_TOUR: &str = include_str!("../../tests/fixtures/ulysses16.opt.tour");
const RING6_EXPLICIT_TSP: &str = include_str!("../../tests/fixtures/ring6_explicit.tsp");

struct FixtureSource {
    fixtures: HashMap<&'static str, &'static str>,
    failures: HashMap<&'static str, ProblemSourceError>,
}

impl FixtureSource {
    fn new() -> Self {
        Self {
            fixtures: HashMap::from([
                ("berlin52", BERLIN52_TSP),
                ("att48", ATT48_TSP),
                ("ulysses16", ULYSSES16_TSP),
                ("ring6_explicit", RING6_EXPLICIT_TSP),
            ]),
            failures: HashMap::new(),
        }
    }

    fn failing(problem_id: &'static str, err: ProblemSourceError) -> Self {
        let mut source = Self::new();
        source.fixtures.remove(problem_id);
        source.failures.insert(problem_id, err);
        source
    }
}

#[async_trait]
impl ProblemSource for FixtureSource {
    async fn fetch_tsplib(&self, problem_id: &str) -> Result<String, ProblemSourceError> {
        if let Some(err) = self.failures.get(problem_id) {
            return Err(err.clone());
        }
        self.fixtures
            .get(problem_id)
            .map(|text| (*text).to_string())
            .ok_or_else(|| ProblemSourceError::HttpStatus(404))
    }
}

fn service(source: FixtureSource) -> Arc<dyn TourValidationService> {
    Arc::new(TourValidation::new(source))
}

fn app_with(service: Arc<dyn TourValidationService>, secret: Option<&str>) -> axum::Router {
    let state = AppState {
        solver_service: Arc::new(TspService),
        registry_service: Arc::new(SolverRegistry),
        metrics: Arc::new(MetricsState::new()),
        tour_validation_service: service,
        internal_secret: secret.map(Arc::<str>::from),
    };
    teeline_api::build_router(state, teeline_api::build_api_router())
}

fn request(secret: Option<&str>, problem_id: &str, expected: usize, tour: &str) -> Request<Body> {
    let body = serde_json::json!({
        "problem_id": problem_id,
        "expected_cities": expected,
        "tour": tour,
    });
    let mut builder = Request::builder()
        .method("POST")
        .uri("/internal/tour-validation")
        .header("content-type", "application/json");
    if let Some(secret) = secret {
        builder = builder.header("X-Auth-Secret", secret);
    }
    builder
        .body(Body::from(serde_json::to_vec(&body).unwrap()))
        .unwrap()
}

async fn json_body(response: axum::response::Response) -> serde_json::Value {
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

#[tokio::test]
async fn validates_euc_2d_att_geo_and_explicit_tours() {
    let service = service(FixtureSource::new());
    let cases = [
        ("berlin52", 52, BERLIN52_TOUR, 7542.0),
        ("att48", 48, ATT48_TOUR, 10628.0),
        ("ulysses16", 16, ULYSSES16_TOUR, 6859.0),
        (
            "ring6_explicit",
            6,
            "NAME: ring6\nTOUR_SECTION\n1 2 3 4 5 6\n-1\nEOF",
            60.0,
        ),
    ];

    for (problem_id, cities, tour, expected_cost) in cases {
        let response = app_with(Arc::clone(&service), Some("shared-secret"))
            .oneshot(request(Some("shared-secret"), problem_id, cities, tour))
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK, "{problem_id}");
        let body = json_body(response).await;
        assert_eq!(body["dimension"], cities);
        let cost = body["tour_cost"].as_f64().unwrap();
        assert!(
            (cost - expected_cost).abs() < 1e-3,
            "{problem_id}: got {cost}, expected {expected_cost}"
        );
    }
}

#[tokio::test]
async fn accepts_teeline_export_without_type_or_dimension() {
    let tour = "NAME: berlin52\nTOUR_SECTION\n";
    let fixture_tour = BERLIN52_TOUR
        .lines()
        .skip_while(|line| !line.starts_with("TOUR_SECTION"))
        .skip(1)
        .take_while(|line| *line != "-1")
        .collect::<Vec<_>>()
        .join("\n");
    let exported = format!("{tour}{fixture_tour}\n-1\nEOF");

    let response = app_with(service(FixtureSource::new()), Some("shared-secret"))
        .oneshot(request(Some("shared-secret"), "berlin52", 52, &exported))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = json_body(response).await;
    assert_eq!(body["tour_cost"], 7542.0);
}

#[tokio::test]
async fn rejects_invalid_permutation_wrong_dimension_and_malformed_tour() {
    let service = service(FixtureSource::new());

    let duplicate = "NAME: x\nTOUR_SECTION\n1\n1\n-1\nEOF";
    let missing = "NAME: x\nTOUR_SECTION\n1\n2\n-1\nEOF";
    let malformed = "NAME: x\nTOUR_SECTION\n1\nnope\n-1\nEOF";
    let wrong_dimension = "NAME: x\nTYPE: TOUR\nDIMENSION: 3\nTOUR_SECTION\n1\n2\n-1\n";

    for (tour, expected) in [
        (duplicate, 52usize),
        (missing, 52),
        (malformed, 52),
        (wrong_dimension, 3),
    ] {
        let response = app_with(Arc::clone(&service), Some("shared-secret"))
            .oneshot(request(Some("shared-secret"), "berlin52", expected, tour))
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::BAD_REQUEST, "tour: {tour}");
        let body = json_body(response).await;
        assert!(body["error"].as_str().is_some());
    }
}

#[tokio::test]
async fn rejects_expected_city_mismatch_and_unknown_problem() {
    let service = service(FixtureSource::new());
    let response = app_with(Arc::clone(&service), Some("shared-secret"))
        .oneshot(request(
            Some("shared-secret"),
            "berlin52",
            51,
            BERLIN52_TOUR,
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);

    let response = app_with(Arc::clone(&service), Some("shared-secret"))
        .oneshot(request(
            Some("shared-secret"),
            "no_such_problem",
            2,
            "TOUR_SECTION\n1\n2\n-1\n",
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::BAD_GATEWAY);
}

#[tokio::test]
async fn rejects_missing_secret_before_parsing_the_body() {
    let service = service(FixtureSource::new());
    let response = app_with(service, Some("shared-secret"))
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/internal/tour-validation")
                .header("content-type", "application/json")
                .body(Body::from("{not json"))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn rejects_oversized_internal_body() {
    let service = service(FixtureSource::new());
    let big_tour = "x".repeat(2 * 1024 * 1024 + 1);
    let response = app_with(service, Some("shared-secret"))
        .oneshot(request(Some("shared-secret"), "berlin52", 52, &big_tour))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::PAYLOAD_TOO_LARGE);
}

#[tokio::test]
async fn rejects_missing_wrong_and_unset_secret() {
    let service = service(FixtureSource::new());
    let response = app_with(Arc::clone(&service), Some("shared-secret"))
        .oneshot(request(None, "berlin52", 52, BERLIN52_TOUR))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);

    let response = app_with(Arc::clone(&service), Some("shared-secret"))
        .oneshot(request(Some("wrong-secret"), "berlin52", 52, BERLIN52_TOUR))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);

    let response = app_with(Arc::clone(&service), None)
        .oneshot(request(
            Some("shared-secret"),
            "berlin52",
            52,
            BERLIN52_TOUR,
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
}

#[tokio::test]
async fn maps_problem_source_failure_to_bad_gateway() {
    let source = FixtureSource::failing("berlin52", ProblemSourceError::HttpStatus(503));
    let response = app_with(service(source), Some("shared-secret"))
        .oneshot(request(
            Some("shared-secret"),
            "berlin52",
            52,
            BERLIN52_TOUR,
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::BAD_GATEWAY);
    let body = json_body(response).await;
    assert!(
        body["error"]
            .as_str()
            .unwrap_or_default()
            .contains("HTTP 503")
    );
}

#[tokio::test]
async fn internal_route_is_absent_from_public_openapi() {
    let app = app_with(Arc::new(NullTourValidationService), None);
    let response = app
        .oneshot(
            Request::builder()
                .uri("/openapi.json")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let spec = json_body(response).await;
    assert!(spec["paths"].get("/internal/tour-validation").is_none());
}
