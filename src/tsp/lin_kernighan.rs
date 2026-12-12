use super::DistanceSource;
use super::candidate_list::CandidateList;
use crate::tsp::progress::ProgressMessage;
use crate::tsp::{
    HeuristicOptions, LKOptions, Position, Solution, TspProblem, kdtree::KDPoint, nearest_neighbor,
    route::Route,
};
use rand::{RngExt, SeedableRng};
use std::sync::mpsc;

pub(crate) fn build_candidates(
    cities: &[KDPoint],
    k: usize,
) -> Result<CandidateList, &'static str> {
    super::candidate_list::CandidateList::build(cities, k)
}

fn send_progress(
    tx: Option<&mpsc::Sender<ProgressMessage>>,
    positions: &[usize],
    dm: &dyn DistanceSource,
    dist: f32,
) {
    if let Some(tx) = tx {
        let path = positions_to_ids(positions, dm);
        let _ = tx.send(ProgressMessage::PathUpdate(Route::new(&path), dist));
    }
}

pub fn solve(
    problem: &TspProblem,
    opts: &LKOptions,
    progress_tx: Option<&mpsc::Sender<ProgressMessage>>,
    init_tour: Option<&[usize]>,
) -> Solution {
    let dm = problem.distances.as_ref();
    let k = opts.heuristic.n_nearest;
    let n = dm.num_cities();
    let mut best_positions: Vec<usize> = match init_tour {
        Some(t) => match t
            .iter()
            .map(|&id| dm.city_id2pos(id).map(Position::into_inner))
            .collect()
        {
            Some(positions) => positions,
            None => return Solution::new(t, problem),
        },
        None => nearest_neighbor_positions(problem, dm),
    };

    if n < 4 || !is_permutation(&best_positions, n) {
        let ids = positions_to_ids(&best_positions, dm);
        return Solution::new(&ids, problem);
    }

    let candidates = if dm.is_coordinate_metric() {
        build_candidates(&problem.cities, k)
    } else {
        CandidateList::build_from_distances(dm, &problem.cities, k)
    };
    let candidates = match candidates {
        Ok(candidates) => candidates,
        Err(e) => {
            tracing::warn!(
                error = e,
                "LK candidate list unavailable; returning the seed tour"
            );
            return Solution::new(&positions_to_ids(&best_positions, dm), problem);
        }
    };

    let mut init_pos = make_pos(&best_positions, n);
    lk_pass(
        &mut best_positions,
        &mut init_pos,
        &candidates,
        dm,
        opts.max_depth,
    );
    drop(init_pos);
    let mut best_dist = tour_distance(&best_positions, dm);
    send_progress(progress_tx, &best_positions, dm, best_dist);

    let mut rng = rand::rngs::StdRng::seed_from_u64(
        opts.seed
            .or(opts.heuristic.seed)
            .unwrap_or_else(rand::random::<u64>),
    );
    let mut platoo = 0usize;
    for _ in 0..opts.heuristic.epochs {
        let mut candidate = double_bridge(&best_positions, &mut rng);
        let mut cand_pos = make_pos(&candidate, n);
        lk_pass(
            &mut candidate,
            &mut cand_pos,
            &candidates,
            dm,
            opts.max_depth,
        );
        let dist = tour_distance(&candidate, dm);
        if dist < best_dist {
            best_positions = candidate;
            best_dist = dist;
            platoo = 0;
            send_progress(progress_tx, &best_positions, dm, best_dist);
        } else {
            platoo += 1;
            if platoo >= opts.heuristic.platoo_epochs {
                break;
            }
        }
    }

    Solution::new(&positions_to_ids(&best_positions, dm), problem)
}

