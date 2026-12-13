//! String Ruin and Recreate solver (one-route SISR).
//!
//! Each iteration removes one contiguous wrapping string of cities from the current tour,
//! shuffles the removed cities, and reinserts each at its cheapest edge over a full O(n)
//! scan, with a 1% per-edge "blink" that skips an edge and an unblinked fallback. The
//! candidate is accepted under a scale-normalized exponentially cooled simulated annealing
//! schedule, and the best tour seen is returned.
//!
//! This is the teaching-tier `meta` member measured by the `sisr-tsp` research note: on a
//! single route, SISR collapses to classical sequential string ruin plus blinked greedy
//! insertion (Schrimpf et al. 2000; Ruiz and Stützle 2007; Christiaens and Vanden Berghe
//! 2020). `vns`, `gls`, and `eax` dominate it on symmetric TSP; it earns its slot by
//! teaching a move grammar no shipped solver has.

use std::sync::mpsc;

use rand::RngExt;
use rand::rngs::StdRng;

use super::DistanceSource;
use super::HeuristicOptions;
use super::Position;
use super::RuinRecreateOptions;
use super::Solution;
use super::TspProblem;
use super::nearest_neighbor;
use super::probability;
use super::progress::ProgressMessage;
use super::rng::seeded_rng;
use super::route::Route;
use super::validate_tour;

/// Largest string removed per iteration. Measured in the `B1` configuration
/// (`docs/research-notes/sisr-tsp.md`); the value is fixed, not an option (lesson 10).
const MAX_STRING_LEN: usize = 10;

/// Per-edge skip probability during cheapest insertion. The measured `B1` configuration
/// (Christiaens and Vanden Berghe 2020); the `gamma = 0` ablation decides only the page
/// claim, not this constant.
const BLINK_RATE: f64 = 0.01;

/// `T0 = 0.2 * seed_cost / n`. The measured `B1` scale-normalized starting temperature.
const T0_FACTOR: f64 = 0.2;

/// `Tf = 0.002 * seed_cost / n`. The measured `B1` scale-normalized final temperature.
const TF_FACTOR: f64 = 0.002;

/// Public entry point. Runs the fixed `BLINK_RATE`; the blink rate is a test-only hook,
/// not a public option (design D7).
pub fn solve(
    problem: &TspProblem,
    opts: &RuinRecreateOptions,
    progress_tx: Option<&mpsc::Sender<ProgressMessage>>,
    init_tour: Option<&[usize]>,
) -> Solution {
    solve_inner(problem, opts, progress_tx, init_tour, BLINK_RATE)
}

/// Private, test-reachable solve. `blink_rate` is `BLINK_RATE` in production and is varied
/// only by the `gamma = 0` ablation and the zero/one-blink unit tests.
fn solve_inner(
    problem: &TspProblem,
    opts: &RuinRecreateOptions,
    progress_tx: Option<&mpsc::Sender<ProgressMessage>>,
    init_tour: Option<&[usize]>,
    blink_rate: f64,
) -> Solution {
    let dm = problem.distances.as_ref();
    let n = dm.num_cities();
    tracing::info!(cities = n, "ruin_recreate starting");

    if n == 0 {
        if let Some(tx) = progress_tx {
            let _ = tx.send(ProgressMessage::Done);
        }
        return Solution::from_parts(&[], dm);
    }

    let seed_ids: Vec<usize> = match init_tour {
        Some(tour) if validate_tour(tour, &problem.cities).is_ok() => tour.to_vec(),
        Some(tour) => {
            tracing::warn!(
                len = tour.len(),
                "ruin_recreate: invalid warm-start tour; falling back to nearest-neighbour"
            );
            nearest_neighbor::solve(problem, &HeuristicOptions::default(), None, None)
                .route()
                .to_vec()
        }
        None => nearest_neighbor::solve(problem, &HeuristicOptions::default(), None, None)
            .route()
            .to_vec(),
    };

    // Fewer than four cities: every order is the same cycle, and a string of at least one
    // city would leave fewer than three cities for the removal and insertion deltas.
    if n < 4 {
        if let Some(tx) = progress_tx {
            let _ = tx.send(ProgressMessage::PathUpdate(
                Route::new(&seed_ids),
                dm.tour_length(&seed_ids),
            ));
            let _ = tx.send(ProgressMessage::Done);
        }
        return Solution::from_parts(&seed_ids, dm);
    }

    // Dense positions: convert city IDs once, work in positions, convert back at the end.
    let current: Vec<usize> = seed_ids
        .iter()
        .map(|&id| dm.city_id2pos(id).map(Position::into_inner))
        .collect::<Option<Vec<_>>>()
        .expect("validated seed IDs must map to positions");

    let seed_cost = tour_cost(&current, dm);

    let result = run_loop(
        dm,
        current,
        seed_cost,
        opts.heuristic.epochs,
        opts.heuristic.seed,
        blink_rate,
        progress_tx,
    );

    if let Some(tx) = progress_tx {
        let _ = tx.send(ProgressMessage::Done);
    }
    Solution::from_parts(&positions_to_ids(&result.best, dm), dm)
}

