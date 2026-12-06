//! Variable Neighborhood Search (GVNS) solver.
//!
//! The solver alternates a variable-neighborhood descent over candidate-list 2-opt and
//! or-opt with an escalating shake: k = 1..3 pairwise disjoint segment reversals, then a
//! double-bridge at `K_MAX`. A shake resets to k = 1 only when its descent strictly improves
//! the best tour; otherwise the radius grows until it saturates.
//!
//! Tours are dense position sequences, the same representation `lin_kernighan` uses. Both
//! kernels work in place and allocate no tour buffer: 2-opt reverses a range, and or-opt
//! rotates the affected range and reverses the segment when needed, updating `pos` only
//! inside that range. Candidate lists are built once per solve.

use std::sync::mpsc;

use rand::{RngExt, SeedableRng};

use super::candidate_list::CandidateList;
use super::lin_kernighan;
use super::nearest_neighbor;
use super::progress::ProgressMessage;
use super::route::Route;
use super::two_opt_move;
use super::{DistanceSource, HeuristicOptions, Position, Solution, TspProblem, VnsOptions};

/// Strict-improvement tolerance for accepting a shake and for the descent's first
/// improvement. Matches the GLS convention: f64 deltas, so rounding noise is far below it.
const EPS: f64 = 1e-9;

/// Highest shake radius. `k = 4` is the double-bridge.
const K_MAX: usize = 4;

/// Bound on rejection sampling when placing disjoint reversal segments, so a tiny tour
/// cannot spin. The shake applies however many segments it found.
const SHAKE_ATTEMPTS: usize = 1_000;

pub fn solve(
    problem: &TspProblem,
    opts: &VnsOptions,
    progress_tx: Option<&mpsc::Sender<ProgressMessage>>,
    init_tour: Option<&[usize]>,
) -> Solution {
    let dm = problem.distances.as_ref();
    let n = dm.num_cities();
    tracing::info!(cities = n, "vns starting");

    if n == 0 {
        if let Some(tx) = progress_tx {
            let _ = tx.send(ProgressMessage::Done);
        }
        return Solution::from_parts(&[], dm);
    }

    let seed_ids: Vec<usize> = match init_tour {
        Some(tour) => tour.to_vec(),
        None => nearest_neighbor::solve(problem, &HeuristicOptions::default(), None, None)
            .route()
            .to_vec(),
    };

    let mut tour: Vec<usize> = match seed_ids
        .iter()
        .map(|&id| dm.city_id2pos(id).map(Position::into_inner))
        .collect()
    {
        Some(positions) => positions,
        // Unknown city IDs: hand the seed back unchanged, as `lin_kernighan` does.
        None => {
            if let Some(tx) = progress_tx {
                let _ = tx.send(ProgressMessage::Done);
            }
            return Solution::new(&seed_ids, problem);
        }
    };

    // Fewer than four cities have no 2-opt or or-opt move: every order is the same cycle.
    if n < 4 || !is_permutation(&tour, n) {
        if let Some(tx) = progress_tx {
            let _ = tx.send(ProgressMessage::PathUpdate(
                Route::new(&seed_ids),
                dm.tour_length(&seed_ids),
            ));
            let _ = tx.send(ProgressMessage::Done);
        }
        return Solution::from_parts(&seed_ids, dm);
    }

    let k = opts.heuristic.n_nearest;
    let candidates = if dm.is_coordinate_metric() {
        CandidateList::build(&problem.cities, k)
    } else {
        CandidateList::build_from_distances(dm, &problem.cities, k)
    };
    let candidates = match candidates {
        Ok(candidates) => candidates,
        Err(e) => {
            tracing::warn!(
                error = e,
                "VNS candidate list unavailable; returning the seed tour"
            );
            if let Some(tx) = progress_tx {
                let _ = tx.send(ProgressMessage::PathUpdate(
                    Route::new(&seed_ids),
                    dm.tour_length(&seed_ids),
                ));
                let _ = tx.send(ProgressMessage::Done);
            }
            return Solution::from_parts(&seed_ids, dm);
        }
    };

    let mut pos = make_pos(&tour, n);
    vnd(&mut tour, &mut pos, dm, &candidates);

    let mut best = tour.clone();
    let mut best_pos = pos.clone();
    let mut best_cost = tour_cost(&best, dm);
    tracing::info!(tour_length = best_cost, "vns seed improved");

    if let Some(tx) = progress_tx {
        let _ = tx.send(ProgressMessage::PathUpdate(
            Route::new(&positions_to_ids(&best, dm)),
            best_cost as f32,
        ));
    }

    let max_epochs = if opts.heuristic.epochs == 0 {
        usize::MAX
    } else {
        opts.heuristic.epochs
    };
    let max_stagnation = opts.heuristic.stagnation_epochs;

    let mut rng = rand::rngs::StdRng::seed_from_u64(opts.seed.unwrap_or_else(rand::random::<u64>));
    let mut radius = 1usize;
    let mut stagnation = 0usize;
    let mut epoch = 0usize;

    while epoch < max_epochs && (max_stagnation == 0 || stagnation < max_stagnation) {
        // Below eight cities the double-bridge is a no-op, so once the radius saturates the
        // loop cannot change the tour again. This is an iteration-based stop, not a clock.
        if n < 8 && radius == K_MAX {
            break;
        }

        let mut current = best.clone();
        let mut current_pos = best_pos.clone();
        shake(&mut current, &mut current_pos, &mut rng, radius);
        vnd(&mut current, &mut current_pos, dm, &candidates);

        let cost = tour_cost(&current, dm);
        let improved = cost < best_cost - EPS;
        if improved {
            best = current;
            best_pos = current_pos;
            best_cost = cost;
            if let Some(tx) = progress_tx {
                let _ = tx.send(ProgressMessage::PathUpdate(
                    Route::new(&positions_to_ids(&best, dm)),
                    best_cost as f32,
                ));
            }
        }
        radius = next_radius(improved, radius);
        stagnation = if improved { 0 } else { stagnation + 1 };
        epoch += 1;
    }

    if let Some(tx) = progress_tx {
        let _ = tx.send(ProgressMessage::Done);
    }
    Solution::from_parts(&positions_to_ids(&best, dm), dm)
}

