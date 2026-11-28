/// Integration tests for the Guided Local Search solver.
use std::path::Path;
use std::str::FromStr;

use teeline::tsp::{
    AppOptions, DistanceBackend, DistanceType, GLS_DEFAULT_MAX_CITIES, GlsOptions,
    HeuristicOptions, Solvers, TspProblem, kdtree::KDPoint, list_solvers, pipeline, solve_problem,
    solve_with_context, tsplib,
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

fn small_budget() -> AppOptions {
    AppOptions {
        gls: Some(GlsOptions {
            heuristic: HeuristicOptions {
                epochs: 50,
                stagnation_epochs: 10,
                ..GlsOptions::default().heuristic
            },
            ..GlsOptions::default()
        }),
        ..AppOptions::default()
    }
}

#[test]
fn aliases_resolve_to_guided_local_search() {
    for alias in ["guided_local_search", "guided-local-search", "gls"] {
        assert_eq!(
            Solvers::from_str(alias).unwrap(),
            Solvers::GuidedLocalSearch,
            "alias {alias:?} must resolve to GuidedLocalSearch"
        );
    }
}

#[test]
fn berlin52_returns_a_valid_tour_with_matching_cost() {
    let problem = load_problem("tests/fixtures/berlin52.tsp");
    let solution =
        solve_problem(Solvers::GuidedLocalSearch, &problem, &AppOptions::default()).unwrap();

    assert!(is_valid_tour(solution.route(), &problem));
    assert!(solution.total.is_finite());
    assert_eq!(
        solution.total,
        problem.distances.tour_length(solution.route()),
        "reported cost must equal the recomputed tour length"
    );
}

#[test]
fn berlin52_is_within_the_quality_bound() {
    let problem = load_problem("tests/fixtures/berlin52.tsp");
    let solution =
        solve_problem(Solvers::GuidedLocalSearch, &problem, &AppOptions::default()).unwrap();

    let optimum = 7542.0;
    let gap = (solution.total - optimum) / optimum * 100.0;
    assert!(
        gap <= 1.0,
        "berlin52 gap {gap:.2}% exceeds the 1.00% bound (cost {})",
        solution.total
    );
}

#[test]
fn gr17_explicit_returns_a_valid_tour() {
    let problem = load_problem("tests/fixtures/gr17.tsp");
    let solution =
        solve_problem(Solvers::GuidedLocalSearch, &problem, &AppOptions::default()).unwrap();

    assert!(is_valid_tour(solution.route(), &problem));
    assert!(solution.total.is_finite());
    assert_eq!(
        solution.total,
        problem.distances.tour_length(solution.route()),
        "EXPLICIT cost must come from the matrix, not the derived layout"
    );
}

#[test]
fn a280_returns_a_valid_tour_with_matching_cost() {
    let problem = load_problem("tests/fixtures/a280.tsp");
    let solution = solve_problem(Solvers::GuidedLocalSearch, &problem, &small_budget()).unwrap();

    assert!(is_valid_tour(solution.route(), &problem));
    assert!(solution.total.is_finite());
    assert_eq!(
        solution.total,
        problem.distances.tour_length(solution.route())
    );
}

#[test]
fn pipeline_nn_then_gls_is_no_worse_than_nn() {
    let problem = load_problem("tests/fixtures/berlin52.tsp");
    let nn = pipeline::PipelineStage::new(
        Solvers::NearestNeighbor,
        AppOptions::default(),
        problem.clone(),
        None,
    )
    .solve(None)
    .unwrap();

    let stages = [
        pipeline::PipelineStage::new(
            Solvers::NearestNeighbor,
            AppOptions::default(),
            problem.clone(),
            None,
        ),
        pipeline::PipelineStage::new(
            Solvers::GuidedLocalSearch,
            AppOptions::default(),
            problem,
            None,
        ),
    ];
    let result = pipeline::run_pipeline(&stages).unwrap();

    assert!(
        result.total <= nn.total * 1.001,
        "GLS must keep the seed (nn={} got={})",
        nn.total,
        result.total
    );
}

#[test]
fn warm_start_tour_is_consumed() {
    let problem = load_problem("tests/fixtures/berlin52.tsp");
    let seed: Vec<usize> = problem.cities.iter().rev().map(|c| c.id).collect();
    let seed_cost = problem.distances.tour_length(&seed);
    let solution = solve_with_context(
        Solvers::GuidedLocalSearch,
        &problem,
        &AppOptions::default(),
        None,
        Some(&seed),
    )
    .unwrap();

    assert!(is_valid_tour(solution.route(), &problem));
    assert!(
        solution.total <= seed_cost + 1e-3,
        "GLS must not worsen the warm start (seed={seed_cost} got={})",
        solution.total
    );
}

#[test]
fn deterministic_across_runs() {
    let problem = load_problem("tests/fixtures/berlin52.tsp");
    let first =
        solve_problem(Solvers::GuidedLocalSearch, &problem, &AppOptions::default()).unwrap();
    let second =
        solve_problem(Solvers::GuidedLocalSearch, &problem, &AppOptions::default()).unwrap();

    assert_eq!(first.route(), second.route());
    assert_eq!(first.total, second.total);
}

#[test]
fn auto_expands_with_nn_not_shuffle() {
    assert!(Solvers::GuidedLocalSearch.auto_expand_with_nn());
    assert!(!Solvers::GuidedLocalSearch.auto_expand_with_shuffle());
}

#[test]
fn metadata_lists_guided_local_search() {
    let info = list_solvers()
        .iter()
        .find(|info| info.alias == "gls")
        .expect("gls must be in the solver catalogue");
    assert_eq!(info.category, "Metaheuristic");
    assert!(info.has_options);
    assert!(!info.exact);
}

#[test]
fn large_instances_are_rejected_before_allocation() {
    let points: Vec<KDPoint> = (0..GLS_DEFAULT_MAX_CITIES + 1)
        .map(|i| KDPoint::new_with_id(i + 1, &[(i % 1_000) as f32, (i / 1_000) as f32]))
        .collect();
    let problem = TspProblem::from_points(points, DistanceType::Euc2D, DistanceBackend::OnTheFly)
        .expect("build the on-the-fly problem");

    let result = solve_problem(Solvers::GuidedLocalSearch, &problem, &AppOptions::default());
    let err = match result {
        Ok(_) => panic!("expected the size guard to reject the instance"),
        Err(err) => err,
    };
    assert!(
        err.contains(&GLS_DEFAULT_MAX_CITIES.to_string()),
        "the error must name the default limit, got: {err}"
    );
}

#[test]
fn size_guard_uses_the_configured_limit() {
    let problem = load_problem("tests/fixtures/berlin52.tsp");

    let allowed = AppOptions {
        gls: Some(GlsOptions {
            max_cities: 52,
            ..GlsOptions::default()
        }),
        ..AppOptions::default()
    };
    assert!(
        solve_problem(Solvers::GuidedLocalSearch, &problem, &allowed).is_ok(),
        "52 cities must pass a max_cities = 52 guard"
    );

    let rejected = AppOptions {
        gls: Some(GlsOptions {
            max_cities: 51,
            ..GlsOptions::default()
        }),
        ..AppOptions::default()
    };
    let result = solve_problem(Solvers::GuidedLocalSearch, &problem, &rejected);
    let err = match result {
        Ok(_) => panic!("51 must reject berlin52"),
        Err(err) => err,
    };
    assert!(
        err.contains("51"),
        "the error must name the configured limit, got: {err}"
    );
}

#[test]
fn max_cities_validation() {
    assert!(
        GlsOptions {
            max_cities: 0,
            ..GlsOptions::default()
        }
        .validate()
        .is_err()
    );
    assert!(
        GlsOptions {
            max_cities: 100_000,
            ..GlsOptions::default()
        }
        .validate()
        .is_ok()
    );
}

#[test]
fn solve_with_context_rejects_no_termination() {
    let problem = load_problem("tests/fixtures/berlin52.tsp");
    let opts = AppOptions {
        gls: Some(GlsOptions {
            heuristic: HeuristicOptions {
                epochs: 0,
                stagnation_epochs: 0,
                ..GlsOptions::default().heuristic
            },
            ..GlsOptions::default()
        }),
        ..AppOptions::default()
    };
    let result = solve_problem(Solvers::GuidedLocalSearch, &problem, &opts);
    let err = match result {
        Ok(_) => panic!("the no-termination configuration must be rejected"),
        Err(err) => err,
    };
    assert!(err.contains("stagnation_epochs"), "got: {err}");
}