fn nearest_neighbor_positions(problem: &TspProblem, dm: &dyn DistanceSource) -> Vec<usize> {
    let nn_opts = HeuristicOptions {
        epochs: 1,
        ..HeuristicOptions::default()
    };
    nearest_neighbor::solve(problem, &nn_opts, None, None)
        .route()
        .iter()
        .map(|&id| {
            dm.city_id2pos(id)
                .expect("NN tour city is in the index")
                .into_inner()
        })
        .collect()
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

// ── Distance shorthand ────────────────────────────────────────────────────────

fn d(dm: &dyn DistanceSource, a: usize, b: usize) -> f32 {
    dm.distance_by_pos(Position::new(a), Position::new(b))
        .unwrap_or(f32::MAX)
}

// ── Flat-tour helpers (kept for solve() and tests) ────────────────────────────

fn make_pos(tour: &[usize], n: usize) -> Vec<usize> {
    debug_assert!(
        is_permutation(tour, n),
        "tour must be a permutation of 0..n"
    );
    let mut pos = vec![0usize; n];
    for (rank, &city_pos) in tour.iter().enumerate() {
        pos[city_pos] = rank;
    }
    pos
}

fn is_permutation(positions: &[usize], n: usize) -> bool {
    if positions.len() != n {
        return false;
    }
    let mut seen = vec![false; n];
    for &p in positions {
        if p >= n || seen[p] {
            return false;
        }
        seen[p] = true;
    }
    true
}

fn tour_distance(tour: &[usize], dm: &dyn DistanceSource) -> f32 {
    let n = tour.len();
    (0..n).map(|i| d(dm, tour[i], tour[(i + 1) % n])).sum()
}

#[cfg(test)]
fn apply_2opt_at(tour: &mut [usize], pos: &mut [usize], i: usize, j: usize) {
    tour[i..=j].reverse();
    for rank in i..=j {
        pos[tour[rank]] = rank;
    }
}

// ── Next/prev adjacency representation ───────────────────────────────────────

fn flat_to_next_prev(tour: &[usize]) -> (Vec<usize>, Vec<usize>) {
    let n = tour.len();
    let mut next = vec![0usize; n];
    let mut prev = vec![0usize; n];
    for i in 0..n {
        let a = tour[i];
        let b = tour[(i + 1) % n];
        next[a] = b;
        prev[b] = a;
    }
    (next, prev)
}

#[cfg(test)]
fn next_prev_to_flat(start: usize, next: &[usize], n: usize) -> Vec<usize> {
    let mut tour = Vec::with_capacity(n);
    let mut c = start;
    for _ in 0..n {
        tour.push(c);
        c = next[c];
    }
    debug_assert_eq!(c, start, "next-chain did not close after {n} steps");
    tour
}

// Walk next[] n times and verify a single Hamiltonian cycle. Used in tests and
// debug assertions only — O(n), never called in the hot loop.
#[cfg(test)]
fn is_single_cycle(start: usize, next: &[usize], n: usize) -> bool {
    let mut visited = vec![false; next.len()];
    let mut c = start;
    for _ in 0..n {
        if visited[c] {
            return false;
        }
        visited[c] = true;
        c = next[c];
    }
    c == start
}

fn is_tour_edge(a: usize, b: usize, next: &[usize], prev: &[usize]) -> bool {
    next[a] == b || prev[a] == b
}

// O(n) check: does applying this chain produce a single Hamiltonian cycle?
// Returns false if the chain would create a subtour (disconnected cycles).
fn chain_is_valid_tour(chain: &[usize], next: &[usize], positions: &[usize]) -> bool {
    let n = positions.len();
    if chain.len() < 4 {
        return false;
    }
    let k = chain.len() / 2;

    // Build prev from next.
    let mut prev_map = vec![0usize; n];
    for &c in positions {
        prev_map[next[c]] = c;
    }

    // Build mutable adjacency (2 neighbors per city).
    let mut adj: Vec<Vec<usize>> = vec![Vec::with_capacity(2); n];
    for &c in positions {
        adj[c].push(prev_map[c]);
        adj[c].push(next[c]);
    }

    // Remove broken edges.
    for i in 0..k {
        let a = chain[2 * i];
        let b = chain[2 * i + 1];
        adj[a].retain(|&x| x != b);
        adj[b].retain(|&x| x != a);
    }

    // Add interior added edges.
    for i in 0..k.saturating_sub(1) {
        let a = chain[2 * i + 1];
        let b = chain[2 * i + 2];
        adj[a].push(b);
        adj[b].push(a);
    }

    // Add closing edge (chain[last], chain[0]).
    let a = chain[chain.len() - 1];
    let b = chain[0];
    adj[a].push(b);
    adj[b].push(a);

    // Every city must have exactly 2 neighbors.
    for &c in positions {
        if adj[c].len() != 2 {
            return false;
        }
    }

    // Trace the cycle from chain[0] and verify it visits all n cities.
    let start = chain[0];
    let mut prev_c = adj[start][0];
    let mut current = adj[start][1];
    let mut count = 1;
    while current != start {
        count += 1;
        if count > n {
            return false;
        }
        let next_c = if adj[current][0] != prev_c {
            adj[current][0]
        } else {
            adj[current][1]
        };
        prev_c = current;
        current = next_c;
    }
    count == n
}

// ── Sequential LK chain search ────────────────────────────────────────────────

const EPS: f32 = 1e-6;

// Recursive depth-k sequential LK search (Regime A: t_break = next[t_next]).
//
// `depth` starts at 0 in find_lk_move. Each recursion increments it by 1.
// A depth-k LK move (removing k+1 edges) is found when `close_gain > EPS` at depth k.
// max_depth=1 → depth-1 LK (2-opt equivalent); max_depth=5 → up to depth-5 LK.
//
// chain holds [t1, t2, t3, t4, ...] on entry; the function extends it via
// push-recurse-pop backtracking, so the chain is fully restored on false return.
#[allow(clippy::too_many_arguments)]
fn find_lk_chain(
    t1: usize,
    t_open: usize,
    gain: f32,
    depth: usize,
    max_depth: usize,
    chain: &mut Vec<usize>,
    used: &mut Vec<bool>,
    next: &[usize],
    prev: &[usize],
    dm: &dyn DistanceSource,
    candidates: &CandidateList,
) -> bool {
    // After at least one add-remove pair, try closing with edge (t_open, t1).
    if depth >= 1 {
        let close_gain = gain - d(dm, t_open, t1);
        if close_gain > EPS {
            return true; // chain is complete; caller calls apply_lk_chain
        }
    }

    if depth >= max_depth {
        return false;
    }

    for &t_next in candidates.neighbours_by_pos(Position::new(t_open)) {
        let t_next = t_next.into_inner();
        // LK positive-gain bound: candidates sorted by distance, so break (not continue).
        let g1 = gain - d(dm, t_open, t_next);
        if g1 <= EPS {
            break;
        }
        if used[t_next] {
            continue;
        }
        // Adding an existing tour edge would be a no-op or invalid.
        if is_tour_edge(t_open, t_next, next, prev) {
            continue;
        }

        // Regime A: the next broken edge endpoint is next[t_next] (forced orientation).
        let t_break = next[t_next];
        if used[t_break] {
            continue;
        }

        let g2 = g1 + d(dm, t_next, t_break);

        chain.push(t_next);
        used[t_next] = true;
        chain.push(t_break);
        used[t_break] = true;

        if find_lk_chain(
            t1,
            t_break,
            g2,
            depth + 1,
            max_depth,
            chain,
            used,
            next,
            prev,
            dm,
            candidates,
        ) {
            return true;
        }

        chain.pop();
        used[t_break] = false;
        chain.pop();
        used[t_next] = false;
    }

    false
}

// Scan all cities as starting points; return the first profitable chain found.
// Tries both orientations of the first broken edge (next[t1] and prev[t1]).
// Validates each candidate chain for single-cycle correctness before returning.
fn find_lk_move(
    next: &[usize],
    prev: &[usize],
    dm: &dyn DistanceSource,
    candidates: &CandidateList,
    max_depth: usize,
    positions: &[usize],
) -> Option<Vec<usize>> {
    let n = next.len();
    let mut used = vec![false; n];
    let mut chain = Vec::new();

    for &t1 in positions {
        // Try both orientations of the first broken edge.
        for &t2 in &[next[t1], prev[t1]] {
            let g0 = d(dm, t1, t2);

            chain.clear();
            chain.push(t1);
            chain.push(t2);
            used[t1] = true;
            used[t2] = true;

            let found = find_lk_chain(
                t1, t2, g0, 0, max_depth, &mut chain, &mut used, next, prev, dm, candidates,
            );

            if found {
                if chain_is_valid_tour(&chain, next, positions) {
                    return Some(chain);
                }
                // Invalid (subtour): clear all marked cities before continuing.
                for &c in chain.iter() {
                    used[c] = false;
                }
            } else {
                // find_lk_chain backtracks all pushed cities; only t1/t2 remain marked.
                used[t1] = false;
                used[t2] = false;
            }
        }
    }

    None
}

// Apply chain [t1,t2,t3,t4,...,t_{2k}] (even length 2k) by rebuilding the
// adjacency set and tracing a new flat tour.
//
// Broken edges (removed): (chain[2i], chain[2i+1]) for i = 0..k
// Added edges:             (chain[2i+1], chain[2i+2]) for i = 0..k-2,
//                          plus close edge (chain[2k-1], chain[0])
fn apply_lk_chain(chain: &[usize], tour: &mut [usize], pos: &mut [usize]) {
    let n = tour.len();
    let k = chain.len() / 2;

    // Build undirected adjacency from current tour (each city has exactly 2 neighbours).
    let mut adj: Vec<Vec<usize>> = vec![Vec::with_capacity(2); n];
    for i in 0..n {
        let a = tour[i];
        let b = tour[(i + 1) % n];
        adj[a].push(b);
        adj[b].push(a);
    }

    // Remove broken edges.
    for i in 0..k {
        let a = chain[2 * i];
        let b = chain[2 * i + 1];
        adj[a].retain(|&x| x != b);
        adj[b].retain(|&x| x != a);
    }

    // Add interior edges (all added edges except the closing one).
    for i in 0..k.saturating_sub(1) {
        let a = chain[2 * i + 1];
        let b = chain[2 * i + 2];
        adj[a].push(b);
        adj[b].push(a);
    }

    // Close: add edge (chain[2k-1], chain[0]).
    let close_a = chain[chain.len() - 1];
    let close_b = chain[0];
    adj[close_a].push(close_b);
    adj[close_b].push(close_a);

    // Trace the new tour from tour[0], always following the neighbour that is not prev.
    let start = tour[0];
    let mut prev_city = usize::MAX; // sentinel: no previous at start
    let mut current = start;
    for (rank, slot) in tour.iter_mut().enumerate() {
        *slot = current;
        pos[current] = rank;
        let next_city = adj[current]
            .iter()
            .copied()
            .find(|&x| x != prev_city)
            .unwrap_or(current);
        prev_city = current;
        current = next_city;
    }

    debug_assert_eq!(current, start, "apply_lk_chain: tour trace did not close");
}

// ── Local-search pass ─────────────────────────────────────────────────────────

fn lk_pass(
    tour: &mut [usize],
    pos: &mut [usize],
    candidates: &CandidateList,
    dm: &dyn DistanceSource,
    max_depth: usize,
) -> bool {
    let n = tour.len();
    if n < 4 {
        return false;
    }
    let positions: Vec<usize> = tour.to_vec();
    let mut improved = false;

    loop {
        let (next, prev) = flat_to_next_prev(tour);
        match find_lk_move(&next, &prev, dm, candidates, max_depth, &positions) {
            None => break,
            Some(chain) => {
                apply_lk_chain(&chain, tour, pos);
                improved = true;
            }
        }
    }

    improved
}

// ── Perturbation ──────────────────────────────────────────────────────────────

pub(crate) fn double_bridge(tour: &[usize], rng: &mut impl RngExt) -> Vec<usize> {
    let n = tour.len();
    if n < 8 {
        return tour.to_vec();
    }
    let p1 = 1 + rng.random_range(0..n / 4);
    let p2 = p1 + 1 + rng.random_range(0..n / 4);
    let p3 = p2 + 1 + rng.random_range(0..n / 4);
    let mut result = Vec::with_capacity(n);
    result.extend_from_slice(&tour[0..p1]);
    result.extend_from_slice(&tour[p2..p3]);
    result.extend_from_slice(&tour[p1..p2]);
    result.extend_from_slice(&tour[p3..n]);
    result
}

// ── Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tsp::{distance_matrix, kdtree::KDPoint};

    fn build_points(n: usize) -> Vec<KDPoint> {
        (0..n)
            .map(|i| KDPoint {
                id: i,
                coords: [i as f32, 0.0],
            })
            .collect()
    }

    // ── build_candidates ─────────────────────────────────────────────────────

    #[test]
    fn build_candidates_returns_k_nearest_for_each_city() {
        let pts = build_points(6);
        let cands = build_candidates(&pts, 3).expect("unique city ids");
        assert_eq!(cands.num_cities(), 6);
        for i in 0..cands.num_cities() {
            let row = cands.neighbours_by_pos(Position::new(i));
            assert_eq!(row.len(), 3, "city {i} must have 3 candidates");
            assert!(
                !row.contains(&Position::new(i)),
                "city {i} must not be its own candidate"
            );
        }
    }

    #[test]
    fn build_candidates_neighbors_are_sorted_by_distance() {
        let pts = build_points(6);
        let dm = distance_matrix::from_cities(&pts);
        let cands = build_candidates(&pts, 4).expect("unique city ids");
        for i in 0..cands.num_cities() {
            let row = cands.neighbours_by_pos(Position::new(i));
            let dists: Vec<f32> = row
                .iter()
                .map(|&j| dm.distance_by_pos(Position::new(i), j).unwrap_or(f32::MAX))
                .collect();
            let mut sorted = dists.clone();
            sorted.sort_by(|a, b| a.partial_cmp(b).unwrap());
            assert_eq!(dists, sorted, "city {i} candidates must be distance-sorted");
        }
    }

    #[test]
    fn build_candidates_k_clamps_to_n_minus_1() {
        let pts = build_points(4);
        let cands = build_candidates(&pts, 10).expect("unique city ids");
        for i in 0..cands.num_cities() {
            assert!(cands.neighbours_by_pos(Position::new(i)).len() <= 3);
        }
    }

    // ── make_pos / tour_distance ──────────────────────────────────────────────

    #[test]
    fn make_pos_round_trips_with_tour() {
        let tour = vec![3usize, 1, 4, 0, 2];
        let pos = make_pos(&tour, 5);
        for (rank, &city) in tour.iter().enumerate() {
            assert_eq!(pos[city], rank, "pos[{city}] should be {rank}");
        }
    }

    #[test]
    fn tour_distance_sums_consecutive_edges() {
        let pts: Vec<KDPoint> = (0..4)
            .map(|i| KDPoint {
                id: i,
                coords: [i as f32, 0.0],
            })
            .collect();
        let dm = distance_matrix::from_cities(&pts);
        let tour = vec![0usize, 1, 2, 3];
        let dist = tour_distance(&tour, &dm);
        assert!((dist - 6.0).abs() < 1e-4, "expected 6.0, got {dist}");
    }

    // ── apply_2opt_at ─────────────────────────────────────────────────────────

    #[test]
    fn apply_2opt_at_reverses_segment() {
        let mut tour = vec![0usize, 1, 2, 3, 4];
        let mut pos = make_pos(&tour, 5);
        apply_2opt_at(&mut tour, &mut pos, 1, 3);
        assert_eq!(tour, vec![0, 3, 2, 1, 4]);
        for (rank, &city) in tour.iter().enumerate() {
            assert_eq!(pos[city], rank);
        }
    }

    // ── flat_to_next_prev / next_prev_to_flat ─────────────────────────────────

    #[test]
    fn flat_to_next_prev_round_trips() {
        let tour = vec![0usize, 1, 2, 3, 4];
        let (next, prev) = flat_to_next_prev(&tour);
        // next[0]=1, next[4]=0
        assert_eq!(next[0], 1);
        assert_eq!(next[4], 0);
        assert_eq!(prev[0], 4);
        assert_eq!(prev[1], 0);
        // Reconstruct and compare
        let rebuilt = next_prev_to_flat(tour[0], &next, tour.len());
        assert_eq!(rebuilt, tour);
    }

    #[test]
    fn flat_to_next_prev_handles_non_identity_order() {
        // The tour is a permutation of positions 0..5, not in identity order.
        let tour = vec![3usize, 1, 4, 0, 2];
        let (next, prev) = flat_to_next_prev(&tour);
        for i in 0..tour.len() {
            let a = tour[i];
            let b = tour[(i + 1) % tour.len()];
            assert_eq!(next[a], b, "next[{a}] should be {b}");
            assert_eq!(prev[b], a, "prev[{b}] should be {a}");
        }
    }

    #[test]
    fn next_prev_to_flat_has_all_cities() {
        let tour = vec![2usize, 0, 4, 1, 3];
        let (next, _) = flat_to_next_prev(&tour);
        let rebuilt = next_prev_to_flat(tour[0], &next, tour.len());
        assert_eq!(rebuilt.len(), tour.len());
        let mut sorted = rebuilt.clone();
        sorted.sort();
        let mut expected: Vec<usize> = tour.clone();
        expected.sort();
        assert_eq!(sorted, expected);
    }

    #[test]
    fn is_single_cycle_valid_and_invalid() {
        let tour = vec![0usize, 1, 2, 3];
        let (next, _) = flat_to_next_prev(&tour);
        assert!(
            is_single_cycle(0, &next, 4),
            "valid tour must be a single cycle"
        );

        // Break the cycle manually: next[2] = 2 (self-loop), making it invalid
        let mut bad_next = next.clone();
        bad_next[2] = 2;
        assert!(!is_single_cycle(0, &bad_next, 4));
    }

    // ── find_lk_move (replaces find_2opt_lk tests) ───────────────────────────

    #[test]
    fn find_lk_move_improves_crossed_tour() {
        let pts: Vec<KDPoint> = vec![
            KDPoint {
                id: 0,
                coords: [0.0, 0.0],
            },
            KDPoint {
                id: 1,
                coords: [1.0, 0.0],
            },
            KDPoint {
                id: 2,
                coords: [1.0, 1.0],
            },
            KDPoint {
                id: 3,
                coords: [0.0, 1.0],
            },
        ];
        // Plain Euclidean: on a unit square the sides and both diagonals all round to 1 under
        // TSPLIB's EUC_2D, so the crossed tour would cost the same as the perimeter and the
        // property under test — that LK removes the crossing — would be untestable.
        let dm = distance_matrix::from_cities_unrounded(&pts);
        let candidates = build_candidates(&pts, 3).expect("unique city ids");
        let tour = vec![0usize, 1, 3, 2]; // crossed
        let (next, prev) = flat_to_next_prev(&tour);
        let positions: Vec<usize> = tour.clone();
        let chain = find_lk_move(&next, &prev, &dm, &candidates, 1, &positions);
        assert!(
            chain.is_some(),
            "must find an improvement in a crossed tour"
        );
    }

    #[test]
    fn find_lk_move_returns_none_for_optimal_tour() {
        let pts: Vec<KDPoint> = (0..4)
            .map(|i| KDPoint {
                id: i,
                coords: [i as f32, 0.0],
            })
            .collect();
        let dm = distance_matrix::from_cities(&pts);
        let candidates = build_candidates(&pts, 3).expect("unique city ids");
        let tour = vec![0usize, 1, 2, 3];
        let (next, prev) = flat_to_next_prev(&tour);
        let positions: Vec<usize> = tour.clone();
        let chain = find_lk_move(&next, &prev, &dm, &candidates, 5, &positions);
        assert!(chain.is_none(), "optimal linear tour must not improve");
    }

    // ── apply_lk_chain ────────────────────────────────────────────────────────

    #[test]
    fn apply_lk_chain_consistency_after_depth1_move() {
        // Same crossed-square setup as above
        let pts: Vec<KDPoint> = vec![
            KDPoint {
                id: 0,
                coords: [0.0, 0.0],
            },
            KDPoint {
                id: 1,
                coords: [1.0, 0.0],
            },
            KDPoint {
                id: 2,
                coords: [1.0, 1.0],
            },
            KDPoint {
                id: 3,
                coords: [0.0, 1.0],
            },
        ];
        // Plain Euclidean: on a unit square the sides and both diagonals all round to 1 under
        // TSPLIB's EUC_2D, so the crossed tour would cost the same as the perimeter and the
        // property under test — that LK removes the crossing — would be untestable.
        let dm = distance_matrix::from_cities_unrounded(&pts);
        let candidates = build_candidates(&pts, 3).expect("unique city ids");
        let mut tour = vec![0usize, 1, 3, 2];
        let mut pos = make_pos(&tour, 4);
        let before = tour_distance(&tour, &dm);
        let (next, prev) = flat_to_next_prev(&tour);
        let positions: Vec<usize> = tour.clone();
        let chain = find_lk_move(&next, &prev, &dm, &candidates, 1, &positions)
            .expect("must find improvement");
        apply_lk_chain(&chain, &mut tour, &mut pos);
        let after = tour_distance(&tour, &dm);
        assert!(
            after < before,
            "tour must improve: before={before} after={after}"
        );
        // pos consistency
        for (rank, &city) in tour.iter().enumerate() {
            assert_eq!(pos[city], rank, "pos[{city}] must equal {rank}");
        }
        // single-cycle check
        let (new_next, _) = flat_to_next_prev(&tour);
        assert!(is_single_cycle(tour[0], &new_next, 4));
    }

    // ── hexagon fixture ──────────────────────────────────────────────────────
    //
    // 6 cities on a unit circle at 0°,60°,120°,180°,240°,300°.
    //
    // The tour [0,2,4,1,3,5] used below is *not* 2-opt-optimal: a hexagon has exactly two such
    // tours, the two perimeter traversals, costing 6.00 against its 9.93. An earlier comment
    // claimed otherwise, and a "return early if a move is found" escape hid it — so the depth-1
    // test uses the perimeter tour instead, and the test below asserts a valid improving chain
    // rather than anything depth-2-specific.

    fn hexagon_pts() -> Vec<KDPoint> {
        use std::f32::consts::PI;
        (0..6)
            .map(|i| {
                let angle = i as f32 * PI / 3.0;
                KDPoint {
                    id: i,
                    coords: [angle.cos(), angle.sin()],
                }
            })
            .collect()
    }

    /// LK at depth 1 must not "improve" a tour that is already 2-opt-optimal.
    ///
    /// The gadget this replaces used `[0, 2, 4, 1, 3, 5]` and claimed it was 2-opt-local. It is
    /// not: a hexagon has exactly two 2-opt-optimal tours, the two perimeter traversals, and that
    /// tour costs 9.93 against their 6.00. Depth-1 rightly improves it, and the test only passed
    /// because it returned early whenever a move was found.
    #[test]
    fn find_lk_move_depth1_finds_nothing_on_a_two_opt_optimal_tour() {
        let pts = hexagon_pts();
        let dm = distance_matrix::from_cities_unrounded(&pts);
        let candidates = build_candidates(&pts, 5).expect("unique city ids");
        let tour = vec![0usize, 1, 2, 3, 4, 5];
        let (next, prev) = flat_to_next_prev(&tour);
        let positions: Vec<usize> = tour.clone();

        let chain = find_lk_move(&next, &prev, &dm, &candidates, 1, &positions);

        assert!(
            chain.is_none(),
            "depth-1 must not improve a 2-opt-optimal tour"
        );
    }

    #[test]
    fn find_lk_move_finds_an_improving_chain_that_stays_a_single_cycle() {
        let pts = hexagon_pts();
        let dm = distance_matrix::from_cities_unrounded(&pts);
        let candidates = build_candidates(&pts, 5).expect("unique city ids");
        let tour = vec![0usize, 2, 4, 1, 3, 5];
        let before = tour_distance(&tour, &dm);
        let mut tour_mut = tour.clone();
        let mut pos = make_pos(&tour_mut, 6);
        let (next, prev) = flat_to_next_prev(&tour_mut);
        let positions: Vec<usize> = tour_mut.clone();
        // Try depth-2; if it finds a move, verify improvement
        let chain = find_lk_move(&next, &prev, &dm, &candidates, 2, &positions)
            .expect("this tour is not 2-opt-optimal, so an improving move must exist");
        apply_lk_chain(&chain, &mut tour_mut, &mut pos);
        let after = tour_distance(&tour_mut, &dm);
        assert!(
            after < before,
            "depth-2 move must improve tour: before={before} after={after}"
        );
        let (new_next, _) = flat_to_next_prev(&tour_mut);
        assert!(
            is_single_cycle(tour_mut[0], &new_next, 6),
            "result must be a single cycle"
        );
    }

    // ── lk_pass ───────────────────────────────────────────────────────────────

    #[test]
    fn lk_pass_improves_crossed_tour() {
        let pts: Vec<KDPoint> = vec![
            KDPoint {
                id: 0,
                coords: [0.0, 0.0],
            },
            KDPoint {
                id: 1,
                coords: [1.0, 0.0],
            },
            KDPoint {
                id: 2,
                coords: [1.0, 1.0],
            },
            KDPoint {
                id: 3,
                coords: [0.0, 1.0],
            },
        ];
        // Plain Euclidean: on a unit square the sides and both diagonals all round to 1 under
        // TSPLIB's EUC_2D, so the crossed tour would cost the same as the perimeter and the
        // property under test — that LK removes the crossing — would be untestable.
        let dm = distance_matrix::from_cities_unrounded(&pts);
        let cands = build_candidates(&pts, 3).expect("unique city ids");
        let mut tour = vec![0usize, 1, 3, 2];
        let mut pos = make_pos(&tour, 4);
        let before = tour_distance(&tour, &dm);
        let improved = lk_pass(&mut tour, &mut pos, &cands, &dm, 1);
        let after = tour_distance(&tour, &dm);
        assert!(improved, "lk_pass must return true when it improved");
        assert!(
            after < before,
            "tour must be shorter: before={before} after={after}"
        );
    }

    #[test]
    fn lk_pass_returns_false_for_optimal_tour() {
        let pts: Vec<KDPoint> = (0..4)
            .map(|i| KDPoint {
                id: i,
                coords: [i as f32, 0.0],
            })
            .collect();
        let dm = distance_matrix::from_cities(&pts);
        let cands = build_candidates(&pts, 3).expect("unique city ids");
        let mut tour = vec![0usize, 1, 2, 3];
        let mut pos = make_pos(&tour, 4);
        let improved = lk_pass(&mut tour, &mut pos, &cands, &dm, 5);
        assert!(
            !improved,
            "lk_pass must return false when tour is already optimal"
        );
    }

    #[test]
    fn lk_pass_returns_none_for_tiny_tour() {
        let pts: Vec<KDPoint> = (0..3)
            .map(|i| KDPoint {
                id: i,
                coords: [i as f32, 0.0],
            })
            .collect();
        let dm = distance_matrix::from_cities(&pts);
        let cands = build_candidates(&pts, 2).expect("unique city ids");
        let mut tour = vec![0usize, 1, 2];
        let mut pos = make_pos(&tour, 3);
        let improved = lk_pass(&mut tour, &mut pos, &cands, &dm, 5);
        assert!(!improved, "tiny tour (n=3) must not improve");
    }

    // ── double_bridge ─────────────────────────────────────────────────────────

    #[test]
    fn double_bridge_produces_valid_permutation() {
        use rand::SeedableRng;
        let mut rng = rand::rngs::StdRng::seed_from_u64(42);
        let tour: Vec<usize> = (0..10).collect();
        let result = double_bridge(&tour, &mut rng);
        assert_eq!(result.len(), 10, "length must be preserved");
        let mut sorted = result.clone();
        sorted.sort();
        assert_eq!(sorted, tour, "same cities, different order");
    }

    #[test]
    fn double_bridge_differs_from_original() {
        use rand::SeedableRng;
        let mut rng = rand::rngs::StdRng::seed_from_u64(42);
        let tour: Vec<usize> = (0..10).collect();
        let result = double_bridge(&tour, &mut rng);
        assert_ne!(result, tour, "result must differ from original");
    }

    #[test]
    fn double_bridge_returns_original_for_small_tour() {
        use rand::SeedableRng;
        let mut rng = rand::rngs::StdRng::seed_from_u64(0);
        let tour: Vec<usize> = (0..7).collect();
        let result = double_bridge(&tour, &mut rng);
        assert_eq!(
            result, tour,
            "tours with < 8 cities must be returned unchanged"
        );
    }

    // ── solve on berlin52 ─────────────────────────────────────────────────────

    #[test]
    fn solve_reduces_distance_on_berlin52() {
        use std::path::Path;
        let data = crate::tsp::tsplib::read_from_file(Path::new("tests/fixtures/berlin52.tsp"))
            .expect("berlin52.tsp must be readable");
        let cities = data.cities().to_vec();
        let dm = distance_matrix::from_cities(&cities);
        let problem = crate::tsp::TspProblem::new(cities, dm);
        let mut opts = LKOptions::default();
        opts.heuristic.epochs = 5;
        let sol = solve(&problem, &opts, None, None);
        assert!(sol.total < 9000.0, "LK should beat NN: got {}", sol.total);
        assert_eq!(sol.route().len(), 52);
    }

    #[test]
    fn huge_sparse_ids_do_not_allocate_by_max_id() {
        // Pre-fix, make_pos/flat_to_next_prev size their arrays by max_id + 1, so these
        // IDs would force an ~8 TB allocation and abort the process.
        let base = 1_000_000_000_000usize;
        let pts = vec![
            KDPoint::new_with_id(base, &[0.0, 0.0]),
            KDPoint::new_with_id(base + 1, &[1.0, 0.0]),
            KDPoint::new_with_id(base + 2, &[1.0, 1.0]),
            KDPoint::new_with_id(base + 3, &[0.0, 1.0]),
        ];
        let dm = distance_matrix::from_cities(&pts);
        let problem = crate::tsp::TspProblem::new(pts, dm);
        let mut opts = LKOptions::default();
        opts.heuristic.epochs = 1;

        let sol = solve(&problem, &opts, None, None);

        assert_eq!(sol.route().len(), 4);
        let mut ids = sol.route().to_vec();
        ids.sort();
        assert_eq!(ids, vec![base, base + 1, base + 2, base + 3]);
    }

    #[test]
    fn duplicate_ids_in_init_tour_are_returned_unoptimized() {
        let pts = hexagon_pts();
        let dm = distance_matrix::from_cities_unrounded(&pts);
        let problem = crate::tsp::TspProblem::new(pts, dm);
        let mut opts = LKOptions::default();
        opts.heuristic.epochs = 1;
        let init = vec![0usize, 2, 4, 1, 3, 3]; // duplicate 3, missing 5

        let sol = solve(&problem, &opts, None, Some(&init));

        assert_eq!(sol.route(), init.as_slice());
    }

    // ── build_candidates timing (see docs/algorithms/lin-kernighan.md "Notes") ──

    fn random_points(n: usize, seed: u64) -> Vec<KDPoint> {
        use rand::SeedableRng;
        let mut rng = rand::rngs::StdRng::seed_from_u64(seed);
        (0..n)
            .map(|i| KDPoint {
                id: i,
                coords: [
                    rng.random_range(0.0..1000.0f32),
                    rng.random_range(0.0..1000.0f32),
                ],
            })
            .collect()
    }

    // Reproduces the timing referenced by docs/algorithms/lin-kernighan.md's
    // KD-tree candidate-list note. Run with:
    //   cargo test --release -- --ignored bench_build_candidates
    // Prints wall time for the current (KD-tree) build_candidates at the sizes
    // discussed in the doc; the pre-swap brute-force implementation no longer
    // exists to compare against directly.
    #[test]
    #[ignore]
    fn bench_build_candidates() {
        use std::time::Instant;
        for &n in &[52usize, 280, 1002, 5000] {
            let pts = random_points(n, n as u64);
            let start = Instant::now();
            let candidates = build_candidates(&pts, 5).expect("unique city ids");
            let elapsed = start.elapsed();
            assert_eq!(candidates.num_cities(), n);
            println!("build_candidates n={n} k=5: {elapsed:?}");
        }
    }
}
