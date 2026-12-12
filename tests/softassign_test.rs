//! End-to-end acceptance tests for the softassign relaxation solver.

use std::path::Path;

use teeline::tsp::{
    AppOptions, DistanceBackend, DistanceType, SoftassignOptions, Solvers, TspProblem,
    kdtree::KDPoint, softassign::SOFTASSIGN_MAX_CITIES, solve_problem, tsplib,
};

const BERLIN52: &str = "tests/fixtures/berlin52.tsp";
const A280: &str = "tests/fixtures/a280.tsp";
const RING6: &str = "tests/fixtures/ring6_explicit.tsp";

fn load_problem(name: &str) -> TspProblem {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join(name);
    tsplib::read_from_file(&path)
        .unwrap_or_else(|e| panic!("failed to read {}: {e}", path.display()))
        .to_problem(DistanceBackend::Auto)
        .unwrap_or_else(|e| panic!("failed to build {name}: {e}"))
}

fn assert_valid(solution: &teeline::tsp::Solution, problem: &TspProblem) {
    let mut expected: Vec<usize> = problem.cities.iter().map(|c| c.id).collect();
    expected.sort_unstable();
    let mut actual = solution.route().to_vec();
    actual.sort_unstable();
    assert_eq!(
        actual, expected,
        "route must be a permutation of the city ids"
    );
    assert_eq!(
        solution.total,
        problem.distances.tour_length(solution.route()),
        "reported cost must match the distance source"
    );
}

fn solve(problem: &TspProblem) -> teeline::tsp::Solution {
    solve_problem(Solvers::Softassign, problem, &AppOptions::default()).unwrap()
}

#[test]
fn returns_a_valid_tour_on_berlin52() {
    let problem = load_problem(BERLIN52);
    let solution = solve(&problem);
    assert_valid(&solution, &problem);
    assert!(solution.total > 0.0);
}

#[test]
fn returns_a_valid_tour_on_a280() {
    let problem = load_problem(A280);
    let solution = solve(&problem);
    assert_valid(&solution, &problem);
}

#[test]
fn reads_an_explicit_matrix() {
    let problem = load_problem(RING6);
    let solution = solve(&problem);
    assert_valid(&solution, &problem);
}

#[test]
fn three_city_instance_returns_the_input_order() {
    let cities: Vec<KDPoint> = (0..3)
        .map(|i| KDPoint::new_with_id(i + 1, &[i as f32, 0.0]))
        .collect();
    let problem =
        TspProblem::from_points(cities, DistanceType::Euc2D, DistanceBackend::Auto).unwrap();
    let solution = solve(&problem);
    assert_eq!(solution.route(), &[1, 2, 3]);
}

#[test]
fn duplicate_points_produce_a_valid_tour() {
    let cities = vec![
        KDPoint::new_with_id(1, &[0.0, 0.0]),
        KDPoint::new_with_id(2, &[0.0, 0.0]),
        KDPoint::new_with_id(3, &[1.0, 0.0]),
        KDPoint::new_with_id(4, &[1.0, 0.0]),
        KDPoint::new_with_id(5, &[2.0, 2.0]),
    ];
    let problem =
        TspProblem::from_points(cities, DistanceType::Euc2D, DistanceBackend::Auto).unwrap();
    let solution = solve(&problem);
    assert_valid(&solution, &problem);
}

#[test]
fn repeated_runs_are_bit_identical() {
    let problem = load_problem(BERLIN52);
    let first = solve(&problem);
    let second = solve(&problem);
    assert_eq!(first.route(), second.route());
    assert_eq!(first.total, second.total);
}

#[test]
fn custom_schedule_is_honoured() {
    let problem = load_problem(BERLIN52);
    let opts = AppOptions {
        softassign: Some(SoftassignOptions {
            tau_steps: 4,
            sinkhorn_sweeps: 5,
        }),
        ..AppOptions::default()
    };
    let solution = solve_problem(Solvers::Softassign, &problem, &opts).unwrap();
    assert_valid(&solution, &problem);
}

#[test]
fn rejects_a_problem_above_the_city_cap() {
    let n = SOFTASSIGN_MAX_CITIES + 1;
    let cities: Vec<KDPoint> = (0..n)
        .map(|i| KDPoint::new_with_id(i + 1, &[i as f32, (i % 97) as f32]))
        .collect();
    let problem =
        TspProblem::from_points(cities, DistanceType::Euc2D, DistanceBackend::Auto).unwrap();
    let err = match solve_problem(Solvers::Softassign, &problem, &AppOptions::default()) {
        Ok(_) => panic!("above-cap problem must be rejected"),
        Err(e) => e,
    };
    assert!(
        err.contains("64 MiB"),
        "message must name the memory cost: {err}"
    );
}
