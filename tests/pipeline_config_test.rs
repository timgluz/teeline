use std::path::{Path, PathBuf};

use teeline::config::{
    IdentityProvider, load_pipeline_config_with_backend, resolve_config_file,
    resolve_distance_backend, resolve_pipeline_config, select_pipeline_source,
};
use teeline::tsp::{
    AppOptions, DistanceBackend, Solvers, TspProblem,
    pipeline::{PipelineStage, run_pipeline},
    tsplib,
};

const BERLIN52: &str = "tests/fixtures/berlin52.tsp";

fn fixture(name: &str) -> PathBuf {
    PathBuf::from(format!("tests/fixtures/{name}"))
}

fn berlin52_stages(stage_configs: Vec<(Solvers, teeline::tsp::AppOptions)>) -> Vec<PipelineStage> {
    let tsp = tsplib::read_from_file(Path::new(BERLIN52)).unwrap();
    let problem = TspProblem::new(tsp.cities().to_vec(), tsp.distance_matrix().unwrap());
    stage_configs
        .into_iter()
        .map(|(solver, options)| PipelineStage::new(solver, options, problem.clone(), None))
        .collect()
}

// ---------------------------------------------------------------------------
// Happy path
// ---------------------------------------------------------------------------

#[test]
fn test_pipeline_config_runs_and_produces_valid_output() {
    let p = fixture("pipeline_nn_2opt.toml");
    let stage_configs = resolve_config_file(&p, &IdentityProvider).unwrap();
    let stages = berlin52_stages(stage_configs);
    let solution = run_pipeline(&stages).unwrap();
    assert!(solution.total > 0.0);
    assert_eq!(solution.route().len(), 52);
}

#[test]
fn test_pipeline_config_sa_stage_epochs_applied() {
    let p = fixture("pipeline_global_nn_sa.toml");
    let stage_configs = resolve_config_file(&p, &IdentityProvider).unwrap();
    // SA stage should have epochs=50 in its [stage.sa] options
    let sa_stage = stage_configs
        .iter()
        .find(|(s, _)| *s == Solvers::SimulatedAnnealing);
    assert!(sa_stage.is_some(), "expected SA stage in fixture");
    let (_, opts) = sa_stage.unwrap();
    assert_eq!(opts.sa.as_ref().unwrap().heuristic.epochs, 50);
    // Also verify it runs to completion
    let stages = berlin52_stages(stage_configs);
    let solution = run_pipeline(&stages).unwrap();
    assert_eq!(solution.route().len(), 52);
}

#[test]
fn test_pipeline_config_fourier_stage_k_max_applied() {
    let p = fixture("pipeline_fourier.toml");
    let stage_configs = resolve_config_file(&p, &IdentityProvider).unwrap();
    // Fourier stage should have k_max=6/m=200 from its [stage.fourier] options
    let fourier_stage = stage_configs.iter().find(|(s, _)| *s == Solvers::Fourier);
    assert!(fourier_stage.is_some(), "expected Fourier stage in fixture");
    let (_, opts) = fourier_stage.unwrap();
    let fourier_opts = opts.fourier.as_ref().unwrap();
    assert_eq!(fourier_opts.k_max, 6);
    assert_eq!(fourier_opts.m, 200);
    // Also verify it runs to completion
    let stages = berlin52_stages(stage_configs);
    let solution = run_pipeline(&stages).unwrap();
    assert_eq!(solution.route().len(), 52);
}

#[test]
fn test_pipeline_config_aco_stage_num_ants_applied() {
    let p = fixture("pipeline_aco.toml");
    let stage_configs = resolve_config_file(&p, &IdentityProvider).unwrap();
    // ACO stage should have epochs=30/num_ants=10 from its [stage.aco] options
    let aco_stage = stage_configs.iter().find(|(s, _)| *s == Solvers::AntColony);
    assert!(aco_stage.is_some(), "expected ACO stage in fixture");
    let (_, opts) = aco_stage.unwrap();
    let aco_opts = opts.aco.as_ref().unwrap();
    assert_eq!(aco_opts.heuristic.epochs, 30);
    assert_eq!(aco_opts.num_ants, 10);
    // Also verify it runs to completion
    let stages = berlin52_stages(stage_configs);
    let solution = run_pipeline(&stages).unwrap();
    assert_eq!(solution.route().len(), 52);
}