/// Resets the radius after an improving shake and saturates it after a failed one.
fn next_radius(improved: bool, radius: usize) -> usize {
    if improved { 1 } else { (radius + 1).min(K_MAX) }
}

/// One shake at `radius`: disjoint segment reversals for k = 1..3, a double-bridge at k = 4.
fn shake(tour: &mut Vec<usize>, pos: &mut [usize], rng: &mut impl RngExt, radius: usize) {
    if radius >= K_MAX {
        *tour = lin_kernighan::double_bridge(tour, rng);
        rebuild_pos(tour, pos);
        return;
    }
    shake_reversals(tour, pos, rng, radius);
}

fn shake_reversals(tour: &mut [usize], pos: &mut [usize], rng: &mut impl RngExt, radius: usize) {
    apply_segment_reversals(tour, pos, &pick_disjoint_segments(tour.len(), rng, radius));
}

/// Reverses exactly the chosen rank ranges, in order.
///
/// `two_opt_move::reverse_segment_with_pos` reverses the shorter side of the cycle when a
/// range is longer than `n / 2`. That is fine for a single 2-opt move, but in a multi-segment
/// shake it moves the ranks of the segments still to be applied, so it would not compose the
/// disjoint reversals the radius is meant to deliver.
fn apply_segment_reversals(tour: &mut [usize], pos: &mut [usize], segments: &[(usize, usize)]) {
    for &(i, j) in segments {
        reverse_exact(tour, pos, i, j);
    }
}

/// Reverses `tour[from..=to]` and updates `pos` for that range only.
fn reverse_exact(tour: &mut [usize], pos: &mut [usize], from: usize, to: usize) {
    if from >= to {
        return;
    }
    tour[from..=to].reverse();
    for rank in from..=to {
        pos[tour[rank]] = rank;
    }
}

/// Rotates `tour[from..=to]` left by `left` and updates `pos` for that range only.
fn rotate_exact(tour: &mut [usize], pos: &mut [usize], from: usize, to: usize, left: usize) {
    let len = to + 1 - from;
    if from >= to || left == 0 || left >= len {
        return;
    }
    tour[from..=to].rotate_left(left);
    for rank in from..=to {
        pos[tour[rank]] = rank;
    }
}

