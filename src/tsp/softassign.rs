//! Softassign / Sinkhorn relaxation solver.
//!
//! Relaxes the permutation matrix over the Birkhoff polytope with annealed Sinkhorn
//! normalization, rounds the result to a cycle cover with an exact assignment, and merges the
//! subtours with greedy successor-swap exchanges. The mechanism is deterministic: fixed scan
//! order and no RNG. Rounding ties resolve by column position; patching ties resolve in cycle
//! order starting from the lowest city id.

use std::sync::mpsc;

use super::assignment;
use super::progress::ProgressMessage;
use super::route::Route;
use super::{DistanceSource, Position, SoftassignOptions, Solution, TspProblem};

/// Dense `n × n` `f32` matrix: 4 bytes per entry, so 4096 cities is 64 MiB for the matrix
/// alone. Rounding reuses one 128 MiB `f64` buffer; peak is about 192 MiB before the problem's
/// distance source.
pub const SOFTASSIGN_MAX_CITIES: usize = 4096;

/// One progress update per this many merges keeps the channel from carrying one message per
/// merge on `dsj1000`, where the rounded cover can have hundreds of cycles.
const MERGE_BATCH: usize = 10;

/// Runs the solver directly. Prefer `solve_with_context`, which enforces the city cap before
/// this function allocates the dense matrix.
pub fn solve(
    problem: &TspProblem,
    opts: &SoftassignOptions,
    progress_tx: Option<&mpsc::Sender<ProgressMessage>>,
    _init_tour: Option<&[usize]>,
) -> Solution {
    let dm = problem.distances.as_ref();
    let n = dm.num_cities();
    tracing::info!(cities = n, "softassign starting");

    if n == 0 {
        if let Some(tx) = progress_tx {
            let _ = tx.send(ProgressMessage::Done);
        }
        return Solution::from_parts(&[], dm);
    }

    let input_ids = input_order_ids(dm, n);

    // Every cycle of three or fewer cities is the same tour, and there is no subtour to patch.
    if n <= 3 {
        send_snapshot(progress_tx, dm, &input_ids);
        if let Some(tx) = progress_tx {
            let _ = tx.send(ProgressMessage::Done);
        }
        return Solution::from_parts(&input_ids, dm);
    }

    // The relaxation takes seconds on large instances, so show the input order immediately.
    send_snapshot(progress_tx, dm, &input_ids);

    let matrix = build_cost_matrix(dm, n);
    let cmax = max_off_diagonal(&matrix, n);
    if cmax <= 0.0 || !cmax.is_finite() {
        // All off-diagonal distances are zero (duplicate points); the input order is already
        // a valid, zero-cost tour.
        if let Some(tx) = progress_tx {
            let _ = tx.send(ProgressMessage::Done);
        }
        return Solution::from_parts(&input_ids, dm);
    }

    let tau_max = cmax / 2.0;
    let tau_min = cmax / 10_000.0;
    let mut scores = sinkhorn_scores(&matrix, n, tau_max, tau_min, opts);
    let succ = round_scores(&mut scores, n);
    // The scores are no longer needed; freeing them before patching keeps the peak memory
    // bounded at n = 4096.
    drop(scores);
    debug_assert!(is_permutation(&succ));

    let (route, merges) = patch_cover(succ, &matrix, dm, &input_ids, progress_tx);
    tracing::info!(merges, "softassign patched");

    // The last batched snapshot can still be a multi-cycle cover, so always end with the tour.
    send_snapshot(progress_tx, dm, &route);
    if let Some(tx) = progress_tx {
        let _ = tx.send(ProgressMessage::Done);
    }
    Solution::from_parts(&route, dm)
}

fn input_order_ids(dm: &dyn DistanceSource, n: usize) -> Vec<usize> {
    (0..n).map(|pos| city_id(dm, pos)).collect()
}

fn build_cost_matrix(dm: &dyn DistanceSource, n: usize) -> Vec<f32> {
    let mut matrix = vec![0.0f32; n * n];
    for i in 0..n {
        for j in 0..n {
            if i == j {
                continue;
            }
            matrix[i * n + j] = dm
                .distance_by_pos(Position::new(i), Position::new(j))
                .expect("DistanceSource must return a distance for valid positions");
        }
    }
    matrix
}

fn max_off_diagonal(matrix: &[f32], n: usize) -> f64 {
    let mut max = 0.0f64;
    for i in 0..n {
        for j in 0..n {
            if i != j {
                max = max.max(f64::from(matrix[i * n + j]));
            }
        }
    }
    max
}