/// Working state the loop returns, so tests can check the incremental cost against a
/// recomputed tour length without instrumenting the production path.
struct RunResult {
    best: Vec<usize>,
    // Read only by the incremental-cost test.
    #[cfg_attr(not(test), allow(dead_code))]
    current: Vec<usize>,
    #[cfg_attr(not(test), allow(dead_code))]
    current_cost: f64,
}

/// The ruin-and-recreate loop. One `StdRng`, an iteration-only stop, and the fixed draw
/// order from design D4: string length, start index, Fisher-Yates shuffle of the removed
/// cities, one blink draw per edge in scan order for each insertion, and one acceptance
/// draw only when `delta > 0`.
fn run_loop(
    dm: &dyn DistanceSource,
    seed: Vec<usize>,
    seed_cost: f64,
    epochs: usize,
    rng_seed: Option<u64>,
    blink_rate: f64,
    progress_tx: Option<&mpsc::Sender<ProgressMessage>>,
) -> RunResult {
    let n = seed.len();
    let mut current = seed;
    let mut best = current.clone();
    let mut scratch: Vec<usize> = Vec::with_capacity(n);
    let mut removed: Vec<usize> = Vec::with_capacity(MAX_STRING_LEN);

    let mut current_cost = seed_cost;
    let mut best_cost = seed_cost;

    // Temperatures scale from the seed cost. An all-zero (or degenerate) seed gives
    // `t0 = tf = 0`, and the loop then treats `T <= 0` as greedy acceptance, so the
    // exponential schedule and the `(tf / t0)` ratio are never evaluated.
    let t0 = if seed_cost > 0.0 {
        T0_FACTOR * seed_cost / n as f64
    } else {
        0.0
    };
    let tf = if seed_cost > 0.0 {
        TF_FACTOR * seed_cost / n as f64
    } else {
        0.0
    };

    let mut rng = seeded_rng(rng_seed);

    if let Some(tx) = progress_tx {
        let _ = tx.send(ProgressMessage::PathUpdate(
            Route::new(&positions_to_ids(&best, dm)),
            best_cost as f32,
        ));
    }

    for k in 0..epochs {
        let t = if t0 > 0.0 {
            t0 * (tf / t0).powf(k as f64 / epochs as f64)
        } else {
            0.0
        };

        let l = draw_string_length(n, &mut rng);
        let start = rng.random_range(0..n);

        let removal = removal_delta(&current, start, l, dm);

        removed.clear();
        for i in 0..l {
            removed.push(current[(start + i) % n]);
        }
        scratch.clear();
        for i in 0..(n - l) {
            scratch.push(current[(start + l + i) % n]);
        }
        shuffle(&mut removed, &mut rng);

        let mut delta = removal;
        for &city in &removed {
            delta += insert_cheapest(&mut scratch, city, dm, &mut rng, blink_rate);
        }

        let candidate_cost = current_cost + delta;

        let accepted = if delta <= 0.0 {
            true
        } else if t <= 0.0 {
            false
        } else {
            probability::bernoulli(&mut rng, probability::metropolis_f64(t, 0.0, delta))
        };

        if accepted {
            std::mem::swap(&mut current, &mut scratch);
            current_cost = candidate_cost;
        }

        if current_cost < best_cost {
            best_cost = current_cost;
            best = current.clone();
            if let Some(tx) = progress_tx {
                let _ = tx.send(ProgressMessage::PathUpdate(
                    Route::new(&positions_to_ids(&best, dm)),
                    best_cost as f32,
                ));
            }
        }
    }

    RunResult {
        best,
        current,
        current_cost,
    }
}