/// Samples up to `radius` pairwise disjoint non-wrapping segments of at least two cities.
///
/// Rejection sampling is bounded so a tiny tour cannot spin; the caller reverses whatever
/// segments were found.
fn pick_disjoint_segments(n: usize, rng: &mut impl RngExt, radius: usize) -> Vec<(usize, usize)> {
    let mut segments: Vec<(usize, usize)> = Vec::with_capacity(radius);
    let mut attempts = 0usize;

    while segments.len() < radius && attempts < SHAKE_ATTEMPTS {
        attempts += 1;
        if n < 4 {
            break;
        }
        // Non-wrapping segments of at least two cities: a one-city reversal is a no-op.
        let i = rng.random_range(1..n - 1);
        let j = rng.random_range(i + 1..n);
        if segments.iter().any(|&(a, b)| i <= b && j >= a) {
            continue;
        }
        segments.push((i, j));
    }
    segments
}

/// Alternates the two neighborhoods to convergence until neither improves.
fn vnd(tour: &mut [usize], pos: &mut [usize], dm: &dyn DistanceSource, candidates: &CandidateList) {
    loop {
        let two_opt = two_opt_pass(tour, pos, dm, candidates);
        let or_opt = or_opt_pass(tour, pos, dm, candidates);
        if !two_opt && !or_opt {
            break;
        }
    }
}

/// First-improvement 2-opt over the candidate lists, treating the tour as cyclic.
fn two_opt_pass(
    tour: &mut [usize],
    pos: &mut [usize],
    dm: &dyn DistanceSource,
    candidates: &CandidateList,
) -> bool {
    let n = tour.len();
    let mut js = Vec::new();
    let mut any = false;
    let mut improved = true;

    while improved {
        improved = false;
        for i in 0..n.saturating_sub(1) {
            let a = tour[i];
            let b = tour[i + 1];
            route_candidates(candidates, pos, n, a, b, &mut js);
            for &j in &js {
                // j = n - 1 is the closing edge; j <= i + 1 and the whole-tour reversal
                // (i = 0, j = n - 1) are not useful moves.
                if j <= i + 1 || j >= n || (i == 0 && j == n - 1) {
                    continue;
                }
                let delta = two_opt_move::delta(tour, i, j, |x, y| distance(dm, x, y));
                if delta < -EPS {
                    two_opt_move::reverse_segment_with_pos(tour, pos, i + 1, j);
                    improved = true;
                    any = true;
                    break;
                }
            }
        }
    }
    any
}

/// First-improvement or-opt over the candidate lists, segments of 1..3 cities, modulo `n`.
fn or_opt_pass(
    tour: &mut [usize],
    pos: &mut [usize],
    dm: &dyn DistanceSource,
    candidates: &CandidateList,
) -> bool {
    let n = tour.len();
    let mut js = Vec::new();
    let mut any = false;
    let mut improved = true;

    while improved {
        improved = false;
        for i in 0..n {
            let prev = (i + n - 1) % n;
            // At most one move per starting position per pass: the outer loop rescans until
            // a clean pass, so restarting from i = 0 after every move is wasted work.
            'lengths: for seg_len in 1..=3 {
                if n <= seg_len + 1 {
                    continue;
                }
                let first = tour[i];
                let last = tour[(i + seg_len - 1) % n];
                route_candidates(candidates, pos, n, first, last, &mut js);
                for &j in &js {
                    if j == prev {
                        continue;
                    }
                    // Positions inside the segment are not insertion points.
                    if (j + n - i) % n < seg_len {
                        continue;
                    }
                    let Some((delta, reversed)) = relocation_delta(tour, dm, i, seg_len, j) else {
                        continue;
                    };
                    if delta < -EPS {
                        relocate_cyclic(tour, pos, i, seg_len, j, reversed);
                        improved = true;
                        any = true;
                        break 'lengths;
                    }
                }
            }
        }
    }
    any
}