fn geometric_schedule(tau_max: f64, tau_min: f64, steps: usize) -> Vec<f64> {
    if steps <= 1 {
        return vec![tau_min];
    }
    let ratio = tau_min / tau_max;
    (0..steps)
        .map(|k| tau_max * ratio.powf(k as f64 / (steps - 1) as f64))
        .collect()
}

/// Runs the annealed Sinkhorn normalization and returns the final score matrix `M`.
fn sinkhorn_scores(
    matrix: &[f32],
    n: usize,
    tau_max: f64,
    tau_min: f64,
    opts: &SoftassignOptions,
) -> Vec<f64> {
    let steps = opts.tau_steps.max(1);
    let sweeps = opts.sinkhorn_sweeps.max(1);
    let schedule = geometric_schedule(tau_max, tau_min, steps);

    // Potentials are f64 even though the distance matrix is f32: the log-sum-exp updates
    // accumulate, and the extra precision costs one vector per row.
    let mut u = vec![0.0f64; n];
    let mut v = vec![0.0f64; n];

    for &tau in &schedule {
        for _ in 0..sweeps {
            for (i, u_i) in u.iter_mut().enumerate() {
                *u_i = -tau * logsumexp_row(&v, matrix, n, i, tau);
            }
            for (j, v_j) in v.iter_mut().enumerate() {
                *v_j = -tau * logsumexp_col(&u, matrix, n, j, tau);
            }
        }
    }

    let tau = *schedule.last().expect("schedule is non-empty");
    let mut scores = vec![0.0f64; n * n];
    for i in 0..n {
        for j in 0..n {
            if i == j {
                continue;
            }
            let exponent = (u[i] + v[j] - f64::from(matrix[i * n + j])) / tau;
            scores[i * n + j] = exponent.exp();
        }
    }
    scores
}

fn logsumexp_row(v: &[f64], matrix: &[f32], n: usize, i: usize, tau: f64) -> f64 {
    let mut max = f64::NEG_INFINITY;
    for j in 0..n {
        if j == i {
            continue;
        }
        let z = (v[j] - f64::from(matrix[i * n + j])) / tau;
        if z > max {
            max = z;
        }
    }
    let mut sum = 0.0f64;
    for j in 0..n {
        if j == i {
            continue;
        }
        let z = (v[j] - f64::from(matrix[i * n + j])) / tau;
        sum += (z - max).exp();
    }
    max + sum.ln()
}

fn logsumexp_col(u: &[f64], matrix: &[f32], n: usize, j: usize, tau: f64) -> f64 {
    let mut max = f64::NEG_INFINITY;
    for i in 0..n {
        if i == j {
            continue;
        }
        let z = (u[i] - f64::from(matrix[i * n + j])) / tau;
        if z > max {
            max = z;
        }
    }
    let mut sum = 0.0f64;
    for i in 0..n {
        if i == j {
            continue;
        }
        let z = (u[i] - f64::from(matrix[i * n + j])) / tau;
        sum += (z - max).exp();
    }
    max + sum.ln()
}

fn round_scores(scores: &mut [f64], n: usize) -> Vec<usize> {
    // Negate in place: the scores buffer becomes the assignment cost buffer, so the two f64
    // matrices do not coexist at the 4096-city cap.
    for score in scores.iter_mut() {
        *score = -*score;
    }
    // A row whose off-diagonal scores all underflow leaves every cost at zero, and the
    // assignment would then be free to pick the identity. The relaxation's diagonal is not a
    // real edge, so forbid it explicitly rather than relying on the score being positive.
    for i in 0..n {
        scores[i * n + i] = 1e9;
    }
    assignment::min_cost_assignment(scores, n)
}

struct Merge {
    a: usize,
    b: usize,
}

/// Merges the rounded cycle cover into one cycle, returning the city-id route and merge count.
fn patch_cover(
    mut succ: Vec<usize>,
    matrix: &[f32],
    dm: &dyn DistanceSource,
    city_ids: &[usize],
    progress_tx: Option<&mpsc::Sender<ProgressMessage>>,
) -> (Vec<usize>, usize) {
    let n = succ.len();
    let mut merges = 0usize;

    send_snapshot(progress_tx, dm, &cover_to_ids(&succ, city_ids, n));

    while let Some(merge) = cheapest_merge(&succ, matrix, city_ids, n) {
        succ.swap(merge.a, merge.b);
        merges += 1;
        if merges.is_multiple_of(MERGE_BATCH) {
            send_snapshot(progress_tx, dm, &cover_to_ids(&succ, city_ids, n));
        }
    }
    debug_assert_eq!(
        cycles_of(&succ, city_ids, n).len(),
        1,
        "patching must end with one cycle"
    );

    (cover_to_ids(&succ, city_ids, n), merges)
}

