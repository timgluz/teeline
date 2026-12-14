use axum::Json;
use axum::extract::{Request, State};
use axum::http::HeaderMap;
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use subtle::ConstantTimeEq;

use crate::{
    AppState,
    error::{ApiError, ApiResult},
    models::{request::TourValidationRequest, response::TourValidationResponse},
    services::TourValidationError,
};

fn secret_matches(configured: &str, presented: Option<&str>) -> bool {
    if configured.is_empty() {
        return false;
    }
    let expected = configured.as_bytes();
    presented.is_some_and(|value| {
        let actual = value.as_bytes();
        expected.len() == actual.len() && bool::from(expected.ct_eq(actual))
    })
}

/// Verify the internal shared secret before Axum runs the JSON extractor, so
/// unauthenticated callers cannot make the service buffer or parse bodies.
pub async fn require_secret(
    State(state): State<AppState>,
    headers: HeaderMap,
    request: Request,
    next: Next,
) -> Response {
    let Some(expected) = state.internal_secret.as_deref() else {
        return ApiError::ServiceUnavailable(
            "internal tour validation is not configured".to_string(),
        )
        .into_response();
    };
    if expected.is_empty() {
        return ApiError::ServiceUnavailable(
            "internal tour validation is not configured".to_string(),
        )
        .into_response();
    }
    let presented = headers.get("X-Auth-Secret").and_then(|v| v.to_str().ok());
    if !secret_matches(expected, presented) {
        return ApiError::Unauthorized.into_response();
    }
    next.run(request).await
}

pub async fn validate(
    State(state): State<AppState>,
    Json(req): Json<TourValidationRequest>,
) -> ApiResult<Json<TourValidationResponse>> {
    state
        .tour_validation_service
        .validate(&req)
        .await
        .map(Json)
        .map_err(|err| match err {
            TourValidationError::Invalid(msg) => ApiError::BadRequest(msg),
            TourValidationError::Unavailable(msg) => ApiError::BadGateway(msg),
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn secret_match_is_constant_time_safe_for_length_changes() {
        assert!(secret_matches("shared", Some("shared")));
        assert!(!secret_matches("shared", Some("shorte")));
        assert!(!secret_matches("shared", Some("shared-longer")));
        assert!(!secret_matches("shared", None));
        assert!(!secret_matches("", Some("")));
    }
}
