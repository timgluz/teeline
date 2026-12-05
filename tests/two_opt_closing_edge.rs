//! Regression tests for the 2-opt closing-edge move.
//!
//! `two_opt` linearizes the tour at position 0, so `tour[0]` is the fixed cut marker.
//! The closing edge `(tour[n-1], tour[0])` must still be mutable: a move that cuts it
//! reverses `tour[i+1..=n-1]` and changes the last city. These tests pin that contract.

use teeline::tsp::{
    HeuristicOptions, TspProblem, distance_matrix::DistanceMatrix, kdtree, two_opt,
};

/// Build an EXPLICIT problem from packed lower-triangle weights.
///
/// The packing order is `d(1,0), d(2,0), d(2,1), d(3,0), ...`, matching
/// `DistanceMatrix::new`.
fn explicit_problem(n: usize, packed: Vec<f32>) -> TspProblem {
    let cities = kdtree::build_points(&(0..n).map(|i| vec![i as f32, 0.0]).collect::<Vec<_>>());
    let matrix = DistanceMatrix::new(n, packed, cities.clone()).expect("valid explicit matrix");
    TspProblem::new(cities, matrix)
}

#[test]
fn four_city_closing_edge_is_the_only_improvement() {
    // Tour [0, 1, 2, 3]. The closing-edge move (i, j) = (1, 3) reverses 2..=3 and
    // costs 22 - 18 = 4. The only other move, (0, 2), has delta 0 and must not be
    // accepted. The current solver misses (1, 3) because both loops stop at j = 2.
    let problem = explicit_problem(4, vec![1.0, 1.0, 10.0, 10.0, 1.0, 1.0]);
    let start: Vec<usize> = (0..4).collect();
    let start_cost = problem.distances.tour_length(&start);
    assert_eq!(start_cost, 22.0, "fixture start cost");

    let result = two_opt::solve(&problem, &HeuristicOptions::default(), None, Some(&start));

    assert_eq!(
        result.total,
        4.0,
        "the (1,3) closing-edge move must be applied; got route {:?}",
        result.route()
    );
    assert_ne!(
        result.route().last(),
        Some(&3),
        "the closing edge changed, so the last city must change"
    );
}

/// A full-scan run must end with no improving 2-opt move, including a closing-edge
/// move. The solver accepts only deltas below `-1e-6`, so the oracle uses the same
/// tolerance. The current loops stop at `j = n - 2` and leave the last city frozen.
#[test]
fn full_scan_has_no_improving_closing_edge_after_convergence() {
    for n in 5..=9 {
        let mut packed = Vec::with_capacity(n * (n - 1) / 2);
        for i in 1..n {
            for j in 0..i {
                let value = ((i * 31 + j * 17 + n * 13) % 97 + 1) as f32;
                packed.push(value);
            }
        }
        let problem = explicit_problem(n, packed);
        let start: Vec<usize> = (0..n).collect();
        let result = two_opt::solve(
            &problem,
            &HeuristicOptions {
                n_nearest: n,
                ..HeuristicOptions::default()
            },
            None,
            Some(&start),
        );
        let route = result.route();
        assert!(result.total.is_finite(), "n={n}: non-finite total");

        for i in 0..n - 1 {
            for j in (i + 1)..n {
                if i == 0 && j == n - 1 {
                    continue;
                }
                let a = route[i];
                let b = route[(i + 1) % n];
                let c = route[j];
                let d = route[(j + 1) % n];
                let delta = problem.distances.distance_between(a, c).unwrap() as f64
                    + problem.distances.distance_between(b, d).unwrap() as f64
                    - problem.distances.distance_between(a, b).unwrap() as f64
                    - problem.distances.distance_between(c, d).unwrap() as f64;
                assert!(
                    delta >= -1e-6,
                    "n={n}: improving 2-opt move ({i},{j}) left in route {route:?}: {delta}"
                );
            }
        }
    }
}

#[test]
fn degenerate_sizes_and_determinism() {
    for n in 0usize..=3 {
        let pairs = n.saturating_sub(1);
        let packed = vec![1.0; n * pairs / 2];
        let problem = explicit_problem(n, packed);
        let start: Vec<usize> = (0..n).collect();
        let first = two_opt::solve(&problem, &HeuristicOptions::default(), None, Some(&start));
        let second = two_opt::solve(&problem, &HeuristicOptions::default(), None, Some(&start));

        assert_eq!(
            first.route(),
            second.route(),
            "n={n}: nondeterministic route"
        );
        assert_eq!(first.total, second.total, "n={n}: nondeterministic total");
        assert_eq!(first.route().len(), n, "n={n}: wrong route length");
        assert!(first.total.is_finite(), "n={n}: non-finite total");
    }
}

#[test]
fn six_city_far_closing_edge_changes_the_last_city() {
    // Packed lower triangle: d10=1, d20=10, d21=10, d30=10, d31=10, d32=10,
    // d40=1, d41=10, d42=10, d43=10, d50=10, d51=10, d52=10, d53=1, d54=1.
    // The start [0..5] costs 42. The only improving move is (3,5), which reverses
    // 4..=5 and costs 24. The current solver stops at j=4 and returns 42.
    let mut packed = vec![10.0; 15];
    packed[0] = 1.0; // d(1,0)
    packed[6] = 1.0; // d(4,0)
    packed[13] = 1.0; // d(5,3)
    packed[14] = 1.0; // d(5,4)
    let problem = explicit_problem(6, packed);
    let start: Vec<usize> = (0..6).collect();
    let start_cost = problem.distances.tour_length(&start);
    assert_eq!(start_cost, 42.0, "fixture start cost");

    let result = two_opt::solve(&problem, &HeuristicOptions::default(), None, Some(&start));

    assert!(
        result.total < start_cost,
        "the (3,5) closing-edge move must reduce the cost; got route {:?} cost {}",
        result.route(),
        result.total
    );
    assert_ne!(
        result.route().last(),
        Some(&5),
        "the closing edge changed, so the last city must change; got route {:?}",
        result.route()
    );
}