#[test]
fn test_pipeline_config_lk_stage_max_depth_applied() {
    let p = fixture("pipeline_lk.toml");
    let stage_configs = resolve_config_file(&p, &IdentityProvider).unwrap();
    // LK stage should have max_depth=2 from its [stage.lk] options
    let lk_stage = stage_configs
        .iter()
        .find(|(s, _)| *s == Solvers::LinKernighan);
    assert!(lk_stage.is_some(), "expected LK stage in fixture");
    let (_, opts) = lk_stage.unwrap();
    assert_eq!(opts.lk.as_ref().unwrap().max_depth, 2);
    // Also verify it runs to completion
    let stages = berlin52_stages(stage_configs);
    let solution = run_pipeline(&stages).unwrap();
    assert_eq!(solution.route().len(), 52);
}

#[test]
fn test_pipeline_config_som_stage_epochs_applied() {
    let p = fixture("pipeline_som.toml");
    let stage_configs = resolve_config_file(&p, &IdentityProvider).unwrap();
    // SOM stage should have epochs=500 from its [stage.som] options
    let som_stage = stage_configs
        .iter()
        .find(|(s, _)| *s == Solvers::KohonenSom);
    assert!(som_stage.is_some(), "expected SOM stage in fixture");
    let (_, opts) = som_stage.unwrap();
    assert_eq!(opts.som.as_ref().unwrap().epochs, 500);
    // Also verify it runs to completion
    let stages = berlin52_stages(stage_configs);
    let solution = run_pipeline(&stages).unwrap();
    assert_eq!(solution.route().len(), 52);
}

#[test]
fn test_pipeline_config_softassign_stage_schedule_applied() {
    let p = fixture("pipeline_softassign.toml");
    let stage_configs = resolve_config_file(&p, &IdentityProvider).unwrap();
    let softassign_stage = stage_configs
        .iter()
        .find(|(s, _)| *s == Solvers::Softassign);
    assert!(softassign_stage.is_some(), "expected Softassign stage");
    let (_, opts) = softassign_stage.unwrap();
    let softassign_opts = opts.softassign.as_ref().unwrap();
    assert_eq!(softassign_opts.tau_steps, 8);
    assert_eq!(softassign_opts.sinkhorn_sweeps, 10);

    let stages = berlin52_stages(stage_configs);
    let solution = run_pipeline(&stages).unwrap();
    assert_eq!(solution.route().len(), 52);
}

#[test]
fn test_pipeline_softassign_table_on_another_solver_errors() {
    let toml = r#"
[[stage]]
solver = "nn"
[stage.softassign]
tau_steps = 8
"#;
    let err = load_pipeline_config_with_backend(toml, AppOptions::default())
        .err()
        .expect("wrong-solver table must be rejected");
    assert!(
        err.contains("not valid for this solver"),
        "unexpected error: {err}"
    );
}

#[test]
fn test_pipeline_softassign_rejects_zero_schedule() {
    let toml = r#"
[[stage]]
solver = "softassign"
[stage.softassign]
tau_steps = 0
"#;
    let err = load_pipeline_config_with_backend(toml, AppOptions::default())
        .err()
        .expect("zero tau_steps must be rejected");
    assert!(err.contains("tau_steps"), "unexpected error: {err}");
}

// ---------------------------------------------------------------------------
// Mutual-exclusion errors
// ---------------------------------------------------------------------------

#[test]
fn test_pipeline_config_and_steps_mutually_exclusive() {
    let err = select_pipeline_source(
        Some(Path::new("any.toml")),
        Some(&["nn".to_string(), "2opt".to_string()]),
    )
    .unwrap_err();
    assert!(err.contains("mutually exclusive"), "got: {err}");
}