/// Best delta for relocating `tour[i..i + seg_len]` (cyclic) after position `j`.
///
/// Returns the delta and whether the reversed orientation is the better one. Forward wins
/// ties, so the choice stays deterministic.
fn relocation_delta(
    tour: &[usize],
    dm: &dyn DistanceSource,
    i: usize,
    seg_len: usize,
    j: usize,
) -> Option<(f64, bool)> {
    let n = tour.len();
    let prev = (i + n - 1) % n;
    let after = (i + seg_len) % n;
    if j == prev {
        return None;
    }
    let first = tour[i];
    let last = tour[(i + seg_len - 1) % n];
    let x = tour[j];
    let y = tour[(j + 1) % n];

    let base = -(distance(dm, tour[prev], first) as f64)
        - (distance(dm, last, tour[after]) as f64)
        - (distance(dm, x, y) as f64)
        + (distance(dm, tour[prev], tour[after]) as f64);
    let forward = base + (distance(dm, x, first) as f64) + (distance(dm, last, y) as f64);
    let reversed = base + (distance(dm, x, last) as f64) + (distance(dm, first, y) as f64);

    if reversed < forward {
        Some((reversed, true))
    } else {
        Some((forward, false))
    }
}

/// Moves `tour[i..i + seg_len]` (cyclic) after position `j`, in place.
///
/// The relocation is expressed as one rotation of the affected range plus, for a reversed
/// move, one exact reversal. A wrapping segment is first normalised by rotating the whole
/// tour so it starts at the segment; that returns a rotation of the same cycle.
fn relocate_cyclic(
    tour: &mut [usize],
    pos: &mut [usize],
    i: usize,
    seg_len: usize,
    j: usize,
    reversed: bool,
) {
    let n = tour.len();
    debug_assert!((1..=3).contains(&seg_len));
    debug_assert!((j + n - i) % n >= seg_len, "insertion inside the segment");
    debug_assert!(
        j != (i + n - 1) % n,
        "insertion after the segment's predecessor"
    );

    if i + seg_len <= n {
        if j >= i + seg_len {
            // [S B] -> [B S]
            rotate_exact(tour, pos, i, j, seg_len);
            let seg_start = j + 1 - seg_len;
            if reversed {
                reverse_exact(tour, pos, seg_start, j);
            }
        } else {
            // [B S] -> [S B]
            let middle = i - j - 1;
            if middle > 0 {
                rotate_exact(tour, pos, j + 1, i + seg_len - 1, middle);
            }
            let seg_start = j + 1;
            if reversed {
                reverse_exact(tour, pos, seg_start, seg_start + seg_len - 1);
            }
        }
    } else {
        // A wrapping segment: start the tour at the segment, then apply the linear case.
        rotate_exact(tour, pos, 0, n - 1, i);
        let anchor = (j + n - i) % n;
        rotate_exact(tour, pos, 0, anchor, seg_len);
        let seg_start = anchor + 1 - seg_len;
        if reversed {
            reverse_exact(tour, pos, seg_start, anchor);
        }
    }
}

/// Candidate route positions adjacent to either endpoint, sorted and deduplicated.
fn route_candidates(
    candidates: &CandidateList,
    pos: &[usize],
    n: usize,
    a: usize,
    b: usize,
    out: &mut Vec<usize>,
) {
    out.clear();
    for city_pos in candidates
        .neighbours_by_pos(Position::new(a))
        .iter()
        .chain(candidates.neighbours_by_pos(Position::new(b)))
    {
        let rank = pos[city_pos.into_inner()];
        out.push(rank);
        out.push(if rank == 0 { n - 1 } else { rank - 1 });
    }
    out.sort_unstable();
    out.dedup();
}

fn make_pos(tour: &[usize], n: usize) -> Vec<usize> {
    debug_assert!(
        is_permutation(tour, n),
        "tour must be a permutation of 0..n"
    );
    let mut pos = vec![0usize; n];
    for (rank, &city) in tour.iter().enumerate() {
        pos[city] = rank;
    }
    pos
}

fn rebuild_pos(tour: &[usize], pos: &mut [usize]) {
    for (rank, &city) in tour.iter().enumerate() {
        pos[city] = rank;
    }
}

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

