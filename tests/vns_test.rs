/// Integration tests for the Variable Neighborhood Search solver.
use std::path::Path;
use std::str::FromStr;

use teeline::config::{AppOptionsProvider, TomlTableProvider, load_pipeline_config};
use teeline::tsp::{
    AppOptions, HeuristicOptions, Solvers, TspProblem, VnsOptions, list_solvers, pipeline,
    solve_problem, solve_with_context, tsplib,
};

fn load_problem(relative: &str) -> TspProblem {
    let path = Path::new(relative);
    let data =
        tsplib::read_from_file(path).unwrap_or_else(|e| panic!("failed to read {relative}: {e}"));
    let cities = data.cities().to_vec();
    let distances = data
        .distance_matrix()
        .unwrap_or_else(|e| panic!("failed to build the distance matrix for {relative}: {e}"));
    TspProblem::new(cities, distances)
}

fn is_valid_tour(route: &[usize], problem: &TspProblem) -> bool {
    let mut expected: Vec<usize> = problem.cities.iter().map(|c| c.id).collect();
    expected.sort_unstable();
    let mut got = route.to_vec();
    got.sort_unstable();
    got == expected
}

fn budget(epochs: usize, seed: Option<u64>) -> AppOptions {
    AppOptions {
        vns: Some(VnsOptions {
            heuristic: HeuristicOptions {
                epochs,
                stagnation_epochs: 0,
                n_nearest: 16,
                ..HeuristicOptions::default()
            },
            seed,
        }),
        ..AppOptions::default()
    }
}

#[test]
fn aliases_resolve_to_variable_neighborhood_search() {
    for alias in [
        "variable_neighborhood_search",
        "variable-neighborhood-search",
        "vns",
    ] {
        assert_eq!(
            Solvers::from_str(alias).unwrap(),
            Solvers::VariableNeighborhoodSearch,
            "alias {alias:?} must resolve to VariableNeighborhoodSearch"
        );
    }
}

#[test]
fn berlin52_returns_a_valid_tour_with_matching_cost() {
    let problem = load_problem("tests/fixtures/berlin52.tsp");
    let solution = solve_problem(
        Solvers::VariableNeighborhoodSearch,
        &problem,
        &budget(100, Some(1)),
    )
    .unwrap();

    assert!(is_valid_tour(solution.route(), &problem));
    assert!(solution.total.is_finite());
    assert_eq!(
        solution.total,
        problem.distances.tour_length(solution.route()),
        "reported cost must equal the recomputed tour length"
    );
}

#[test]
fn vns_improves_nn_on_berlin52() {
    let problem = load_problem("tests/fixtures/berlin52.tsp");
    let nn = solve_problem(Solvers::NearestNeighbor, &problem, &AppOptions::default()).unwrap();
    let vns = solve_problem(
        Solvers::VariableNeighborhoodSearch,
        &problem,
        &budget(200, Some(3)),
    )
    .unwrap();

    assert!(
        vns.total < nn.total,
        "VNS must improve on the NN seed (nn={} vns={})",
        nn.total,
        vns.total
    );
    let gap = (vns.total - 7542.0) / 7542.0 * 100.0;
    assert!(
        gap <= 3.0,
        "berlin52 gap {gap:.2}% exceeds the 3% smoke bound"
    );
}

#[test]
fn vns_is_deterministic_with_seed() {
    let problem = load_problem("tests/fixtures/kroA100.tsp");
    let first = solve_problem(
        Solvers::VariableNeighborhoodSearch,
        &problem,
        &budget(100, Some(7)),
    )
    .unwrap();
    let second = solve_problem(
        Solvers::VariableNeighborhoodSearch,
        &problem,
        &budget(100, Some(7)),
    )
    .unwrap();

    assert_eq!(first.route(), second.route());
    assert_eq!(first.total, second.total);
}

#[test]
fn vns_handles_explicit_gr17() {
    let problem = load_problem("tests/fixtures/gr17.tsp");
    let solution = solve_problem(
        Solvers::VariableNeighborhoodSearch,
        &problem,
        &budget(300, Some(5)),
    )
    .unwrap();

    assert!(is_valid_tour(solution.route(), &problem));
    assert!(
        solution.total <= 2_100.0,
        "gr17 cost {} is far from the 2,085 optimum",
        solution.total
    );
}