#[test]
fn test_pipeline_neither_config_nor_steps_errors() {
    let err = select_pipeline_source(None, None).unwrap_err();
    assert!(
        err.contains("--config") || err.contains("--steps"),
        "got: {err}"
    );
}

// ---------------------------------------------------------------------------
// Missing / unreadable config file
// ---------------------------------------------------------------------------

#[test]
fn test_pipeline_missing_config_file_errors() {
    let err = resolve_config_file(
        Path::new("/tmp/teeline_does_not_exist_xyz.toml"),
        &IdentityProvider,
    )
    .unwrap_err();
    assert!(err.contains("teeline_does_not_exist_xyz"), "got: {err}");
}

// ---------------------------------------------------------------------------
// Config validation errors
// ---------------------------------------------------------------------------

#[test]
fn test_pipeline_unknown_key_in_stage_errors() {
    let p = fixture("pipeline_unknown_key.toml");
    let err = resolve_config_file(&p, &IdentityProvider).unwrap_err();
    assert!(err.contains("epoch"), "got: {err}");
}

#[test]
fn test_pipeline_cooling_rate_zero_errors() {
    let p = fixture("pipeline_bad_cooling_rate.toml");
    let err = resolve_config_file(&p, &IdentityProvider).unwrap_err();
    assert!(err.contains("cooling_rate"), "got: {err}");
}

// ---------------------------------------------------------------------------
// Distance backend
// ---------------------------------------------------------------------------

#[test]
fn pipeline_config_parses_the_distance_backend() {
    let config = resolve_pipeline_config(
        &fixture("pipeline_distance_backend.toml"),
        &IdentityProvider,
    )
    .unwrap();
    assert_eq!(config.distance_backend, DistanceBackend::OnTheFly);
    assert_eq!(config.stages.len(), 1);
}

#[test]
fn pipeline_config_defaults_to_auto_backend() {
    let config =
        load_pipeline_config_with_backend("[[stage]]\nsolver = \"nn\"\n", AppOptions::default())
            .unwrap();
    assert_eq!(config.distance_backend, DistanceBackend::Auto);
}

#[test]
fn pipeline_config_rejects_an_invalid_backend() {
    let err = load_pipeline_config_with_backend(
        "distance_backend = \"gpu\"\n[[stage]]\nsolver = \"nn\"\n",
        AppOptions::default(),
    )
    .err()
    .expect("an invalid backend must be rejected");
    assert!(err.contains("distance backend"), "got: {err}");
}

#[test]
fn cli_backend_overrides_the_config_value() {
    assert_eq!(
        resolve_distance_backend(Some("matrix"), DistanceBackend::OnTheFly).unwrap(),
        DistanceBackend::Matrix
    );
    assert_eq!(
        resolve_distance_backend(None, DistanceBackend::OnTheFly).unwrap(),
        DistanceBackend::OnTheFly
    );
    assert!(resolve_distance_backend(Some("gpu"), DistanceBackend::Auto).is_err());
}

#[test]
fn pipeline_config_seeds_two_stages_reproducibly() {
    let toml = r#"
[[stage]]
solver = "shuffle"
[stage.heuristic]
seed = 11

[[stage]]
solver = "stochastic_hill"
[stage.heuristic]
seed = 22
epochs = 20
stagnation_epochs = 5
platoo_epochs = 5
n_nearest = 3
"#;
    let config = load_pipeline_config_with_backend(toml, AppOptions::default()).unwrap();
    assert_eq!(
        config.stages[0].1.heuristic.as_ref().unwrap().seed,
        Some(11)
    );
    assert_eq!(
        config.stages[1].1.heuristic.as_ref().unwrap().seed,
        Some(22)
    );

    let first = run_pipeline(&berlin52_stages(config.stages.clone())).unwrap();
    let second = run_pipeline(&berlin52_stages(config.stages)).unwrap();
    assert_eq!(first.route(), second.route());
    assert_eq!(first.total, second.total);
}
