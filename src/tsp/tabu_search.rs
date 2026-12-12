//! Tabu Search solver.
//!
//! A 2-opt tabu search with short-term edge memory. Each iteration scans the 2-opt
//! neighbourhood, chooses the best admissible reversal even when it worsens the current tour,
//! and forbids re-adding the edges removed by recent moves. The best tour seen under the true
//! cost is returned.
//!
//! The solver runs until the best tour has not improved for `stagnation_epochs` iterations,
//! the optional `epochs` cap is reached, or the `max_seconds` deadline fires. The deadline is a
//! guard below the benchmark's 300-second budget, not the tuning target.

use std::collections::HashMap;
use std::sync::mpsc;
use std::time::{Duration, Instant};

use rand::RngExt;

use super::budget::Budget;
use super::progress::ProgressMessage;
use super::rng::seeded_rng;
use super::route::Route;
use super::{DistanceSource, Position, Solution, TabuOptions, TspProblem};

/// Relative tolerance for accepting a new best. Same value GLS and `two_opt` use.
const IMPROVEMENT_EPS: f64 = 1e-9;

/// Bytes per city pair in the full-scan mode: an `f32` distance and a `u64` expiry stamp.
const FULL_SCAN_BYTES_PER_PAIR: u128 = 12;
const LONG_BUDGET_CACHE_BYTES: u128 = 256 * 1024 * 1024;
const SHORT_BUDGET_CACHE_BYTES: u128 = 64 * 1024 * 1024;
const SHORT_BUDGET_SECONDS: f64 = 30.0;

/// Number of random 2-opt moves examined per iteration in the sampled fallback.
const SAMPLE_SIZE: usize = 256;

/// The prototype measured `[0.2n, 0.3n]` as the best tenure for the either-edge rule.
/// Taillard's QAP `[0.9N, 1.1N]` range stalls on 2-opt TSP instances.
const TENURE_MIN_PCT: f64 = 0.2;
const TENURE_MAX_PCT: f64 = 0.3;
const TENURE_FLOOR: usize = 4;

/// Recompute the running cost from the tour occasionally to stop f32 delta drift.
const COST_RESYNC_EPOCHS: usize = 10_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Mode {
    FullScan,
    Sampled,
}

fn cache_budget_bytes(max_seconds: f64) -> u128 {
    if max_seconds > 0.0 && max_seconds <= SHORT_BUDGET_SECONDS {
        SHORT_BUDGET_CACHE_BYTES
    } else {
        LONG_BUDGET_CACHE_BYTES
    }
}

fn full_scan_fits(n: usize, max_seconds: f64) -> bool {
    (n as u128) * (n as u128) * FULL_SCAN_BYTES_PER_PAIR <= cache_budget_bytes(max_seconds)
}

fn mode_for(n: usize, max_seconds: f64) -> Mode {
    if full_scan_fits(n, max_seconds) {
        Mode::FullScan
    } else {
        Mode::Sampled
    }
}

fn tenure_bounds(n: usize) -> (usize, usize) {
    let min = ((TENURE_MIN_PCT * n as f64).floor() as usize).max(TENURE_FLOOR);
    let max = ((TENURE_MAX_PCT * n as f64).ceil() as usize).max(min);
    (min, max)
}

fn edge_key(a: usize, b: usize, n: usize) -> u64 {
    let (lo, hi) = if a < b { (a, b) } else { (b, a) };
    lo as u64 * n as u64 + hi as u64
}

#[derive(Clone, Copy)]
struct Best {
    delta: f64,
    i: usize,
    j: usize,
    ties: u64,
}

impl Best {
    fn new() -> Self {
        Best {
            delta: f64::INFINITY,
            i: 0,
            j: 0,
            ties: 0,
        }
    }
}

fn consider(best: &mut Best, delta: f64, i: usize, j: usize, rng: &mut impl RngExt) {
    if delta < best.delta - 1e-12 {
        best.delta = delta;
        best.i = i;
        best.j = j;
        best.ties = 1;
    } else if (delta - best.delta).abs() <= 1e-12 {
        best.ties += 1;
        if rng.random_range(0..best.ties) == 0 {
            best.i = i;
            best.j = j;
        }
    }
}