fn cheapest_merge(succ: &[usize], matrix: &[f32], city_ids: &[usize], n: usize) -> Option<Merge> {
    let cycles = cycles_of(succ, city_ids, n);
    if cycles.len() <= 1 {
        return None;
    }

    // Match the measured prototype's scan order: cycles in the order their lowest city
    // appears, then the pair of cycles, then each city in successor order. The first strict
    // minimum wins, so ties are stable without an explicit comparator.
    let mut best = f64::INFINITY;
    let mut best_pair = None;
    for (ci, ca) in cycles.iter().enumerate() {
        for cb in cycles.iter().skip(ci + 1) {
            for &a in ca {
                let sa = succ[a];
                for &b in cb {
                    let sb = succ[b];
                    let delta = f64::from(matrix[a * n + sb]) + f64::from(matrix[b * n + sa])
                        - f64::from(matrix[a * n + sa])
                        - f64::from(matrix[b * n + sb]);
                    if delta < best {
                        best = delta;
                        best_pair = Some(Merge { a, b });
                    }
                }
            }
        }
    }
    best_pair
}

fn cycles_of(succ: &[usize], city_ids: &[usize], n: usize) -> Vec<Vec<usize>> {
    let mut seen = vec![false; n];
    let mut cycles = Vec::new();
    for start in 0..n {
        if seen[start] {
            continue;
        }
        let mut cycle = Vec::new();
        let mut cur = start;
        while !seen[cur] {
            seen[cur] = true;
            cycle.push(cur);
            cur = succ[cur];
        }
        // Rotate to the cycle's lowest city id, then order the cycles by that id. Positions
        // are not city ids: the API and the parser preserve caller order, so a cover of
        // positions would otherwise break the documented lowest-id tie-break.
        let min_index = cycle
            .iter()
            .enumerate()
            .min_by_key(|&(_, &pos)| city_ids[pos])
            .map(|(index, _)| index)
            .unwrap_or(0);
        cycle.rotate_left(min_index);
        cycles.push(cycle);
    }
    cycles.sort_by_key(|cycle| city_ids[cycle[0]]);
    cycles
}

/// Traverses every cycle from its lowest unvisited city, so the snapshot is a full
/// permutation even while the cover still has several cycles.
fn cover_to_ids(succ: &[usize], city_ids: &[usize], n: usize) -> Vec<usize> {
    let mut seen = vec![false; n];
    let mut route = Vec::with_capacity(n);
    for start in 0..n {
        if seen[start] {
            continue;
        }
        let mut cur = start;
        loop {
            seen[cur] = true;
            route.push(city_ids[cur]);
            cur = succ[cur];
            if cur == start {
                break;
            }
        }
    }
    route
}

fn city_id(dm: &dyn DistanceSource, pos: usize) -> usize {
    dm.pos2city_id(Position::new(pos))
        .expect("position within num_cities must map to a city id")
}

fn send_snapshot(
    progress_tx: Option<&mpsc::Sender<ProgressMessage>>,
    dm: &dyn DistanceSource,
    route: &[usize],
) {
    if let Some(tx) = progress_tx {
        let _ = tx.send(ProgressMessage::PathUpdate(
            Route::new(route),
            dm.tour_length(route),
        ));
    }
}

