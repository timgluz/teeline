//! Guided Local Search (GLS) solver.
//!
//! Escapes 2-opt local optima by penalizing frequently used edges. The augmented cost is
//! `h(s) = g(s) + lambda * sum(p_e)`, where `g` is the true tour cost and `p_e` is the
//! penalty count of edge `e`. After each local optimum the edge(s) with the highest utility
//! `c_e / (1 + p_e)` are penalized and the local search runs again. The solver tracks and
//! returns the best tour seen under the true cost.
//!
//! Internally the tour is a dense sequence of positions, so the penalty array and the
//! distance source are both indexed without a city-ID lookup in the hot loop.

use std::sync::mpsc;

use super::DistanceSource;
use super::nearest_neighbor;
use super::progress::ProgressMessage;
use super::route::Route;
use super::two_opt;
use super::two_opt_move;
use super::{GlsOptions, HeuristicOptions, Position, Solution, TspProblem};

/// Relative tolerance for accepting a 2-opt move. The same value `two_opt` uses, so the
/// inner loop does not chase rounding noise.
const IMPROVEMENT_EPS: f64 = 1e-9;

pub fn solve(
    problem: &TspProblem,
    opts: &GlsOptions,
    progress_tx: Option<&mpsc::Sender<ProgressMessage>>,
    init_tour: Option<&[usize]>,
) -> Solution {
    let cities = &problem.cities;
    let distances = &problem.distances;
    let n = cities.len();

    tracing::info!(cities = n, "guided local search starting");

    if n == 0 {
        if let Some(tx) = progress_tx {
            let _ = tx.send(ProgressMessage::Done);
        }
        return Solution::from_parts(&[], distances.as_ref());
    }

    let seed_city_ids: Vec<usize> = match init_tour {
        Some(tour) => tour.to_vec(),
        None => nearest_neighbor::solve(problem, &HeuristicOptions::default(), None, None)
            .route()
            .to_vec(),
    };

    // Fewer than four cities have no 2-opt move: every order is the same cycle.
    if n < 4 {
        if let Some(tx) = progress_tx {
            let _ = tx.send(ProgressMessage::PathUpdate(
                Route::new(&seed_city_ids),
                distances.tour_length(&seed_city_ids),
            ));
            let _ = tx.send(ProgressMessage::Done);
        }
        return Solution::from_parts(&seed_city_ids, distances.as_ref());
    }

    let mut tour = to_positions(&seed_city_ids, distances.as_ref());
    let mut penalty = vec![0u32; n * n];

    // The prototype starts from a true-cost 2-opt local optimum, so the first penalty
    // lands on local-optimum edges. Use the GLS inner loop with lambda = 0 here, not
    // `two_opt::solve`: the move set must include the closing-edge move.
    local_search(&mut tour, distances.as_ref(), &penalty, 0.0, n);

    let mut best = tour.clone();
    let mut best_cost = tour_cost(&best, distances.as_ref(), n);
    tracing::info!(tour_length = best_cost, "guided local search seed improved");

    if let Some(tx) = progress_tx {
        let _ = tx.send(ProgressMessage::PathUpdate(
            Route::new(&to_city_ids(&best, distances.as_ref())),
            best_cost as f32,
        ));
    }

    let max_epochs = if opts.heuristic.epochs == 0 {
        usize::MAX
    } else {
        opts.heuristic.epochs
    };
    let max_stagnation = opts.heuristic.stagnation_epochs;

    let mut stagnation = 0usize;
    let mut epoch = 0usize;
    while epoch < max_epochs && (max_stagnation == 0 || stagnation < max_stagnation) {
        let mut utilities = vec![0.0f64; n];
        let mut max_utility = f64::NEG_INFINITY;
        for k in 0..n {
            let a = tour[k];
            let b = tour[(k + 1) % n];
            let length = edge_length(distances.as_ref(), a, b);
            let utility = length / (1.0 + penalty[a * n + b] as f64);
            utilities[k] = utility;
            if utility > max_utility {
                max_utility = utility;
            }
        }

        for (k, &utility) in utilities.iter().enumerate() {
            if utility == max_utility {
                let a = tour[k];
                let b = tour[(k + 1) % n];
                penalty[a * n + b] += 1;
                penalty[b * n + a] += 1;
            }
        }

        let current_cost = tour_cost(&tour, distances.as_ref(), n);
        let lambda = f64::from(opts.alpha) * current_cost / n as f64;
        local_search(&mut tour, distances.as_ref(), &penalty, lambda, n);

        let new_cost = tour_cost(&tour, distances.as_ref(), n);
        if new_cost < best_cost - IMPROVEMENT_EPS {
            best.copy_from_slice(&tour);
            best_cost = new_cost;
            stagnation = 0;
            if let Some(tx) = progress_tx {
                let _ = tx.send(ProgressMessage::PathUpdate(
                    Route::new(&to_city_ids(&best, distances.as_ref())),
                    best_cost as f32,
                ));
            }
            tracing::info!(
                epoch,
                tour_length = new_cost,
                "guided local search: new best"
            );
        } else {
            stagnation += 1;
        }

        epoch += 1;
        if let Some(tx) = progress_tx {
            let _ = tx.send(ProgressMessage::EpochUpdate(epoch));
        }
    }

    if max_stagnation > 0 && stagnation >= max_stagnation {
        tracing::info!(epoch, "guided local search: converged, no improvement");
    }

    // The unpenalized solver is the final polish, the same pattern GSA uses. It may use a
    // candidate list and skip the closing-edge move, so the polished cost is compared
    // rather than assumed.
    let best_city_ids = to_city_ids(&best, distances.as_ref());
    let polished = two_opt::solve(problem, &opts.heuristic, None, Some(&best_city_ids));

    if let Some(tx) = progress_tx {
        let _ = tx.send(ProgressMessage::PathUpdate(
            Route::new(polished.route()),
            polished.total,
        ));
        let _ = tx.send(ProgressMessage::Done);
    }

    polished
}