/// Clamp on the string length: at most 10, and at most `n - 3` so at least three cities
/// stay in the partial cycle (every removal and insertion delta is then defined).
fn string_length_cap(n: usize) -> usize {
    MAX_STRING_LEN.min(n - 3)
}

/// Draw the per-iteration string length. Split out so the bounds tests can exercise the
/// draw directly without the whole loop.
fn draw_string_length(n: usize, rng: &mut StdRng) -> usize {
    rng.random_range(1..=string_length_cap(n))
}

/// Fisher-Yates shuffle, matching `rand`'s `SliceRandom::shuffle` draw order (one
/// `random_range` per swap, scanning down from the end).
fn shuffle(items: &mut [usize], rng: &mut StdRng) {
    for i in (1..items.len()).rev() {
        let j = rng.random_range(0..=i);
        items.swap(i, j);
    }
}

/// Cost change from removing the wrapping string `tour[start..start + l)`.
///
/// The predecessor `p = tour[start - 1]` reconnects to the successor `q = tour[start + l]`,
/// replacing the `l + 1` edges `p -> s_1 -> ... -> s_l -> q` with the single edge `p -> q`.
fn removal_delta(tour: &[usize], start: usize, l: usize, dm: &dyn DistanceSource) -> f64 {
    let n = tour.len();
    let p = tour[(start + n - 1) % n];
    let q = tour[(start + l) % n];
    let mut delta = distance(dm, p, q) as f64
        - distance(dm, p, tour[start]) as f64
        - distance(dm, tour[(start + l - 1) % n], q) as f64;
    for i in 0..(l - 1) {
        delta -= distance(dm, tour[(start + i) % n], tour[(start + i + 1) % n]) as f64;
    }
    delta
}

/// Cost change from inserting `city` into edge `j` of the partial cycle `(a, b)`:
/// `d(a, c) + d(c, b) - d(a, b)`.
fn insertion_delta(cycle: &[usize], j: usize, city: usize, dm: &dyn DistanceSource) -> f64 {
    let m = cycle.len();
    let a = cycle[j];
    let b = cycle[(j + 1) % m];
    distance(dm, a, city) as f64 + distance(dm, city, b) as f64 - distance(dm, a, b) as f64
}

/// Insert `city` at the cheapest edge of `cycle` and return the insertion delta.
///
/// Every edge is scored in edge-index order; ties resolve to the lowest edge index (a
/// strict `<`). Each edge is independently skipped ("blinked") with probability
/// `blink_rate`. When every edge blinks, the city goes to the unblinked cheapest edge.
fn insert_cheapest(
    cycle: &mut Vec<usize>,
    city: usize,
    dm: &dyn DistanceSource,
    rng: &mut StdRng,
    blink_rate: f64,
) -> f64 {
    let m = cycle.len();
    let mut best_edge = 0usize;
    let mut best_delta = f64::INFINITY;
    let mut unblinked_edge = 0usize;
    let mut unblinked_delta = f64::INFINITY;

    for j in 0..m {
        let delta = insertion_delta(cycle, j, city, dm);
        if delta < unblinked_delta {
            unblinked_delta = delta;
            unblinked_edge = j;
        }
        if probability::bernoulli(rng, blink_rate) {
            continue;
        }
        if delta < best_delta {
            best_delta = delta;
            best_edge = j;
        }
    }

    let (edge, delta) = if best_delta.is_finite() {
        (best_edge, best_delta)
    } else {
        (unblinked_edge, unblinked_delta)
    };
    cycle.insert(edge + 1, city);
    delta
}

fn distance(dm: &dyn DistanceSource, a: usize, b: usize) -> f32 {
    dm.distance_by_pos(Position::new(a), Position::new(b))
        .unwrap_or(f32::MAX)
}