fn tour_cost_dense(tour: &[usize], dense: &[f32], n: usize) -> f64 {
    let mut total = 0.0f64;
    for k in 0..n {
        total += dense[tour[k] * n + tour[(k + 1) % n]] as f64;
    }
    total
}

fn source_edge(distances: &dyn DistanceSource, a: usize, b: usize) -> f64 {
    distances
        .distance_by_pos(Position::new(a), Position::new(b))
        .expect("tabu: tour positions come from the problem") as f64
}

fn tour_cost_source(tour: &[usize], distances: &dyn DistanceSource, n: usize) -> f64 {
    let mut total = 0.0f64;
    for k in 0..n {
        total += source_edge(distances, tour[k], tour[(k + 1) % n]);
    }
    total
}

fn prune_expiry(expiry: &mut HashMap<u64, u64>, iteration: u64) {
    expiry.retain(|_, expiry| *expiry > iteration);
}

fn improves(cost: f64, best: f64) -> bool {
    cost < best - IMPROVEMENT_EPS * best.abs().max(1.0)
}

fn to_positions(city_ids: &[usize], distances: &dyn DistanceSource) -> Vec<usize> {
    city_ids
        .iter()
        .map(|&id| {
            distances
                .city_id2pos(id)
                .expect("tabu: tour contains problem city ids")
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
                .expect("tabu: position came from the problem")
        })
        .collect()
}

#[allow(clippy::too_many_arguments)]
fn select_full(
    tour: &[usize],
    dense: &[f32],
    n: usize,
    expiry: &[u64],
    iteration: u64,
    current_cost: f64,
    best_cost: f64,
    edge_len: &[f64],
    rng: &mut impl RngExt,
) -> Option<(usize, usize, f64)> {
    if n < 4 {
        return None;
    }
    let mut best_any = Best::new();
    let mut best_adm = Best::new();

    for i in 0..n - 2 {
        for j in (i + 2)..n {
            if i == 0 && j == n - 1 {
                continue;
            }
            let a = tour[i];
            let b = tour[i + 1];
            let c = tour[j];
            let e = tour[(j + 1) % n];
            let delta =
                dense[a * n + c] as f64 + dense[b * n + e] as f64 - edge_len[i] - edge_len[j];
            consider(&mut best_any, delta, i, j, rng);
            if delta <= best_adm.delta + 1e-12 {
                let tabu = expiry[edge_key(a, c, n) as usize] > iteration
                    || expiry[edge_key(b, e, n) as usize] > iteration;
                let aspirates = improves(current_cost + delta, best_cost);
                if !tabu || aspirates {
                    consider(&mut best_adm, delta, i, j, rng);
                }
            }
        }
    }

    if best_adm.delta.is_finite() {
        Some((best_adm.i, best_adm.j, best_adm.delta))
    } else if best_any.delta.is_finite() {
        Some((best_any.i, best_any.j, best_any.delta))
    } else {
        None
    }
}

#[allow(clippy::too_many_arguments)]
fn select_sampled(
    tour: &[usize],
    distances: &dyn DistanceSource,
    n: usize,
    expiry: &HashMap<u64, u64>,
    iteration: u64,
    current_cost: f64,
    best_cost: f64,
    rng: &mut impl RngExt,
) -> Option<(usize, usize, f64)> {
    if n < 4 {
        return None;
    }
    let mut best_any = Best::new();
    let mut best_adm = Best::new();
    let total_moves = n.saturating_mul(n.saturating_sub(3)) / 2;
    let samples = SAMPLE_SIZE.min(total_moves.max(1));

    for _ in 0..samples {
        let i = rng.random_range(0..n - 2);
        let j = rng.random_range(i + 2..n);
        if i == 0 && j == n - 1 {
            continue;
        }
        let a = tour[i];
        let b = tour[i + 1];
        let c = tour[j];
        let e = tour[(j + 1) % n];
        let delta = source_edge(distances, a, c) + source_edge(distances, b, e)
            - source_edge(distances, a, b)
            - source_edge(distances, c, e);
        consider(&mut best_any, delta, i, j, rng);
        if delta <= best_adm.delta + 1e-12 {
            let tabu = expiry
                .get(&edge_key(a, c, n))
                .is_some_and(|e| *e > iteration)
                || expiry
                    .get(&edge_key(b, e, n))
                    .is_some_and(|e| *e > iteration);
            let aspirates = improves(current_cost + delta, best_cost);
            if !tabu || aspirates {
                consider(&mut best_adm, delta, i, j, rng);
            }
        }
    }

    if best_adm.delta.is_finite() {
        Some((best_adm.i, best_adm.j, best_adm.delta))
    } else if best_any.delta.is_finite() {
        Some((best_any.i, best_any.j, best_any.delta))
    } else {
        None
    }
}