/// Best-improvement 2-opt under `h = g + lambda * sum(p)`. Returns whether the tour changed.
fn local_search(
    tour: &mut [usize],
    distances: &dyn DistanceSource,
    penalty: &[u32],
    lambda: f64,
    n: usize,
) -> bool {
    let mut improved = false;
    loop {
        let mut best: Option<(f64, usize, usize)> = None;
        for i in 0..n {
            for j in (i + 2)..n {
                // The closing-edge move `(0, n-1)` is the same cycle as reversing the
                // complement; keep it so the move set matches the prototype.
                if i == 0 && j == n - 1 {
                    continue;
                }
                let dg = two_opt_move::delta(tour, i, j, |a, b| {
                    distances
                        .distance_by_pos(Position::new(a), Position::new(b))
                        .expect("guided_local_search: valid position pair")
                });
                let i_next = (i + 1) % n;
                let j_next = (j + 1) % n;
                let dp = penalty_delta(tour, penalty, n, i, i_next, j, j_next);
                let delta = dg + lambda * dp;
                if delta >= -IMPROVEMENT_EPS {
                    continue;
                }
                let better = match best {
                    None => true,
                    Some((best_delta, best_i, best_j)) => delta
                        .total_cmp(&best_delta)
                        .then_with(|| (i, j).cmp(&(best_i, best_j)))
                        .is_lt(),
                };
                if better {
                    best = Some((delta, i, j));
                }
            }
        }
        match best {
            Some((_, i, j)) => {
                two_opt_move::reverse_segment(tour, i + 1, j);
                improved = true;
            }
            None => return improved,
        }
    }
}

fn penalty_delta(
    tour: &[usize],
    penalty: &[u32],
    n: usize,
    i: usize,
    i_next: usize,
    j: usize,
    j_next: usize,
) -> f64 {
    let add1 = penalty[tour[i] * n + tour[j]] as f64;
    let add2 = penalty[tour[i_next] * n + tour[j_next]] as f64;
    let remove1 = penalty[tour[i] * n + tour[i_next]] as f64;
    let remove2 = penalty[tour[j] * n + tour[j_next]] as f64;
    add1 + add2 - remove1 - remove2
}