fn positions_to_ids(positions: &[usize], dm: &dyn DistanceSource) -> Vec<usize> {
    positions
        .iter()
        .map(|&pos| {
            dm.pos2city_id(Position::new(pos))
                .expect("position came from the index")
        })
        .collect()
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tsp::{VnsOptions, distance_matrix, kdtree};
    use rand::SeedableRng;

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

    fn opts(epochs: usize, seed: u64) -> VnsOptions {
        VnsOptions {
            heuristic: HeuristicOptions {
                seed: None,
                epochs,
                stagnation_epochs: 0,
                platoo_epochs: 500,
                n_nearest: 16,
                verbose: false,
            },
            seed: Some(seed),
        }
    }

    fn full_candidates(problem: &TspProblem) -> CandidateList {
        let n = problem.cities.len();
        CandidateList::build(&problem.cities, n.saturating_sub(1)).expect("unique ids")
    }

    fn permutations(n: usize) -> Vec<Vec<usize>> {
        fn go(prefix: &mut Vec<usize>, rest: &mut Vec<usize>, out: &mut Vec<Vec<usize>>) {
            if rest.is_empty() {
                out.push(prefix.clone());
                return;
            }
            for idx in 0..rest.len() {
                let city = rest.remove(idx);
                prefix.push(city);
                go(prefix, rest, out);
                prefix.pop();
                rest.insert(idx, city);
            }
        }
        let mut out = Vec::new();
        let mut rest: Vec<usize> = (0..n).collect();
        go(&mut Vec::new(), &mut rest, &mut out);
        out
    }

    fn best_tour_cost(problem: &TspProblem) -> f64 {
        let dm = problem.distances.as_ref();
        permutations(problem.cities.len())
            .iter()
            .map(|tour| tour_cost(tour, dm))
            .fold(f64::INFINITY, f64::min)
    }

    #[test]
    fn two_opt_kernel_cuts_the_closing_edge() {
        // Straight line 0..4 toured as 0,2,4,1,3. The only improving move at i = 2 cuts
        // (4,1) and the closing edge (3,0), reversing positions 3..=4.
        let problem = line(5);
        let dm = problem.distances.as_ref();
        let candidates = full_candidates(&problem);
        let mut tour = vec![0usize, 2, 4, 1, 3];
        let mut pos = make_pos(&tour, 5);
        let before = tour_cost(&tour, dm);

        assert!(
            two_opt_move::delta(&tour, 2, 4, |a, b| distance(dm, a, b)) < 0.0,
            "fixture must expose an improving closing-edge move"
        );
        assert!(two_opt_pass(&mut tour, &mut pos, dm, &candidates));
        assert!(tour_cost(&tour, dm) < before - EPS);
        for (rank, &city) in tour.iter().enumerate() {
            assert_eq!(pos[city], rank, "pos must stay consistent");
        }
    }

    #[test]
    fn or_opt_kernel_moves_a_wrapping_segment() {
        let problem = line(6);
        let dm = problem.distances.as_ref();

        // Find a tour whose improving relocation wraps position 0, so the fixture does not
        // depend on a hand-picked topology.
        let mut found = None;
        'outer: for tour in permutations(6) {
            for i in 0..6 {
                for seg_len in 1..=3 {
                    if 6 <= seg_len + 1 || i + seg_len <= 6 {
                        continue;
                    }
                    let prev = (i + 5) % 6;
                    for j in 0..6 {
                        if j == prev || (j + 6 - i) % 6 < seg_len {
                            continue;
                        }
                        let (delta, reversed) =
                            relocation_delta(&tour, dm, i, seg_len, j).expect("valid relocation");
                        if delta < -EPS {
                            found = Some((tour.clone(), i, seg_len, j, reversed));
                            break 'outer;
                        }
                    }
                }
            }
        }
        let (mut tour, i, seg_len, j, reversed) =
            found.expect("a wrapping or-opt improvement exists on six cities");
        let mut pos = make_pos(&tour, 6);
        let before = tour_cost(&tour, dm);
        relocate_cyclic(&mut tour, &mut pos, i, seg_len, j, reversed);
        assert!(tour_cost(&tour, dm) < before - EPS);
        assert!(is_permutation(&tour, 6));
        for (rank, &city) in tour.iter().enumerate() {
            assert_eq!(pos[city], rank, "pos must stay consistent");
        }
    }

    #[test]
    fn or_opt_delta_matches_recomputed_cost() {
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
        let tour: Vec<usize> = vec![0, 2, 4, 6, 1, 3, 5];
        let before = tour_cost(&tour, dm);

        for i in 0..7 {
            let prev = (i + 6) % 7;
            for seg_len in 1..=3 {
                for j in 0..7 {
                    if j == prev || (j + 7 - i) % 7 < seg_len {
                        continue;
                    }
                    let Some((delta, reversed)) = relocation_delta(&tour, dm, i, seg_len, j) else {
                        continue;
                    };
                    let mut moved = tour.clone();
                    let mut moved_pos = vec![0usize; 7];
                    relocate_cyclic(&mut moved, &mut moved_pos, i, seg_len, j, reversed);
                    let after = tour_cost(&moved, dm);
                    assert!(
                        (after - (before + delta)).abs() < 1e-6,
                        "i={i} len={seg_len} j={j}: delta {delta} != actual {}",
                        after - before
                    );
                }
            }
        }
    }

    #[test]
    fn two_opt_delta_matches_recomputed_cost() {
        let problem = line(8);
        let dm = problem.distances.as_ref();
        let tour: Vec<usize> = vec![0, 3, 6, 1, 4, 7, 2, 5];
        let before = tour_cost(&tour, dm);

        for i in 0..7 {
            for j in (i + 2)..8 {
                if i == 0 && j == 7 {
                    continue;
                }
                let delta = two_opt_move::delta(&tour, i, j, |a, b| distance(dm, a, b));
                let mut moved = tour.clone();
                moved[i + 1..=j].reverse();
                let after = tour_cost(&moved, dm);
                assert!(
                    (after - (before + delta)).abs() < 1e-6,
                    "i={i} j={j}: delta {delta} != actual {}",
                    after - before
                );
            }
        }
    }

    #[test]
    fn pos_array_stays_consistent() {
        let problem = line(10);
        let dm = problem.distances.as_ref();
        let candidates = full_candidates(&problem);
        let mut tour: Vec<usize> = (0..10).rev().collect();
        let mut pos = make_pos(&tour, 10);
        vnd(&mut tour, &mut pos, dm, &candidates);
        for (rank, &city) in tour.iter().enumerate() {
            assert_eq!(pos[city], rank);
        }
    }

    #[test]
    fn vnd_reaches_a_two_opt_and_or_opt_local_optimum() {
        let problem = problem_from(&[
            [0.0, 0.0],
            [3.0, 1.0],
            [6.0, 0.0],
            [7.0, 3.0],
            [4.0, 5.0],
            [1.0, 4.0],
            [3.0, 2.0],
        ]);
        let dm = problem.distances.as_ref();
        let candidates = full_candidates(&problem);
        let mut tour: Vec<usize> = vec![0, 4, 1, 6, 2, 5, 3];
        let mut pos = make_pos(&tour, 7);
        vnd(&mut tour, &mut pos, dm, &candidates);

        let n = tour.len();
        for i in 0..n - 1 {
            for j in (i + 2)..n {
                if i == 0 && j == n - 1 {
                    continue;
                }
                assert!(
                    two_opt_move::delta(&tour, i, j, |a, b| distance(dm, a, b)) >= -EPS,
                    "2-opt move i={i} j={j} still improves"
                );
            }
        }
        for i in 0..n {
            let prev = (i + n - 1) % n;
            for seg_len in 1..=3 {
                if n <= seg_len + 1 {
                    continue;
                }
                for j in 0..n {
                    if j == prev || (j + n - i) % n < seg_len {
                        continue;
                    }
                    let delta =
                        relocation_delta(&tour, dm, i, seg_len, j).expect("valid relocation");
                    assert!(
                        delta.0 >= -EPS,
                        "or-opt move i={i} len={seg_len} j={j} still improves"
                    );
                }
            }
        }
    }

    #[test]
    fn reversal_shake_returns_a_permutation() {
        let n = 12;
        let mut tour: Vec<usize> = (0..n).collect();
        let mut pos = make_pos(&tour, n);
        let mut rng = rand::rngs::StdRng::seed_from_u64(7);
        for radius in 1..=3 {
            shake_reversals(&mut tour, &mut pos, &mut rng, radius);
            assert!(is_permutation(&tour, n));
            for (rank, &city) in tour.iter().enumerate() {
                assert_eq!(pos[city], rank);
            }
        }
    }

    #[test]
    fn reversal_shake_segments_are_disjoint() {
        for n in [4usize, 5, 8, 20] {
            for seed in 0..50 {
                let mut rng = rand::rngs::StdRng::seed_from_u64(seed);
                let mut segments = pick_disjoint_segments(n, &mut rng, 3);
                segments.sort_unstable();
                for pair in segments.windows(2) {
                    assert!(
                        pair[0].1 < pair[1].0,
                        "n={n} seed={seed}: {:?} overlap",
                        segments
                    );
                }
                for &(i, j) in &segments {
                    assert!(i >= 1 && i < j && j < n);
                }
            }
        }
    }

    #[test]
    fn double_bridge_shake_is_noop_below_eight() {
        let mut rng = rand::rngs::StdRng::seed_from_u64(1);
        let tour: Vec<usize> = (0..7).collect();
        assert_eq!(lin_kernighan::double_bridge(&tour, &mut rng), tour);
    }

    #[test]
    fn k_resets_on_improvement_and_saturates_at_k_max() {
        assert_eq!(next_radius(true, 3), 1);
        assert_eq!(next_radius(false, 1), 2);
        assert_eq!(next_radius(false, 3), K_MAX);
        assert_eq!(next_radius(false, K_MAX), K_MAX);
    }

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
        ]);
        let options = opts(200, 11);
        let first = solve(&problem, &options, None, None);
        let second = solve(&problem, &options, None, None);
        assert_eq!(first.route(), second.route());
        assert_eq!(first.total, second.total);
    }

    #[test]
    fn different_seeds_can_differ() {
        let mut selections = std::collections::HashSet::new();
        for seed in 0..16 {
            let mut rng = rand::rngs::StdRng::seed_from_u64(seed);
            selections.insert(pick_disjoint_segments(20, &mut rng, 3));
        }
        assert!(selections.len() > 1, "the shake did not vary with the seed");
    }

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
    fn tiny_n_returns_seed() {
        for n in 2..=3 {
            let problem = line(n);
            let solution = solve(&problem, &opts(100, 1), None, None);
            assert_eq!(solution.len(), n);
            assert!(is_permutation(solution.route(), n));
        }
    }

    #[test]
    fn small_n_terminates() {
        for n in 4..=7 {
            let problem = line(n);
            let solution = solve(&problem, &opts(100_000, 5), None, None);
            assert!(is_permutation(solution.route(), n));
        }
    }

    #[test]
    fn duplicate_points_no_nan() {
        let problem = problem_from(&[[0.0, 0.0], [0.0, 0.0], [1.0, 0.0], [1.0, 0.0]]);
        let solution = solve(&problem, &opts(50, 2), None, None);
        assert!(solution.total.is_finite());
        assert!(is_permutation(solution.route(), 4));
    }

    #[test]
    fn collinear_points_valid() {
        let problem = line(12);
        let solution = solve(&problem, &opts(100, 4), None, None);
        assert!(is_permutation(solution.route(), 12));
        assert!(solution.total.is_finite());
    }

    #[test]
    fn all_zero_explicit_returns_seed() {
        let cities = kdtree::build_points(&(0..5).map(|i| vec![i as f32, 0.0]).collect::<Vec<_>>());
        let dm = crate::tsp::distance_matrix::DistanceMatrix::new(5, vec![0.0; 10], cities.clone())
            .expect("valid matrix");
        let problem = TspProblem::new(cities, dm);
        let solution = solve(&problem, &opts(20, 1), None, None);
        assert_eq!(solution.total, 0.0);
    }

    #[test]
    fn optimal_input_keeps_its_cost() {
        // Cities on a circle: the boundary order is the unique optimal tour.
        let n = 8;
        let coords: Vec<[f32; 2]> = (0..n)
            .map(|i| {
                let angle = std::f32::consts::TAU * i as f32 / n as f32;
                [angle.cos(), angle.sin()]
            })
            .collect();
        let problem = problem_from(&coords);
        let optimal = best_tour_cost(&problem);
        for seed in 0..3 {
            let solution = solve(&problem, &opts(200, seed), None, None);
            assert!(
                (solution.total as f64 - optimal).abs() < 1e-3,
                "seed {seed}: got {} want {optimal}",
                solution.total
            );
        }
    }

    #[test]
    fn partial_init_tour_is_returned_unchanged() {
        let problem = line(6);
        let seed: Vec<usize> = vec![0, 1, 2];
        let solution = solve(&problem, &opts(100, 1), None, Some(&seed));
        assert_eq!(solution.route(), seed.as_slice());
        assert_eq!(solution.total, problem.distances.tour_length(&seed));
    }

    #[test]
    fn reversal_shake_reverses_exact_ranges() {
        let mut tour: Vec<usize> = (0..10).collect();
        let mut pos = make_pos(&tour, 10);
        let segments = [(1usize, 4usize), (6, 8)];
        apply_segment_reversals(&mut tour, &mut pos, &segments);

        let mut expected: Vec<usize> = (0..10).collect();
        expected[1..=4].reverse();
        expected[6..=8].reverse();
        assert_eq!(tour, expected);
        for (rank, &city) in tour.iter().enumerate() {
            assert_eq!(pos[city], rank);
        }
    }

    #[test]
    fn relocate_cyclic_matches_a_reference_permutation() {
        use std::collections::BTreeSet;

        fn edges(tour: &[usize]) -> BTreeSet<(usize, usize)> {
            let n = tour.len();
            (0..n)
                .map(|i| {
                    let (a, b) = (tour[i], tour[(i + 1) % n]);
                    if a < b { (a, b) } else { (b, a) }
                })
                .collect()
        }

        fn reference(
            tour: &[usize],
            i: usize,
            seg_len: usize,
            j: usize,
            reversed: bool,
        ) -> Vec<usize> {
            let n = tour.len();
            let mut segment: Vec<usize> = (0..seg_len).map(|t| tour[(i + t) % n]).collect();
            if reversed {
                segment.reverse();
            }
            let anchor = tour[j];
            let mut rest: Vec<usize> = tour
                .iter()
                .enumerate()
                .filter(|(rank, _)| (*rank + n - i) % n >= seg_len)
                .map(|(_, &city)| city)
                .collect();
            let at = rest.iter().position(|&city| city == anchor).unwrap() + 1;
            rest.splice(at..at, segment);
            rest
        }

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
        let tour: Vec<usize> = vec![0, 2, 4, 6, 1, 3, 5];

        for i in 0..7 {
            let prev = (i + 6) % 7;
            for seg_len in 1..=3 {
                if 7 <= seg_len + 1 {
                    continue;
                }
                for j in 0..7 {
                    if j == prev || (j + 7 - i) % 7 < seg_len {
                        continue;
                    }
                    for reversed in [false, true] {
                        let mut moved = tour.clone();
                        let mut pos = make_pos(&tour, 7);
                        relocate_cyclic(&mut moved, &mut pos, i, seg_len, j, reversed);
                        let expected = reference(&tour, i, seg_len, j, reversed);
                        assert_eq!(
                            edges(&moved),
                            edges(&expected),
                            "i={i} len={seg_len} j={j} reversed={reversed}"
                        );
                        assert!(is_permutation(&moved, 7));
                        for (rank, &city) in moved.iter().enumerate() {
                            assert_eq!(
                                pos[city], rank,
                                "i={i} len={seg_len} j={j} reversed={reversed} tour={moved:?}"
                            );
                        }
                        let after = tour_cost(&moved, dm);
                        let expected_cost = tour_cost(&expected, dm);
                        assert!(
                            (after - expected_cost).abs() < 1e-6,
                            "i={i} len={seg_len} j={j} reversed={reversed}: cost mismatch"
                        );
                    }
                }
            }
        }
    }

    #[test]
    fn validate_rejects_zero_n_nearest() {
        let options = VnsOptions {
            heuristic: HeuristicOptions {
                n_nearest: 0,
                ..HeuristicOptions::default()
            },
            seed: None,
        };
        assert!(options.validate().is_err());
    }

    #[test]
    fn validate_rejects_both_stops_zero() {
        let options = VnsOptions {
            heuristic: HeuristicOptions {
                epochs: 0,
                stagnation_epochs: 0,
                ..HeuristicOptions::default()
            },
            seed: None,
        };
        assert!(options.validate().is_err());
    }
}