fn send_path(
    tx: Option<&mpsc::Sender<ProgressMessage>>,
    best: &[usize],
    distances: &dyn DistanceSource,
    cost: f64,
) {
    if let Some(tx) = tx {
        let route = to_city_ids(best, distances);
        let _ = tx.send(ProgressMessage::PathUpdate(Route::new(&route), cost as f32));
    }
}

#[allow(clippy::too_many_arguments)]
fn run_full(
    distances: &dyn DistanceSource,
    opts: &TabuOptions,
    progress_tx: Option<&mpsc::Sender<ProgressMessage>>,
    started: Instant,
    mut tour: Vec<usize>,
    mut best: Vec<usize>,
) -> (Vec<usize>, usize) {
    let n = tour.len();
    let mut dense = vec![0f32; n * n];
    for a in 0..n {
        for b in 0..n {
            dense[a * n + b] = distances
                .distance_by_pos(Position::new(a), Position::new(b))
                .expect("tabu: valid position");
        }
    }
    let mut current_cost = tour_cost_dense(&tour, &dense, n);
    let mut best_cost = current_cost;
    let mut expiry = vec![0u64; n * n];
    let mut edge_len = vec![0f64; n];
    let (ten_min, ten_max) = tenure_bounds(n);
    let mut rng = seeded_rng(opts.heuristic.seed);
    let mut tenure = rng.random_range(ten_min..=ten_max);
    let mut budget = Budget::new(opts.heuristic.epochs, opts.heuristic.stagnation_epochs);
    let deadline = if opts.max_seconds > 0.0 {
        Duration::try_from_secs_f64(opts.max_seconds)
            .ok()
            .and_then(|duration| started.checked_add(duration))
    } else {
        None
    };
    let mut improved = true;
    let mut deadline_hit = false;
    let mut completed = 0usize;

    while budget.record(improved) {
        if deadline.is_some_and(|deadline| Instant::now() >= deadline) {
            deadline_hit = true;
            break;
        }
        let epoch = budget.index();
        let iteration = epoch as u64 + 1;
        if epoch > 0 && epoch.is_multiple_of(2 * ten_max) {
            tenure = rng.random_range(ten_min..=ten_max);
        }
        let best_before = best_cost;
        for k in 0..n {
            edge_len[k] = dense[tour[k] * n + tour[(k + 1) % n]] as f64;
        }

        if let Some((i, j, delta)) = select_full(
            &tour,
            &dense,
            n,
            &expiry,
            iteration,
            current_cost,
            best_cost,
            &edge_len,
            &mut rng,
        ) {
            let a = tour[i];
            let b = tour[i + 1];
            let c = tour[j];
            let e = tour[(j + 1) % n];
            expiry[edge_key(a, b, n) as usize] = iteration + tenure as u64;
            expiry[edge_key(c, e, n) as usize] = iteration + tenure as u64;
            tour[i + 1..=j].reverse();
            current_cost += delta;

            if epoch.is_multiple_of(COST_RESYNC_EPOCHS) {
                current_cost = tour_cost_dense(&tour, &dense, n);
            }
            if improves(current_cost, best_cost) {
                let exact = tour_cost_dense(&tour, &dense, n);
                current_cost = exact;
                if improves(exact, best_cost) {
                    best_cost = exact;
                    best.copy_from_slice(&tour);
                    send_path(progress_tx, &best, distances, best_cost);
                }
            }
        }
        improved = best_cost < best_before;
        completed = budget.epoch();
    }

    log_stop(&budget, deadline_hit, completed);
    (best, completed)
}