fn edge_length(distances: &dyn DistanceSource, a: usize, b: usize) -> f64 {
    f64::from(
        distances
            .distance_by_pos(Position::new(a), Position::new(b))
            .expect("guided_local_search: valid position pair"),
    )
}

fn tour_cost(tour: &[usize], distances: &dyn DistanceSource, n: usize) -> f64 {
    let mut total = 0.0;
    for k in 0..n {
        total += edge_length(distances, tour[k], tour[(k + 1) % n]);
    }
    total
}

fn to_positions(city_ids: &[usize], distances: &dyn DistanceSource) -> Vec<usize> {
    city_ids
        .iter()
        .map(|&id| {
            distances
                .city_id2pos(id)
                .expect("guided_local_search: tour contains problem city ids")
                .into_inner()
        })
        .collect()
}

fn to_city_ids(positions: &[usize], distances: &dyn DistanceSource) -> Vec<usize> {
    positions
        .iter()
        .map(|&pos| {
            distances
                .pos2city_id(Position::new(pos))
                .expect("guided_local_search: position came from the problem")
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tsp::{GlsOptions, TspProblem, distance_matrix, kdtree};

    fn line_problem(n: usize) -> TspProblem {
        let coords: Vec<Vec<f32>> = (0..n).map(|i| vec![i as f32 * 10.0, 0.0]).collect();
        let cities = kdtree::build_points(&coords);
        let dm = distance_matrix::from_cities_unrounded(&cities);
        TspProblem::new(cities, dm)
    }

    fn tiny_problem(n: usize) -> TspProblem {
        let cities: Vec<kdtree::KDPoint> = (0..n)
            .map(|i| kdtree::KDPoint::new_with_id(i, &[i as f32, 0.0]))
            .collect();
        let dm = if n < 2 {
            distance_matrix::DistanceMatrix::new(n, Vec::new(), cities.clone()).unwrap()
        } else {
            distance_matrix::from_cities_unrounded(&cities)
        };
        TspProblem::new(cities, dm)
    }

    fn is_permutation(route: &[usize], n: usize) -> bool {
        let mut sorted = route.to_vec();
        sorted.sort_unstable();
        sorted == (0..n).collect::<Vec<_>>()
    }

    fn options() -> GlsOptions {
        GlsOptions::default()
    }

    #[test]
    fn tiny_instances_return_valid_tours() {
        for n in 0..=3 {
            let problem = tiny_problem(n);
            let solution = solve(&problem, &options(), None, None);
            assert!(is_permutation(solution.route(), n), "n={n}");
        }
    }

    #[test]
    fn valid_permutation_on_a_small_problem() {
        let problem = line_problem(8);
        let solution = solve(&problem, &options(), None, None);
        assert!(is_permutation(solution.route(), 8));
        assert!(solution.total.is_finite());
    }

    #[test]
    fn deterministic_without_a_seed() {
        let problem = line_problem(8);
        let first = solve(&problem, &options(), None, None);
        let second = solve(&problem, &options(), None, None);
        assert_eq!(first.route(), second.route());
        assert_eq!(first.total, second.total);
    }

    #[test]
    fn respects_init_tour_and_never_returns_worse() {
        let problem = line_problem(8);
        let seed = vec![0, 7, 1, 6, 2, 5, 3, 4];
        let before = problem.distances.tour_length(&seed);
        let solution = solve(&problem, &options(), None, Some(&seed));
        assert!(
            solution.total <= before + 1e-3,
            "{} > {before}",
            solution.total
        );
        assert!(is_permutation(solution.route(), 8));
    }

    #[test]
    fn penalty_follows_the_edge_through_a_reversal() {
        let n = 4;
        let mut penalty = vec![0u32; n * n];
        penalty[0 * n + 1] = 1;
        penalty[1 * n + 0] = 1;

        let mut tour = vec![0usize, 1, 2, 3];
        // Move (0, 2) removes (0, 1), so the penalty lowers the augmented delta by one.
        assert_eq!(penalty_delta(&tour, &penalty, n, 0, 1, 2, 3), -1.0);

        two_opt_move::reverse_segment(&mut tour, 1, 2);
        // The reversed tour is [0, 2, 1, 3]; the same move re-adds (0, 1), so the penalty
        // is read on the pair again and raises the delta by one.
        assert_eq!(penalty_delta(&tour, &penalty, n, 0, 1, 2, 3), 1.0);
    }

    #[test]
    fn a_penalized_edge_can_force_a_true_cost_worsening() {
        let problem = line_problem(4);
        let distances = problem.distances.as_ref();
        let n = 4;
        let mut tour = vec![0usize, 1, 2, 3];
        let before = tour_cost(&tour, distances, n);

        let mut penalty = vec![0u32; n * n];
        for &(a, b) in &[(0usize, 1usize), (2, 3)] {
            penalty[a * n + b] = 10;
            penalty[b * n + a] = 10;
        }

        assert!(
            local_search(&mut tour, distances, &penalty, 2.0, n),
            "the penalized edge should unlock a move"
        );
        assert!(
            tour_cost(&tour, distances, n) > before,
            "the accepted move should worsen the true cost"
        );
    }

    fn run_with_epochs(problem: &TspProblem, opts: &GlsOptions) -> (Vec<usize>, Solution) {
        let (tx, rx) = mpsc::channel();
        let solution = solve(problem, opts, Some(&tx), None);
        drop(tx);
        let epochs = rx
            .iter()
            .filter_map(|message| match message {
                ProgressMessage::EpochUpdate(epoch) => Some(epoch),
                _ => None,
            })
            .collect();
        (epochs, solution)
    }

    #[test]
    fn zero_stagnation_disables_the_stop() {
        let problem = line_problem(8);
        let mut opts = options();
        opts.heuristic.epochs = 3;
        opts.heuristic.stagnation_epochs = 0;
        let (epochs, solution) = run_with_epochs(&problem, &opts);
        assert_eq!(epochs, vec![1, 2, 3]);
        assert!(is_permutation(solution.route(), 8));
    }

    #[test]
    fn zero_epochs_stops_on_stagnation() {
        let problem = line_problem(8);
        let mut opts = options();
        opts.heuristic.epochs = 0;
        opts.heuristic.stagnation_epochs = 1;
        let (epochs, solution) = run_with_epochs(&problem, &opts);
        assert_eq!(
            epochs,
            vec![1],
            "the collinear fixture is optimal after the initial pass, so one epoch stagnates"
        );
        assert!(is_permutation(solution.route(), 8));
    }

    #[test]
    fn degenerate_inputs_are_finite_and_valid() {
        let cities = kdtree::build_points(&[
            vec![0.0, 0.0],
            vec![0.0, 0.0],
            vec![1.0, 1.0],
            vec![1.0, 1.0],
        ]);
        let dm = distance_matrix::from_cities(&cities);
        let problem = TspProblem::new(cities, dm);
        let solution = solve(&problem, &options(), None, None);
        assert!(is_permutation(solution.route(), 4));
        assert!(solution.total.is_finite());
    }

    #[test]
    fn progress_reports_epochs_and_one_done() {
        let problem = line_problem(8);
        let (tx, rx) = mpsc::channel();
        let _ = solve(&problem, &options(), Some(&tx), None);
        drop(tx);

        let mut path_updates = 0;
        let mut epoch_updates = 0;
        let mut done = 0;
        for message in rx.iter() {
            match message {
                ProgressMessage::PathUpdate(..) => path_updates += 1,
                ProgressMessage::EpochUpdate(_) => epoch_updates += 1,
                ProgressMessage::Done => done += 1,
                _ => {}
            }
        }
        assert!(path_updates >= 1, "expected a path update");
        assert!(epoch_updates >= 1, "expected an epoch update");
        assert_eq!(done, 1, "expected exactly one done signal");
    }
}