fn is_permutation(succ: &[usize]) -> bool {
    let n = succ.len();
    let mut seen = vec![false; n];
    succ.iter().all(|&next| {
        if next >= n || seen[next] {
            false
        } else {
            seen[next] = true;
            true
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tsp::distance_matrix;
    use crate::tsp::kdtree;

    fn problem_from(coords: &[[f32; 2]]) -> TspProblem {
        let points = coords.iter().map(|c| vec![c[0], c[1]]).collect::<Vec<_>>();
        let cities = kdtree::build_points(&points);
        let dm = distance_matrix::from_cities_unrounded(&cities);
        TspProblem::new(cities, dm)
    }

    fn ring(n: usize) -> TspProblem {
        let coords: Vec<[f32; 2]> = (0..n)
            .map(|i| {
                let angle = std::f64::consts::TAU * i as f64 / n as f64;
                [angle.cos() as f32, angle.sin() as f32]
            })
            .collect();
        problem_from(&coords)
    }

    fn uniform_matrix(n: usize) -> Vec<f32> {
        // Patching never reads the diagonal: a permutation cover has no fixed points and the
        // pair (a, succ[a]) is always off-diagonal. Keep it at the production value anyway.
        let mut matrix = vec![1.0f32; n * n];
        for i in 0..n {
            matrix[i * n + i] = 0.0;
        }
        matrix
    }

    fn single_cycle(succ: &[usize]) -> bool {
        let n = succ.len();
        let mut seen = vec![false; n];
        let mut cycles = 0usize;
        for start in 0..n {
            if seen[start] {
                continue;
            }
            let mut cur = start;
            while !seen[cur] {
                seen[cur] = true;
                cur = succ[cur];
            }
            cycles += 1;
        }
        cycles == 1
    }

    #[test]
    fn sinkhorn_rows_and_columns_sum_to_one() {
        let n = 5;
        let problem = ring(n);
        let dm = problem.distances.as_ref();
        let matrix = build_cost_matrix(dm, n);
        let cmax = max_off_diagonal(&matrix, n);
        let opts = SoftassignOptions {
            tau_steps: 1,
            sinkhorn_sweeps: 2_000,
        };
        let scores = sinkhorn_scores(&matrix, n, cmax, cmax, &opts);

        for i in 0..n {
            let row: f64 = (0..n).map(|j| scores[i * n + j]).sum();
            assert!((row - 1.0).abs() < 1e-9, "row {i} sums to {row}");
        }
        for j in 0..n {
            let col: f64 = (0..n).map(|i| scores[i * n + j]).sum();
            assert!((col - 1.0).abs() < 1e-9, "column {j} sums to {col}");
        }
    }

    #[test]
    fn scores_are_finite_and_non_negative() {
        let n = 4;
        let problem = ring(n);
        let dm = problem.distances.as_ref();
        let matrix = build_cost_matrix(dm, n);
        let cmax = max_off_diagonal(&matrix, n);
        let scores = sinkhorn_scores(
            &matrix,
            n,
            cmax / 2.0,
            cmax / 10_000.0,
            &SoftassignOptions::default(),
        );
        assert!(scores.iter().all(|s| s.is_finite() && *s >= 0.0));
    }

    #[test]
    fn sinkhorn_scores_are_scale_invariant() {
        // The fixed 1e9 penalty used by the probe would be cheaper than a real edge at this
        // scale and would collapse the off-diagonal mass. Excluding the diagonal keeps the
        // relaxation scale-free.
        let n = 4;
        let base = vec![
            0.0, 1.0, 1.0, 1.0, //
            1.0, 0.0, 10.0, 1.0, //
            1.0, 10.0, 0.0, 1.0, //
            1.0, 1.0, 1.0, 0.0,
        ];
        let scale = 1e10f32;
        let scaled: Vec<f32> = base.iter().map(|v| v * scale).collect();
        let opts = SoftassignOptions::default();
        let base_scores = sinkhorn_scores(&base, n, 5.0, 0.001, &opts);
        let scaled_scores = sinkhorn_scores(&scaled, n, 5e10, 1e7, &opts);

        for i in 0..n {
            for j in 0..n {
                if i == j {
                    assert_eq!(base_scores[i * n + j], 0.0);
                    assert_eq!(scaled_scores[i * n + j], 0.0);
                    continue;
                }
                let a = base_scores[i * n + j];
                let b = scaled_scores[i * n + j];
                assert!(
                    (a - b).abs() <= 1e-6 * a.max(b).max(1.0),
                    "score ({i},{j}) changed with scale: {a} vs {b}"
                );
            }
        }
        assert!(
            (0..n * n)
                .filter(|k| k / n != k % n)
                .any(|k| base_scores[k] > 0.0),
            "off-diagonal mass must survive"
        );
    }

    #[test]
    fn rounding_forbids_self_loops_when_scores_are_all_zero() {
        let mut scores = vec![0.0; 9];
        let succ = round_scores(&mut scores, 3);
        assert!(is_permutation(&succ));
        assert!(succ.iter().enumerate().all(|(i, &j)| i != j));
    }

    #[test]
    fn rounding_returns_permutation_when_a_row_is_zero() {
        let mut scores = vec![1.0, 1.0, 1.0, 0.0, 0.0, 0.0, 1.0, 1.0, 1.0];
        let succ = round_scores(&mut scores, 3);
        assert!(is_permutation(&succ));
        assert_eq!(succ.len(), 3);
    }

    #[test]
    fn patching_merges_two_cycles() {
        let n = 4;
        let problem = problem_from(&[[0.0, 0.0], [1.0, 0.0], [2.0, 0.0], [3.0, 0.0]]);
        let dm = problem.distances.as_ref();
        let city_ids: Vec<usize> = (0..n).map(|pos| city_id(dm, pos)).collect();
        let matrix = uniform_matrix(n);
        let succ = vec![1, 0, 3, 2];
        let (route, merges) = patch_cover(succ, &matrix, dm, &city_ids, None);
        assert_eq!(merges, 1);
        assert_eq!(route.len(), n);
        assert!(is_permutation(
            &route
                .iter()
                .map(|id| dm.city_id2pos(*id).unwrap().into_inner())
                .collect::<Vec<_>>()
        ));
    }

    #[test]
    fn patching_breaks_ties_on_the_lowest_ids() {
        let n = 4;
        let problem = problem_from(&[[0.0, 0.0], [1.0, 0.0], [2.0, 0.0], [3.0, 0.0]]);
        let dm = problem.distances.as_ref();
        let city_ids: Vec<usize> = (0..n).map(|pos| city_id(dm, pos)).collect();
        let succ = vec![1, 0, 3, 2];
        let matrix = uniform_matrix(n);
        let merge = cheapest_merge(&succ, &matrix, &city_ids, n).expect("two cycles must merge");
        assert_eq!((merge.a, merge.b), (0, 2));
    }

    #[test]
    fn patching_uses_city_ids_not_positions() {
        let n = 4;
        let cities = vec![
            kdtree::KDPoint::new_with_id(40, &[0.0, 0.0]),
            kdtree::KDPoint::new_with_id(30, &[1.0, 0.0]),
            kdtree::KDPoint::new_with_id(20, &[2.0, 0.0]),
            kdtree::KDPoint::new_with_id(10, &[3.0, 0.0]),
        ];
        let dm = distance_matrix::from_cities_unrounded(&cities);
        let problem = TspProblem::new(cities, dm);
        let dm = problem.distances.as_ref();
        let city_ids: Vec<usize> = (0..n).map(|pos| city_id(dm, pos)).collect();

        // Positions are ordered 40, 30, 20, 10. The cycle containing city 10 is [2, 3] and
        // must be considered first, rotated to [3, 2]. The other cycle is [0, 1], rotated
        // to [1, 0]. The first tied pair is therefore (3, 1), not the position-first (0, 2).
        let succ = vec![1, 0, 3, 2];
        let matrix = uniform_matrix(n);
        let merge = cheapest_merge(&succ, &matrix, &city_ids, n).expect("two cycles must merge");
        assert_eq!((merge.a, merge.b), (3, 1));
    }

    #[test]
    fn already_single_cycle_is_unchanged() {
        let succ = vec![1, 2, 0];
        let matrix = uniform_matrix(3);
        assert!(cheapest_merge(&succ, &matrix, &[0, 1, 2], 3).is_none());
        assert!(single_cycle(&succ));
    }

    #[test]
    fn patching_returns_one_cycle_from_many_singletons() {
        let n = 22;
        let problem = ring(n);
        let dm = problem.distances.as_ref();
        let city_ids: Vec<usize> = (0..n).map(|pos| city_id(dm, pos)).collect();
        let matrix = uniform_matrix(n);
        let succ: Vec<usize> = (0..n).collect();
        let (route, merges) = patch_cover(succ, &matrix, dm, &city_ids, None);
        assert_eq!(merges, n - 1);
        assert_eq!(route.len(), n);
        let succ_ids: Vec<usize> = route
            .iter()
            .map(|id| dm.city_id2pos(*id).unwrap().into_inner())
            .collect();
        assert!(is_permutation(&succ_ids));
    }

    #[test]
    fn patching_loop_always_reaches_one_cycle() {
        let n = 22;
        let problem = ring(n);
        let dm = problem.distances.as_ref();
        let city_ids: Vec<usize> = (0..n).map(|pos| city_id(dm, pos)).collect();
        let matrix = uniform_matrix(n);
        let mut succ: Vec<usize> = (0..n).collect();
        let mut merges = 0usize;
        while let Some(merge) = cheapest_merge(&succ, &matrix, &city_ids, n) {
            succ.swap(merge.a, merge.b);
            merges += 1;
        }
        assert_eq!(merges, n - 1);
        assert_eq!(cycles_of(&succ, &city_ids, n).len(), 1);
    }

    #[test]
    fn progress_batches_merges_by_ten() {
        let n = 22;
        let problem = ring(n);
        let dm = problem.distances.as_ref();
        let city_ids: Vec<usize> = (0..n).map(|pos| city_id(dm, pos)).collect();
        let matrix = uniform_matrix(n);
        let succ: Vec<usize> = (0..n).collect();
        let (tx, rx) = mpsc::channel();
        let _ = patch_cover(succ, &matrix, dm, &city_ids, Some(&tx));
        drop(tx);

        let messages: Vec<ProgressMessage> = rx.iter().collect();
        // Initial snapshot plus one update at merge 10 and one at merge 20.
        assert_eq!(messages.len(), 3);
        assert!(matches!(messages[0], ProgressMessage::PathUpdate(_, _)));
        assert!(matches!(messages[1], ProgressMessage::PathUpdate(_, _)));
        assert!(matches!(messages[2], ProgressMessage::PathUpdate(_, _)));
    }

    #[test]
    fn solve_sends_input_cover_and_final_tour() {
        let problem = ring(6);
        let (tx, rx) = mpsc::channel();
        let solution = solve(&problem, &SoftassignOptions::default(), Some(&tx), None);
        drop(tx);

        let messages: Vec<ProgressMessage> = rx.iter().collect();
        // Input snapshot, rounded-cover snapshot, final tour, Done. Six cities cannot reach
        // the ten-merge batch threshold.
        assert_eq!(messages.len(), 4);
        assert!(matches!(messages[0], ProgressMessage::PathUpdate(_, _)));
        assert!(matches!(messages[1], ProgressMessage::PathUpdate(_, _)));
        assert!(matches!(messages[2], ProgressMessage::PathUpdate(_, _)));
        assert!(matches!(messages[3], ProgressMessage::Done));

        let mut expected: Vec<usize> = problem.cities.iter().map(|c| c.id).collect();
        expected.sort_unstable();
        for message in &messages {
            if let ProgressMessage::PathUpdate(route, cost) = message {
                let mut ids = route.route().to_vec();
                ids.sort_unstable();
                assert_eq!(ids, expected, "every snapshot must be a permutation");
                assert!(*cost >= 0.0);
            }
        }
        if let ProgressMessage::PathUpdate(route, _) = &messages[2] {
            assert_eq!(route.route(), solution.route());
        }
    }

    #[test]
    fn tiny_problem_sends_initial_and_done() {
        let problem = ring(3);
        let (tx, rx) = mpsc::channel();
        let solution = solve(&problem, &SoftassignOptions::default(), Some(&tx), None);
        drop(tx);

        assert_eq!(solution.route().len(), 3);
        assert_eq!(solution.route(), &[0, 1, 2]);
        let messages: Vec<ProgressMessage> = rx.iter().collect();
        assert_eq!(messages.len(), 2);
        assert!(matches!(messages[0], ProgressMessage::PathUpdate(_, _)));
        assert!(matches!(messages[1], ProgressMessage::Done));
    }

    #[test]
    fn solve_returns_a_valid_tour_on_a_small_ring() {
        for n in 4..=12 {
            let problem = ring(n);
            let solution = solve(&problem, &SoftassignOptions::default(), None, None);
            let mut ids = solution.route().to_vec();
            ids.sort_unstable();
            let mut expected: Vec<usize> = problem.cities.iter().map(|c| c.id).collect();
            expected.sort_unstable();
            assert_eq!(ids, expected, "n={n}");
            assert!(solution.total.is_finite());
        }
    }

    #[test]
    fn runs_are_identical() {
        let problem = ring(8);
        let a = solve(&problem, &SoftassignOptions::default(), None, None);
        let b = solve(&problem, &SoftassignOptions::default(), None, None);
        assert_eq!(a.route(), b.route());
        assert_eq!(a.total, b.total);
    }

    #[test]
    fn duplicate_points_return_a_valid_tour() {
        let problem = problem_from(&[[0.0, 0.0], [0.0, 0.0], [1.0, 1.0], [1.0, 1.0]]);
        let solution = solve(&problem, &SoftassignOptions::default(), None, None);
        assert_eq!(solution.route().len(), 4);
        assert!(solution.total.is_finite());
    }
}
