/// Integration tests for the String Ruin and Recreate solver.
use std::path::Path;
use std::str::FromStr;

use teeline::config::{AppOptionsProvider, TomlTableProvider, load_pipeline_config};
use teeline::tsp::{
    AppOptions, HeuristicOptions, RuinRecreateOptions, Solvers, TspProblem, list_solvers, pipeline,
    solve_problem, tsplib,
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
        ruin_recreate: Some(RuinRecreateOptions {
            heuristic: HeuristicOptions {
                seed,
                epochs,
                ..HeuristicOptions::default()
            },
        }),
        ..AppOptions::default()
    }
}

#[test]
fn aliases_resolve_to_ruin_recreate() {
    for alias in ["ruin_recreate", "ruin-recreate", "rr"] {
        assert_eq!(
            Solvers::from_str(alias).unwrap(),
            Solvers::RuinRecreate,
            "alias {alias:?} must resolve to RuinRecreate"
        );
    }
    assert!(
        Solvers::from_str("sisr").is_err(),
        "sisr must not be an alias"
    );
}

#[test]
fn berlin52_returns_a_valid_tour_with_matching_cost() {
    let problem = load_problem("tests/fixtures/berlin52.tsp");
    let solution = solve_problem(Solvers::RuinRecreate, &problem, &budget(500, Some(1))).unwrap();

    assert!(is_valid_tour(solution.route(), &problem));
    assert!(solution.total.is_finite());
    assert_eq!(
        solution.total,
        problem.distances.tour_length(solution.route()),
        "reported cost must equal the recomputed tour length"
    );
}

#[test]
fn ruin_recreate_improves_nn_on_berlin52() {
    let problem = load_problem("tests/fixtures/berlin52.tsp");
    let nn = solve_problem(Solvers::NearestNeighbor, &problem, &AppOptions::default()).unwrap();
    let rr = solve_problem(Solvers::RuinRecreate, &problem, &budget(2_000, Some(3))).unwrap();

    assert!(
        rr.total < nn.total,
        "ruin_recreate must improve on the NN seed (nn={} rr={})",
        nn.total,
        rr.total
    );
}

#[test]
fn ruin_recreate_is_deterministic_with_seed() {
    let problem = load_problem("tests/fixtures/kroA100.tsp");
    let first = solve_problem(Solvers::RuinRecreate, &problem, &budget(500, Some(7))).unwrap();
    let second = solve_problem(Solvers::RuinRecreate, &problem, &budget(500, Some(7))).unwrap();

    assert_eq!(first.route(), second.route());
    assert_eq!(first.total, second.total);
}

#[test]
fn ruin_recreate_handles_explicit_gr17() {
    let problem = load_problem("tests/fixtures/gr17.tsp");
    let solution = solve_problem(Solvers::RuinRecreate, &problem, &budget(500, Some(5))).unwrap();

    assert!(is_valid_tour(solution.route(), &problem));
    assert!(solution.total.is_finite());
}

#[test]
fn pipeline_nn_then_ruin_recreate_is_no_worse_than_nn() {
    let problem = load_problem("tests/fixtures/berlin52.tsp");
    let nn = solve_problem(Solvers::NearestNeighbor, &problem, &AppOptions::default()).unwrap();

    let stages = [
        pipeline::PipelineStage::new(
            Solvers::NearestNeighbor,
            AppOptions::default(),
            problem.clone(),
            None,
        ),
        pipeline::PipelineStage::new(Solvers::RuinRecreate, budget(500, Some(2)), problem, None),
    ];
    let result = pipeline::run_pipeline(&stages).unwrap();
    assert!(
        result.total <= nn.total * 1.001,
        "ruin_recreate must keep the seed (nn={} got={})",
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
                Solvers::RuinRecreate,
                budget(500, Some(4)),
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
fn ruin_recreate_auto_expands_with_nn() {
    assert!(Solvers::RuinRecreate.auto_expand_with_nn());
    assert!(!Solvers::RuinRecreate.auto_expand_with_shuffle());
}

#[test]
fn ruin_recreate_catalogue_entry() {
    let entry = list_solvers()
        .iter()
        .find(|s| s.alias == "rr")
        .expect("ruin_recreate must be in the solver catalogue");
    assert_eq!(entry.category, "Metaheuristic");
    assert!(entry.has_options);
    assert!(!entry.exact);
    assert_eq!(entry.complexity, "O(epochs \u{00b7} L \u{00b7} n)");
}

#[test]
fn ruin_recreate_toml_table_parses() {
    let table: toml::Table =
        toml::from_str("solver = \"ruin_recreate\"\n[ruin_recreate]\nepochs = 50\nseed = 7")
            .unwrap();
    let opts = TomlTableProvider(&table)
        .provide(AppOptions::default())
        .unwrap();
    let rr = opts.ruin_recreate.expect("ruin_recreate options");
    assert_eq!(rr.heuristic.epochs, 50);
    assert_eq!(rr.heuristic.seed, Some(7));
}

#[test]
fn ruin_recreate_rejects_unused_keys() {
    for key in ["stagnation_epochs", "plateau_epochs", "n_nearest"] {
        let table: toml::Table = toml::from_str(&format!(
            "solver = \"ruin_recreate\"\n[ruin_recreate]\n{key} = 10"
        ))
        .unwrap();
        let err = TomlTableProvider(&table)
            .provide(AppOptions::default())
            .unwrap_err();
        assert!(err.contains(key), "key {key}: got {err}");
    }
}

#[test]
fn ruin_recreate_stage_table_on_another_solver_errors() {
    let err = load_pipeline_config(
        "[[stage]]\nsolver = \"nn\"\n[stage.ruin_recreate]\nepochs = 10\n",
        AppOptions::default(),
    )
    .unwrap_err();
    assert!(err.contains("ruin_recreate"), "got: {err}");
}

#[test]
fn heuristic_stage_table_on_ruin_recreate_errors() {
    let err = load_pipeline_config(
        "[[stage]]\nsolver = \"ruin_recreate\"\n[stage.heuristic]\nepochs = 10\n",
        AppOptions::default(),
    )
    .unwrap_err();
    assert!(err.contains("heuristic"), "got: {err}");
}
