use axum::Router;
use utoipa::{
    Modify, OpenApi,
    openapi::security::{ApiKey, ApiKeyValue, HttpAuthScheme, HttpBuilder, SecurityScheme},
};
use utoipa_scalar::{Scalar, Servable};

use crate::{
    AppState,
    models::{request, response},
    routes,
};

struct SecurityAddon;

impl Modify for SecurityAddon {
    fn modify(&self, openapi: &mut utoipa::openapi::OpenApi) {
        let components = openapi
            .components
            .as_mut()
            .expect("components are registered via #[openapi(components(...))]");
        components.add_security_scheme(
            "bearer_token",
            SecurityScheme::Http(HttpBuilder::new().scheme(HttpAuthScheme::Bearer).build()),
        );
        components.add_security_scheme(
            "api_key",
            SecurityScheme::ApiKey(ApiKey::Header(ApiKeyValue::new("X-Api-Key"))),
        );
    }
}

#[derive(OpenApi)]
#[openapi(
    info(
        description = "Don't have an API key yet? [Get one with a passkey](https://tspsolver.com/api-key/) — takes about a minute, no account or password needed. See the [full guide](https://tspsolver.com/api-key/) for step-by-step instructions."
    ),
    paths(
        routes::index::handler,
        routes::health::handler,
        routes::solvers::list_solvers,
        routes::parse::parse,
        routes::solve::solve,
        routes::pipeline::pipeline,
    ),
    components(schemas(
        routes::index::IndexResponse,
        routes::health::HealthResponse,
        request::HeuristicConfig,
        request::NnConfig,
        request::TwoOptConfig,
        request::ThreeOptConfig,
        request::OrOptConfig,
        request::TabuConfig,
        request::StochasticHillConfig,
        request::PsoConfig,
        request::GsaConfig,
        request::LkConfig,
        request::MemeticEaxConfig,
        request::SaConfig,
        request::GaConfig,
        request::CsConfig,
        request::FpaConfig,
        request::AcoConfig,
        request::GlsConfig,
        request::VnsConfig,
        request::RuinRecreateConfig,
        request::SoftassignConfig,
        request::SomConfig,
        request::FourierConfig,
        request::SfcConfig,
        request::InsertionConfig,
        request::SolverConfigs,
        request::CityInput,
        request::TspInput,
        request::ParseRequest,
        request::SolveRequest,
        request::PipelineStageRequest,
        request::PipelineRequest,
        response::AlgorithmInfo,
        response::CityDto,
        response::ParseResponse,
        response::SolveResponse,
        response::PipelineStageResult,
        response::PipelineResponse,
    )),
    tags(
        (name = "tsp", description = "Traveling Salesman Problem solver endpoints")
    ),
    modifiers(&SecurityAddon)
)]
pub struct ApiDoc;

pub fn openapi_router() -> Router<AppState> {
    let openapi = ApiDoc::openapi();
    Router::new()
        .route(
            "/openapi.json",
            axum::routing::get({
                let openapi = openapi.clone();
                move || async move { axum::Json(openapi) }
            }),
        )
        .merge(Scalar::with_url("/docs", openapi))
}