#[allow(clippy::too_many_arguments)]
fn run_sampled(
    distances: &dyn DistanceSource,
    opts: &TabuOptions,
    progress_tx: Option<&mpsc::Sender<ProgressMessage>>,
    started: Instant,
    mut tour: Vec<usize>,
    mut best: Vec<usize>,
) -> (Vec<usize>, usize) {
    let n = tour.len();
    let mut current_cost = tour_cost_source(&tour, distances, n);
    let mut best_cost = current_cost;
    let mut expiry: HashMap<u64, u64> = HashMap::new();
    let (ten_min, ten_max) = tenure_bounds(n);
    let mut rng = seeded_rng(opts.heuristic.seed);
    let mut tenure = rng.random_range(ten_min..=ten_max);
    let mut budget = Budget::new(opts.heuristic.epochs, opts.heuristic.stagnation_epochs);
    let deadline = if opts.max_seconds > 0.0 {
        Duration::try_from_secs_f64(opts.max_seconds)
            .ok()
            .and_then(|duration| started.checked_add(duration))
    } else {
        None
    };
    let mut improved = true;
    let mut deadline_hit = false;
    let mut completed = 0usize;

    while budget.record(improved) {
        if deadline.is_some_and(|deadline| Instant::now() >= deadline) {
            deadline_hit = true;
            break;
        }
        let epoch = budget.index();
        let iteration = epoch as u64 + 1;
        if epoch > 0 && epoch.is_multiple_of(2 * ten_max) {
            tenure = rng.random_range(ten_min..=ten_max);
        }
        let best_before = best_cost;

        if let Some((i, j, delta)) = select_sampled(
            &tour,
            distances,
            n,
            &expiry,
            iteration,
            current_cost,
            best_cost,
            &mut rng,
        ) {
            let a = tour[i];
            let b = tour[i + 1];
            let c = tour[j];
            let e = tour[(j + 1) % n];
            expiry.insert(edge_key(a, b, n), iteration + tenure as u64);
            expiry.insert(edge_key(c, e, n), iteration + tenure as u64);
            tour[i + 1..=j].reverse();
            current_cost += delta;

            if epoch.is_multiple_of(COST_RESYNC_EPOCHS) {
                current_cost = tour_cost_source(&tour, distances, n);
            }
            if improves(current_cost, best_cost) {
                let exact = tour_cost_source(&tour, distances, n);
                current_cost = exact;
                if improves(exact, best_cost) {
                    best_cost = exact;
                    best.copy_from_slice(&tour);
                    send_path(progress_tx, &best, distances, best_cost);
                }
            }
        }
        if epoch.is_multiple_of(ten_max) {
            prune_expiry(&mut expiry, iteration);
        }
        improved = best_cost < best_before;
        completed = budget.epoch();
    }

    log_stop(&budget, deadline_hit, completed);
    (best, completed)
}

fn log_stop(budget: &Budget, deadline_hit: bool, completed: usize) {
    if deadline_hit {
        tracing::info!(
            epoch = completed,
            "tabu: deadline reached, returning the best tour"
        );
    } else if budget.converged() {
        tracing::info!(
            epoch = completed,
            stagnation_epochs = budget.stale_epochs(),
            "tabu: converged, no improvement for the stagnation limit"
        );
    } else {
        tracing::info!(epoch = completed, "tabu: epoch cap reached");
    }
}

pub fn solve(
    problem: &TspProblem,
    opts: &TabuOptions,
    progress_tx: Option<&mpsc::Sender<ProgressMessage>>,
    init_tour: Option<&[usize]>,
) -> Solution {
    solve_inner(problem, opts, progress_tx, init_tour, None)
}