fn tour_cost(tour: &[usize], dm: &dyn DistanceSource) -> f64 {
    let n = tour.len();
    (0..n)
        .map(|i| distance(dm, tour[i], tour[(i + 1) % n]) as f64)
        .sum()
}

fn positions_to_ids(positions: &[usize], dm: &dyn DistanceSource) -> Vec<usize> {
    positions
        .iter()
        .map(|&pos| {
            dm.pos2city_id(Position::new(pos))
                .expect("position came from the index")
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tsp::{DistanceMatrix, distance_matrix, kdtree};
    use rand::SeedableRng;

    fn is_permutation(tour: &[usize], n: usize) -> bool {
        if tour.len() != n {
            return false;
        }
        let mut seen = vec![false; n];
        for &city in tour {
            if city >= n || seen[city] {
                return false;
            }
            seen[city] = true;
        }
        true
    }

    fn problem_from(coords: &[[f32; 2]]) -> TspProblem {
        let points = coords.iter().map(|c| vec![c[0], c[1]]).collect::<Vec<_>>();
        let cities = kdtree::build_points(&points);
        let dm = distance_matrix::from_cities(&cities);
        TspProblem::new(cities, dm)
    }

    fn line(n: usize) -> TspProblem {
        let coords: Vec<[f32; 2]> = (0..n).map(|i| [i as f32, 0.0]).collect();
        problem_from(&coords)
    }

    fn opts(epochs: usize, seed: u64) -> RuinRecreateOptions {
        RuinRecreateOptions {
            heuristic: HeuristicOptions {
                seed: Some(seed),
                epochs,
                ..HeuristicOptions::default()
            },
        }
    }

    fn explicit_zero(n: usize) -> TspProblem {
        let cities = kdtree::build_points(&(0..n).map(|i| vec![i as f32, 0.0]).collect::<Vec<_>>());
        let dm = DistanceMatrix::new(n, vec![0.0; n * (n - 1) / 2], cities.clone())
            .expect("valid zero matrix");
        TspProblem::new(cities, dm)
    }

    fn explicit_line(n: usize) -> TspProblem {
        let cities = kdtree::build_points(&(0..n).map(|i| vec![i as f32, 0.0]).collect::<Vec<_>>());
        let mut weights = Vec::with_capacity(n * (n - 1) / 2);
        for i in 1..n {
            for j in 0..i {
                weights.push((i - j) as f32);
            }
        }
        let dm = DistanceMatrix::new(n, weights, cities.clone()).expect("valid explicit matrix");
        TspProblem::new(cities, dm)
    }

    // ------------------------------------------------------------------
    // String-length bounds
    // ------------------------------------------------------------------

    #[test]
    fn string_length_never_exceeds_n_minus_3() {
        let mut rng = StdRng::seed_from_u64(1);
        for n in 4..=100 {
            for _ in 0..100 {
                let l = draw_string_length(n, &mut rng);
                assert!(l >= 1, "n={n}: length {l} below 1");
                assert!(l <= n - 3, "n={n}: length {l} exceeds n-3");
            }
        }
    }

    #[test]
    fn string_length_never_exceeds_ten() {
        let mut rng = StdRng::seed_from_u64(2);
        for n in 4..=1_000 {
            for _ in 0..50 {
                let l = draw_string_length(n, &mut rng);
                assert!(l <= MAX_STRING_LEN, "n={n}: length {l} exceeds 10");
            }
        }
    }

    // ------------------------------------------------------------------
    // Removal kernel
    // ------------------------------------------------------------------

    #[test]
    fn removal_delta_matches_recomputed_cost() {
        let problem = problem_from(&[
            [0.0, 0.0],
            [4.0, 0.0],
            [4.0, 4.0],
            [0.0, 4.0],
            [2.0, 1.0],
            [1.0, 3.0],
            [3.0, 2.5],
            [2.5, 0.5],
        ]);
        let dm = problem.distances.as_ref();
        let tour: Vec<usize> = vec![0, 2, 4, 6, 1, 3, 5, 7];
        let before = tour_cost(&tour, dm);

        for start in 0..8 {
            for l in 1..=5 {
                let delta = removal_delta(&tour, start, l, dm);
                // Recompute by removing the string and summing the remaining edges.
                let mut kept: Vec<usize> = Vec::new();
                for i in 0..(8 - l) {
                    kept.push(tour[(start + l + i) % 8]);
                }
                let after = tour_cost(&kept, dm);
                assert!(
                    (after - (before + delta)).abs() < 1e-4,
                    "start={start} l={l}: delta {delta} != actual {}",
                    after - before
                );
            }
        }
    }

    // ------------------------------------------------------------------
    // Insertion kernel
    // ------------------------------------------------------------------

    #[test]
    fn insertion_delta_matches_recomputed_cost() {
        let problem = problem_from(&[
            [0.0, 0.0],
            [4.0, 0.0],
            [4.0, 4.0],
            [0.0, 4.0],
            [2.0, 1.0],
            [1.0, 3.0],
            [3.0, 2.5],
        ]);
        let dm = problem.distances.as_ref();
        let cycle: Vec<usize> = vec![0, 2, 4, 6, 1, 3, 5];
        let before = tour_cost(&cycle, dm);

        // City 5 is not in the cycle; test inserting it into every edge.
        for j in 0..cycle.len() {
            let delta = insertion_delta(&cycle, j, 5, dm);
            let mut moved = cycle.clone();
            moved.insert(j + 1, 5);
            let after = tour_cost(&moved, dm);
            assert!(
                (after - (before + delta)).abs() < 1e-4,
                "j={j}: delta {delta} != actual {}",
                after - before
            );
        }
    }

    #[test]
    fn zero_blink_insertion_is_cheapest_insertion() {
        let problem = problem_from(&[
            [0.0, 0.0],
            [4.0, 0.0],
            [4.0, 4.0],
            [0.0, 4.0],
            [2.0, 1.0],
            [1.0, 3.0],
            [3.0, 2.5],
        ]);
        let dm = problem.distances.as_ref();
        let cycle: Vec<usize> = vec![0, 2, 4, 6, 1, 3];
        let mut rng = StdRng::seed_from_u64(7);

        let mut with_scan = cycle.clone();
        let scan_delta = insert_cheapest(&mut with_scan, 5, dm, &mut rng, 0.0);

        // Brute-force cheapest edge with the lowest-index tie-break.
        let mut brute_best = 0usize;
        let mut brute_delta = f64::INFINITY;
        for j in 0..cycle.len() {
            let delta = insertion_delta(&cycle, j, 5, dm);
            if delta < brute_delta {
                brute_delta = delta;
                brute_best = j;
            }
        }
        let mut brute = cycle.clone();
        brute.insert(brute_best + 1, 5);

        assert_eq!(
            with_scan, brute,
            "insertion must match the brute-force cheapest edge"
        );
        assert!((scan_delta - brute_delta).abs() < 1e-4);
    }

    #[test]
    fn blink_fallback_uses_unblinked_minimum() {
        let problem = problem_from(&[
            [0.0, 0.0],
            [4.0, 0.0],
            [4.0, 4.0],
            [0.0, 4.0],
            [2.0, 1.0],
            [1.0, 3.0],
            [3.0, 2.5],
        ]);
        let dm = problem.distances.as_ref();
        let cycle: Vec<usize> = vec![0, 2, 4, 6, 1, 3];
        let mut rng = StdRng::seed_from_u64(7);

        let mut with_blink = cycle.clone();
        let blink_delta = insert_cheapest(&mut with_blink, 5, dm, &mut rng, 1.0);

        // With every edge blinked, the insertion must still use the unblinked minimum.
        let mut brute_best = 0usize;
        let mut brute_delta = f64::INFINITY;
        for j in 0..cycle.len() {
            let delta = insertion_delta(&cycle, j, 5, dm);
            if delta < brute_delta {
                brute_delta = delta;
                brute_best = j;
            }
        }
        let mut brute = cycle.clone();
        brute.insert(brute_best + 1, 5);

        assert_eq!(
            with_blink, brute,
            "all-blinked insertion must fall back to the unblinked minimum"
        );
        assert!((blink_delta - brute_delta).abs() < 1e-4);
    }

    // ------------------------------------------------------------------
    // SA loop
    // ------------------------------------------------------------------

    #[test]
    fn returns_best_not_last() {
        let problem = line(12);
        let solution = solve(&problem, &opts(500, 3), None, None);
        let recomputed = problem.distances.tour_length(solution.route());
        assert!(solution.total.is_finite());
        assert!((solution.total - recomputed).abs() < 1.0);
        // The returned tour is the best seen, which is never worse than the nn seed.
        let seed = nearest_neighbor::solve(&problem, &HeuristicOptions::default(), None, None);
        assert!(solution.total <= seed.total + 1e-3);
    }

    #[test]
    fn never_worse_than_seed() {
        let problem = problem_from(&[
            [0.0, 0.0],
            [2.0, 0.0],
            [2.0, 2.0],
            [0.0, 2.0],
            [1.0, 1.0],
            [3.0, 1.0],
            [1.0, 3.0],
            [3.0, 3.0],
        ]);
        let dm = problem.distances.as_ref();
        let seed: Vec<usize> = vec![0, 4, 2, 6, 1, 5, 3, 7];
        let seed_cost = dm.tour_length(&seed);
        let solution = solve(&problem, &opts(300, 11), None, Some(&seed));
        assert!(solution.total <= seed_cost + 1e-3);
    }

    #[test]
    fn incremental_cost_matches_tour_length() {
        let problem = problem_from(&[
            [0.0, 0.0],
            [2.0, 0.0],
            [2.0, 2.0],
            [0.0, 2.0],
            [1.0, 1.0],
            [3.0, 1.0],
            [1.0, 3.0],
            [3.0, 3.0],
            [0.5, 2.5],
            [2.5, 0.5],
        ]);
        let dm = problem.distances.as_ref();
        let n = dm.num_cities();
        let seed: Vec<usize> = (0..n).collect();
        let seed_cost = tour_cost(&seed, dm);
        let result = run_loop(dm, seed, seed_cost, 10_000, Some(7), BLINK_RATE, None);
        let recomputed = tour_cost(&result.current, dm);
        assert!(
            (result.current_cost - recomputed).abs() <= 1e-4 * recomputed.max(1.0),
            "incremental cost {} drifted from recomputed {}",
            result.current_cost,
            recomputed
        );
    }

    #[test]
    fn all_zero_explicit_no_nan() {
        let problem = explicit_zero(6);
        let solution = solve(&problem, &opts(100, 1), None, None);
        assert!(solution.total.is_finite());
        assert_eq!(solution.total, 0.0);
        assert!(is_permutation(solution.route(), 6));
    }

    // ------------------------------------------------------------------
    // Determinism
    // ------------------------------------------------------------------

    #[test]
    fn same_seed_same_tour() {
        let problem = problem_from(&[
            [0.0, 0.0],
            [2.0, 0.0],
            [2.0, 2.0],
            [0.0, 2.0],
            [1.0, 1.0],
            [3.0, 1.0],
            [1.0, 3.0],
            [3.0, 3.0],
            [0.5, 2.5],
            [2.5, 0.5],
        ]);
        let options = opts(200, 11);
        let first = solve(&problem, &options, None, None);
        let second = solve(&problem, &options, None, None);
        assert_eq!(first.route(), second.route());
        assert_eq!(first.total, second.total);
    }

    #[test]
    fn different_seeds_can_differ() {
        let mut a = (0..MAX_STRING_LEN).collect::<Vec<usize>>();
        let mut b = (0..MAX_STRING_LEN).collect::<Vec<usize>>();
        let mut rng_a = StdRng::seed_from_u64(1);
        let mut rng_b = StdRng::seed_from_u64(2);
        shuffle(&mut a, &mut rng_a);
        shuffle(&mut b, &mut rng_b);
        assert_ne!(a, b, "the shuffle must vary with the seed");
    }

    // ------------------------------------------------------------------
    // Seeding and degenerate handling
    // ------------------------------------------------------------------

    #[test]
    fn respects_init_tour() {
        let problem = line(9);
        let dm = problem.distances.as_ref();
        let seed: Vec<usize> = vec![0, 8, 1, 7, 2, 6, 3, 5, 4];
        let seed_cost = dm.tour_length(&seed);
        let solution = solve(&problem, &opts(100, 3), None, Some(&seed));
        assert!(solution.total <= seed_cost + 1e-3);
    }

    #[test]
    fn invalid_init_tour_falls_back_to_nn() {
        let problem = line(8);
        let expected = nearest_neighbor::solve(&problem, &HeuristicOptions::default(), None, None);
        let n = problem.cities.len();

        // Wrong length.
        let wrong_length: Vec<usize> = vec![0, 1, 2];
        let sol = solve(&problem, &opts(50, 1), None, Some(&wrong_length));
        assert!(is_permutation(sol.route(), n));

        // Duplicate ID.
        let duplicate: Vec<usize> = vec![0, 1, 2, 3, 4, 5, 6, 0];
        let sol = solve(&problem, &opts(50, 1), None, Some(&duplicate));
        assert!(is_permutation(sol.route(), n));

        // Unknown ID.
        let unknown: Vec<usize> = vec![0, 1, 2, 3, 4, 5, 6, 99];
        let sol = solve(&problem, &opts(50, 1), None, Some(&unknown));
        assert!(is_permutation(sol.route(), n));

        // All fall back to a valid tour no worse than the nn seed.
        assert!(sol.total <= expected.total + 1e-3);
    }

    #[test]
    fn empty_input() {
        let dm = DistanceMatrix::new(0, vec![], vec![]).expect("empty matrix");
        let problem = TspProblem::new(vec![], dm);
        let solution = solve(&problem, &opts(10, 1), None, None);
        assert!(solution.is_empty());
        assert_eq!(solution.total, 0.0);
    }

    #[test]
    fn tiny_n_returns_seed() {
        for n in 1..=3 {
            let problem = explicit_line(n);
            let solution = solve(&problem, &opts(100, 1), None, None);
            assert_eq!(solution.len(), n);
            assert!(is_permutation(solution.route(), n));
        }
    }

    #[test]
    fn small_n_runs() {
        for n in 4..=7 {
            let problem = line(n);
            let solution = solve(&problem, &opts(200, 5), None, None);
            assert!(is_permutation(solution.route(), n));
            assert!(solution.total.is_finite());
        }
    }

    #[test]
    fn duplicate_points_no_nan() {
        let problem = problem_from(&[[0.0, 0.0], [0.0, 0.0], [1.0, 0.0], [1.0, 0.0], [2.0, 0.0]]);
        let solution = solve(&problem, &opts(50, 2), None, None);
        assert!(solution.total.is_finite());
        assert!(is_permutation(solution.route(), 5));
    }

    #[test]
    fn collinear_points_valid() {
        let problem = line(12);
        let solution = solve(&problem, &opts(100, 4), None, None);
        assert!(is_permutation(solution.route(), 12));
        assert!(solution.total.is_finite());
    }

    // ------------------------------------------------------------------
    // Blink ablation harness (ignored; reads env-gated git-ignored data/)
    // ------------------------------------------------------------------

    #[test]
    #[ignore]
    fn blink_ablation() {
        let Ok(instances) = std::env::var("TEELINE_RR_ABLATION_INSTANCES") else {
            eprintln!("TEELINE_RR_ABLATION_INSTANCES unset; skipping blink ablation");
            return;
        };
        let paths: Vec<String> = instances
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .collect();

        for path in paths {
            let problem = load_tsplib(&path);
            for (arm, blink_rate) in [("gamma=0", 0.0), ("gamma=0.01", BLINK_RATE)] {
                for seed in 1..=5 {
                    let options = RuinRecreateOptions {
                        heuristic: HeuristicOptions {
                            seed: Some(seed),
                            epochs: 300_000,
                            ..HeuristicOptions::default()
                        },
                    };
                    let start = std::time::Instant::now();
                    let solution = solve_inner(&problem, &options, None, None, blink_rate);
                    let wall_s = start.elapsed().as_secs_f64();
                    println!("{} {} {} {} {:.6}", path, arm, seed, solution.total, wall_s);
                }
            }
        }
    }

    fn load_tsplib(path: &str) -> TspProblem {
        let data = crate::tsp::tsplib::read_from_file(std::path::Path::new(path))
            .expect("read TSPLIB file");
        data.into_problem(crate::tsp::DistanceBackend::Auto)
            .expect("build distance source")
    }
}
