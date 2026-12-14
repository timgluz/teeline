use async_trait::async_trait;

use crate::models::{
    request::{ParseRequest, PipelineRequest, SolveRequest},
    response::{AlgorithmInfo, ParseResponse, PipelineResponse, SolveResponse},
};

#[async_trait]
pub trait TspSolverService: Send + Sync {
    async fn parse(&self, req: &ParseRequest) -> Result<ParseResponse, String>;
    async fn solve(&self, req: &SolveRequest) -> Result<SolveResponse, String>;
    async fn pipeline(&self, req: &PipelineRequest) -> Result<PipelineResponse, String>;
}

pub trait SolverRegistryService: Send + Sync {
    fn list(&self) -> Vec<AlgorithmInfo>;
}

pub mod solver_registry;
pub mod tour_validation;
pub mod tsp_service;
pub use solver_registry::SolverRegistry;
pub use tour_validation::{
    HttpProblemSource, NullTourValidationService, ProblemSource, ProblemSourceError,
    TourValidation, TourValidationError, TourValidationService,
};
pub use tsp_service::TspService;