fn solve_inner(
    problem: &TspProblem,
    opts: &TabuOptions,
    progress_tx: Option<&mpsc::Sender<ProgressMessage>>,
    init_tour: Option<&[usize]>,
    forced_mode: Option<Mode>,
) -> Solution {
    let started = Instant::now();
    let cities = &problem.cities;
    let distances = problem.distances.as_ref();
    let n = cities.len();

    tracing::info!(
        cities = n,
        max_seconds = opts.max_seconds,
        stagnation_epochs = opts.heuristic.stagnation_epochs,
        "tabu search starting"
    );

    if n == 0 {
        if let Some(tx) = progress_tx {
            let _ = tx.send(ProgressMessage::Done);
        }
        return Solution::from_parts(&[], distances);
    }

    let seed_city_ids: Vec<usize> = match init_tour {
        Some(tour) => tour.to_vec(),
        None => cities.iter().map(|city| city.id).collect(),
    };

    // Fewer than four cities have no 2-opt move: every order is the same cycle.
    if n < 4 {
        let cost = distances.tour_length(&seed_city_ids);
        if let Some(tx) = progress_tx {
            let _ = tx.send(ProgressMessage::PathUpdate(
                Route::new(&seed_city_ids),
                cost,
            ));
            let _ = tx.send(ProgressMessage::Done);
        }
        return Solution::from_parts(&seed_city_ids, distances);
    }

    let tour = to_positions(&seed_city_ids, distances);
    let initial_cost = distances.tour_length(&seed_city_ids);
    let best = tour.clone();
    send_path(progress_tx, &best, distances, initial_cost as f64);

    let mode = forced_mode.unwrap_or_else(|| mode_for(n, opts.max_seconds));
    let (best, epochs) = match mode {
        Mode::FullScan => run_full(distances, opts, progress_tx, started, tour, best),
        Mode::Sampled => run_sampled(distances, opts, progress_tx, started, tour, best),
    };

    if let Some(tx) = progress_tx {
        let _ = tx.send(ProgressMessage::EpochUpdate(epochs));
        let _ = tx.send(ProgressMessage::Done);
    }
    Solution::from_parts(&to_city_ids(&best, distances), distances)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tsp::{HeuristicOptions, TspProblem, distance_matrix, kdtree, kdtree::KDPoint};

    fn tsp5_cities() -> Vec<KDPoint> {
        kdtree::build_points(&[
            vec![0.0, 0.0],
            vec![0.0, 0.5],
            vec![0.0, 1.0],
            vec![1.0, 1.0],
            vec![1.0, 0.0],
        ])
    }

    fn opts(epochs: usize, stagnation: usize, max_seconds: f64) -> TabuOptions {
        TabuOptions {
            heuristic: HeuristicOptions {
                epochs,
                stagnation_epochs: stagnation,
                ..HeuristicOptions::default()
            },
            max_seconds,
        }
    }

    fn problem5() -> (TspProblem, Vec<KDPoint>) {
        let cities = tsp5_cities();
        let dm = distance_matrix::from_cities(&cities);
        (TspProblem::new(cities.clone(), dm), cities)
    }

    #[test]
    fn improves_uses_a_relative_epsilon() {
        assert!(improves(99.999_999, 100.0));
        assert!(!improves(100.0 - 1e-12, 100.0));
        assert!(!improves(100.0, 100.0));
    }

    #[test]
    fn tenure_bounds_scale_with_n_and_have_a_floor() {
        assert_eq!(tenure_bounds(3), (4, 4));
        assert_eq!(tenure_bounds(14), (4, 5));
        assert_eq!(tenure_bounds(100), (20, 30));
        assert_eq!(tenure_bounds(1000), (200, 300));
    }

    #[test]
    fn mode_selection_uses_the_surface_cache_budget() {
        assert_eq!(mode_for(4729, 280.0), Mode::FullScan);
        assert_eq!(mode_for(4730, 280.0), Mode::Sampled);
        assert_eq!(mode_for(2364, 10.0), Mode::FullScan);
        assert_eq!(mode_for(2365, 10.0), Mode::Sampled);
        assert_eq!(mode_for(10_000, 280.0), Mode::Sampled);
        assert_eq!(mode_for(3, 0.0), Mode::FullScan);
    }

    #[test]
    fn select_rejects_a_tabu_improving_move_and_takes_the_best_worsening_move() {
        // Five-city custom matrix. The (1,3) move improves the tour by 18, and the (2,4)
        // move by 9, but both are tabu. The best non-tabu move is (0,2) or (1,4), delta +10.
        let dense: Vec<f32> = vec![
            0.0, 1.0, 20.0, 20.0, 20.0, 1.0, 0.0, 10.0, 1.0, 20.0, 20.0, 10.0, 0.0, 10.0, 1.0,
            20.0, 1.0, 10.0, 0.0, 10.0, 20.0, 20.0, 1.0, 10.0, 0.0,
        ];
        let tour = [0usize, 1, 2, 3, 4];
        let n = 5;
        let mut edge_len = [0f64; 5];
        for k in 0..n {
            edge_len[k] = dense[tour[k] * n + tour[(k + 1) % n]] as f64;
        }
        let mut expiry = vec![0u64; n * n];
        expiry[edge_key(1, 3, n) as usize] = 100;
        expiry[edge_key(2, 4, n) as usize] = 100;
        let mut rng = rand::rng();

        let selected = select_full(
            &tour, &dense, n, &expiry, 1, 51.0, 30.0, &edge_len, &mut rng,
        )
        .expect("there is a non-tabu move");
        assert!(
            (selected.2 - 10.0).abs() < 1e-9,
            "the tabu improving moves must be skipped, got delta {}",
            selected.2
        );
        assert!(
            (selected.0, selected.1) == (0, 2) || (selected.0, selected.1) == (1, 4),
            "unexpected move {:?}",
            (selected.0, selected.1)
        );

        // Once the expiry passes, the -18 move is admissible again.
        let mut released = expiry.clone();
        released[edge_key(1, 3, n) as usize] = 2;
        released[edge_key(2, 4, n) as usize] = 2;
        let selected = select_full(
            &tour, &dense, n, &released, 3, 51.0, 30.0, &edge_len, &mut rng,
        )
        .expect("the released move is admissible");
        assert_eq!((selected.0, selected.1), (1, 3));
        assert!((selected.2 + 18.0).abs() < 1e-9);
    }

    #[test]
    fn solve_visits_all_cities() {
        let (problem, cities) = problem5();
        let solution = solve(&problem, &opts(200, 0, 0.0), None, None);
        let mut visited = solution.route().to_vec();
        visited.sort_unstable();
        assert_eq!(
            visited,
            cities.iter().map(|city| city.id).collect::<Vec<_>>()
        );
    }

    #[test]
    fn solve_tour_length_is_positive() {
        let (problem, _) = problem5();
        let solution = solve(&problem, &opts(200, 0, 0.0), None, None);
        assert!(solution.total > 0.0);
    }

    #[test]
    fn solve_respects_initial_tour_and_never_worsens_it() {
        let (problem, cities) = problem5();
        let optimal: Vec<usize> = cities.iter().map(|city| city.id).collect();
        let initial_cost = problem.distances.tour_length(&optimal);
        let solution = solve(&problem, &opts(1, 0, 0.0), None, Some(&optimal));
        assert!(solution.total <= initial_cost + 1e-4);
    }

    #[test]
    fn small_instance_returns_the_seed() {
        let cities = kdtree::build_points(&[vec![0.0, 0.0], vec![1.0, 0.0], vec![0.0, 1.0]]);
        let dm = distance_matrix::from_cities(&cities);
        let problem = TspProblem::new(cities, dm);
        let solution = solve(&problem, &TabuOptions::default(), None, None);
        assert_eq!(solution.route().len(), 3);
    }

    #[test]
    fn sampled_mode_returns_a_valid_tour() {
        let (problem, cities) = problem5();
        let solution = solve_inner(&problem, &opts(50, 0, 0.0), None, None, Some(Mode::Sampled));
        let mut visited = solution.route().to_vec();
        visited.sort_unstable();
        assert_eq!(
            visited,
            cities.iter().map(|city| city.id).collect::<Vec<_>>()
        );
    }

    #[test]
    fn deadline_returns_a_valid_tour() {
        let (problem, cities) = problem5();
        let solution = solve(&problem, &opts(0, 0, 0.001), None, None);
        let mut visited = solution.route().to_vec();
        visited.sort_unstable();
        assert_eq!(
            visited,
            cities.iter().map(|city| city.id).collect::<Vec<_>>()
        );
    }

    #[test]
    fn sampled_expiry_prunes_to_live_entries() {
        let mut expiry: HashMap<u64, u64> = HashMap::new();
        let tenure_max = 30u64;
        for iteration in 1..=60u64 {
            expiry.insert(iteration, iteration + 10);
            expiry.insert(iteration + 1000, iteration + 10);
            if iteration % tenure_max == 0 {
                prune_expiry(&mut expiry, iteration);
                assert!(
                    expiry.len() <= 4 * tenure_max as usize,
                    "map grew to {} after prune",
                    expiry.len()
                );
            }
        }
        assert!(expiry.values().all(|expiry| *expiry > 60));
    }

    #[test]
    fn aspiration_allows_a_tabu_move_that_beats_the_best() {
        let dense: Vec<f32> = vec![
            0.0, 1.0, 20.0, 20.0, 20.0, 1.0, 0.0, 10.0, 1.0, 20.0, 20.0, 10.0, 0.0, 10.0, 1.0,
            20.0, 1.0, 10.0, 0.0, 10.0, 20.0, 20.0, 1.0, 10.0, 0.0,
        ];
        let tour = [0usize, 1, 2, 3, 4];
        let n = 5;
        let mut edge_len = [0f64; 5];
        for k in 0..n {
            edge_len[k] = dense[tour[k] * n + tour[(k + 1) % n]] as f64;
        }
        let mut expiry = vec![0u64; n * n];
        expiry[edge_key(1, 3, n) as usize] = 100;
        expiry[edge_key(2, 4, n) as usize] = 100;
        let mut rng = rand::rng();

        let selected = select_full(
            &tour, &dense, n, &expiry, 1, 51.0, 60.0, &edge_len, &mut rng,
        )
        .expect("the aspirating move is admissible");
        assert_eq!((selected.0, selected.1), (1, 3));
        assert!((selected.2 + 18.0).abs() < 1e-9);
    }

    #[test]
    fn progress_reports_the_best_path_and_one_done() {
        let (problem, _) = problem5();
        let (tx, rx) = mpsc::channel();
        let solution = solve(&problem, &opts(200, 0, 0.0), Some(&tx), None);
        drop(tx);
        let messages: Vec<ProgressMessage> = rx.try_iter().collect();
        let updates: Vec<f32> = messages
            .iter()
            .filter_map(|message| match message {
                ProgressMessage::PathUpdate(_, cost) => Some(*cost),
                _ => None,
            })
            .collect();
        let done = messages
            .iter()
            .filter(|message| matches!(message, ProgressMessage::Done))
            .count();
        assert!(!updates.is_empty(), "the best path must be reported");
        assert_eq!(done, 1, "exactly one Done message");
        let last = *updates.last().unwrap();
        assert!((last - solution.total).abs() < 1e-4);
    }

    #[test]
    fn stagnation_and_epoch_caps_return_a_valid_tour() {
        let (problem, cities) = problem5();
        for options in [opts(0, 1, 0.0), opts(1, 0, 0.0)] {
            let solution = solve(&problem, &options, None, None);
            let mut visited = solution.route().to_vec();
            visited.sort_unstable();
            assert_eq!(
                visited,
                cities.iter().map(|city| city.id).collect::<Vec<_>>()
            );
        }
    }

    #[test]
    fn deadline_reports_only_completed_epochs() {
        let (problem, _) = problem5();
        let (tx, rx) = mpsc::channel();
        let _ = solve(&problem, &opts(0, 0, 1e-9), Some(&tx), None);
        drop(tx);
        let epochs = rx
            .try_iter()
            .filter_map(|message| match message {
                ProgressMessage::EpochUpdate(epoch) => Some(epoch),
                _ => None,
            })
            .last()
            .unwrap_or(usize::MAX);
        assert_eq!(
            epochs, 0,
            "a deadline before the first body must report zero epochs"
        );
    }

    #[test]
    fn degenerate_instances_return_valid_finite_tours() {
        let cases = [
            (
                "square",
                kdtree::build_points(&[
                    vec![0.0, 0.0],
                    vec![1.0, 0.0],
                    vec![1.0, 1.0],
                    vec![0.0, 1.0],
                ]),
            ),
            (
                "duplicates",
                kdtree::build_points(&[
                    vec![0.0, 0.0],
                    vec![0.0, 0.0],
                    vec![1.0, 0.0],
                    vec![1.0, 0.0],
                    vec![0.0, 1.0],
                    vec![0.0, 1.0],
                ]),
            ),
            (
                "collinear",
                kdtree::build_points(&[
                    vec![0.0, 0.0],
                    vec![1.0, 0.0],
                    vec![2.0, 0.0],
                    vec![3.0, 0.0],
                    vec![4.0, 0.0],
                    vec![5.0, 0.0],
                ]),
            ),
        ];
        for (name, cities) in cases {
            let dm = distance_matrix::from_cities(&cities);
            let problem = TspProblem::new(cities.clone(), dm);
            let solution = solve(&problem, &opts(50, 0, 0.0), None, None);
            assert!(solution.total.is_finite(), "{name}: non-finite cost");
            let mut visited = solution.route().to_vec();
            visited.sort_unstable();
            assert_eq!(
                visited,
                cities.iter().map(|city| city.id).collect::<Vec<_>>(),
                "{name}: invalid tour"
            );
        }
    }
}