#[test]
fn pipeline_nn_then_vns_is_no_worse_than_nn() {
    let problem = load_problem("tests/fixtures/berlin52.tsp");
    let nn = solve_problem(Solvers::NearestNeighbor, &problem, &AppOptions::default()).unwrap();

    let stages = [
        pipeline::PipelineStage::new(
            Solvers::NearestNeighbor,
            AppOptions::default(),
            problem.clone(),
            None,
        ),
        pipeline::PipelineStage::new(
            Solvers::VariableNeighborhoodSearch,
            budget(100, Some(2)),
            problem,
            None,
        ),
    ];
    let result = pipeline::run_pipeline(&stages).unwrap();
    assert!(
        result.total <= nn.total * 1.001,
        "VNS must keep the seed (nn={} got={})",
        nn.total,
        result.total
    );
}

#[test]
fn pipeline_alternative_seeds_are_consumed() {
    let problem = load_problem("tests/fixtures/berlin52.tsp");
    for seed_solver in [Solvers::SpaceFillingCurve, Solvers::Insertion] {
        let seed = solve_problem(seed_solver, &problem, &AppOptions::default()).unwrap();
        let stages = [
            pipeline::PipelineStage::new(seed_solver, AppOptions::default(), problem.clone(), None),
            pipeline::PipelineStage::new(
                Solvers::VariableNeighborhoodSearch,
                budget(100, Some(4)),
                problem.clone(),
                None,
            ),
        ];
        let result = pipeline::run_pipeline(&stages).unwrap();
        assert!(
            result.total <= seed.total * 1.001,
            "{seed_solver:?} seed {} became {}",
            seed.total,
            result.total
        );
    }
}

#[test]
fn vns_auto_expands_with_nn() {
    assert!(Solvers::VariableNeighborhoodSearch.auto_expand_with_nn());
    assert!(!Solvers::VariableNeighborhoodSearch.auto_expand_with_shuffle());
}

#[test]
fn vns_catalogue_entry() {
    let entry = list_solvers()
        .iter()
        .find(|s| s.alias == "vns")
        .expect("vns must be in the solver catalogue");
    assert_eq!(entry.category, "Metaheuristic");
    assert!(entry.has_options);
    assert!(!entry.exact);
}

#[test]
fn vns_toml_table_parses() {
    let table: toml::Table =
        toml::from_str("solver = \"vns\"\n[vns]\nepochs = 50\nn_nearest = 10\nseed = 7").unwrap();
    let opts = TomlTableProvider(&table)
        .provide(AppOptions::default())
        .unwrap();
    let vns = opts.vns.expect("vns options");
    assert_eq!(vns.heuristic.epochs, 50);
    assert_eq!(vns.heuristic.n_nearest, 10);
    assert_eq!(vns.seed, Some(7));
}

#[test]
fn vns_rejects_plateau_keys() {
    let table: toml::Table =
        toml::from_str("solver = \"vns\"\n[vns]\nplateau_epochs = 10").unwrap();
    let err = TomlTableProvider(&table)
        .provide(AppOptions::default())
        .unwrap_err();
    assert!(err.contains("plateau_epochs"), "got: {err}");
}

#[test]
fn vns_stage_table_on_another_solver_errors() {
    let err = load_pipeline_config(
        "[[stage]]\nsolver = \"nn\"\n[stage.vns]\nepochs = 10\n",
        AppOptions::default(),
    )
    .unwrap_err();
    assert!(err.contains("vns"), "got: {err}");
}

#[test]
fn heuristic_stage_table_on_vns_errors() {
    let err = load_pipeline_config(
        "[[stage]]\nsolver = \"vns\"\n[stage.heuristic]\nepochs = 10\n",
        AppOptions::default(),
    )
    .unwrap_err();
    assert!(err.contains("heuristic"), "got: {err}");
}

#[test]
fn warm_start_tour_is_consumed() {
    let problem = load_problem("tests/fixtures/berlin52.tsp");
    let seed: Vec<usize> = problem.cities.iter().rev().map(|c| c.id).collect();
    let seed_cost = problem.distances.tour_length(&seed);
    let solution = solve_with_context(
        Solvers::VariableNeighborhoodSearch,
        &problem,
        &budget(100, Some(9)),
        None,
        Some(&seed),
    )
    .unwrap();

    assert!(solution.total <= seed_cost + 1e-3);
}
