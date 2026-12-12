//! Shared assignment-problem solver.
//!
//! Shortest-augmenting-path Hungarian (`O(n³)`), kept crate-private until a second consumer
//! exists. `softassign` rounds its relaxation with it; a future bound-style candidate can
//! reuse it without making the implementation public API.

/// Solves the square assignment problem: each row is assigned one distinct column.
///
/// `cost` is row-major and `cost.len() == n * n`. Returns `assignment[row] = column`.
///
/// Ties are resolved by the fixed scan order (lowest column first), so the result is stable
/// for the same matrix.
pub(crate) fn min_cost_assignment(cost: &[f64], n: usize) -> Vec<usize> {
    assert_eq!(cost.len(), n * n, "cost matrix must be n*n");
    if n == 0 {
        return Vec::new();
    }

    // 1-indexed potentials and matching, following the shortest-augmenting-path formulation.
    let mut u = vec![0.0f64; n + 1];
    let mut v = vec![0.0f64; n + 1];
    let mut p = vec![0usize; n + 1];
    let mut way = vec![0usize; n + 1];

    for i in 1..=n {
        p[0] = i;
        let mut j0 = 0usize;
        let mut minv = vec![f64::INFINITY; n + 1];
        let mut used = vec![false; n + 1];

        loop {
            used[j0] = true;
            let i0 = p[j0];
            let mut delta = f64::INFINITY;
            let mut j1 = 0usize;

            for j in 1..=n {
                if used[j] {
                    continue;
                }
                let cur = cost[(i0 - 1) * n + (j - 1)] - u[i0] - v[j];
                if cur < minv[j] {
                    minv[j] = cur;
                    way[j] = j0;
                }
                if minv[j] < delta {
                    delta = minv[j];
                    j1 = j;
                }
            }

            // A finite cost matrix always has a reachable augmenting path. A NaN or infinite
            // cost would leave `j0 = 0` and loop forever, so fail loudly rather than emit a
            // partial matching or hang.
            assert!(delta.is_finite(), "cost matrix must be finite");
            for j in 0..=n {
                if used[j] {
                    u[p[j]] += delta;
                    v[j] -= delta;
                } else {
                    minv[j] -= delta;
                }
            }

            j0 = j1;
            if p[j0] == 0 {
                break;
            }
        }

        loop {
            let j1 = way[j0];
            p[j0] = p[j1];
            j0 = j1;
            if j0 == 0 {
                break;
            }
        }
    }

    let mut assignment = vec![0usize; n];
    for j in 1..=n {
        if p[j] != 0 {
            assignment[p[j] - 1] = j - 1;
        }
    }
    assignment
}

#[cfg(test)]
mod tests {
    use super::min_cost_assignment;

    fn cost_of(cost: &[f64], n: usize, assignment: &[usize]) -> f64 {
        assignment
            .iter()
            .enumerate()
            .map(|(row, &col)| cost[row * n + col])
            .sum()
    }

    fn is_permutation(assignment: &[usize], n: usize) -> bool {
        let mut seen = vec![false; n];
        assignment.len() == n
            && assignment.iter().all(|&col| {
                if col >= n || seen[col] {
                    false
                } else {
                    seen[col] = true;
                    true
                }
            })
    }

    fn brute_force(cost: &[f64], n: usize) -> f64 {
        fn visit(k: usize, order: &mut [usize], cost: &[f64], n: usize, best: &mut f64) {
            if k == n {
                let total: f64 = order
                    .iter()
                    .enumerate()
                    .map(|(row, &col)| cost[row * n + col])
                    .sum();
                if total < *best {
                    *best = total;
                }
                return;
            }
            for i in k..n {
                order.swap(k, i);
                visit(k + 1, order, cost, n, best);
                order.swap(k, i);
            }
        }

        let mut order: Vec<usize> = (0..n).collect();
        let mut best = f64::INFINITY;
        visit(0, &mut order, cost, n, &mut best);
        best
    }

    fn splitmix64(state: &mut u64) -> u64 {
        *state = state.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = *state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    #[test]
    fn empty_matrix_returns_empty_assignment() {
        assert!(min_cost_assignment(&[], 0).is_empty());
    }

    #[test]
    fn matches_brute_force_on_random_matrices() {
        let mut state = 0x1234_5678_9ABC_DEF0u64;
        for _ in 0..32 {
            let n = (splitmix64(&mut state) % 7 + 1) as usize;
            let mut cost = vec![0.0f64; n * n];
            for cell in cost.iter_mut() {
                *cell = (splitmix64(&mut state) % 100) as f64;
            }

            let got = min_cost_assignment(&cost, n);
            assert!(is_permutation(&got, n), "result must be a permutation");
            let got_cost = cost_of(&cost, n, &got);
            let optimum = brute_force(&cost, n);
            assert_eq!(got_cost, optimum, "n={n} cost={cost:?} assignment={got:?}");
        }
    }

    #[test]
    fn greedy_would_miss_the_optimum() {
        // Row 0's cheap column 0 forces row 1 onto the expensive column; the optimum swaps.
        let cost = vec![1.0, 2.0, 2.0, 100.0];
        let got = min_cost_assignment(&cost, 2);
        assert_eq!(cost_of(&cost, 2, &got), 4.0);
        assert_eq!(got, vec![1, 0]);
    }

    #[test]
    fn zero_cost_matrix_returns_the_identity_cover() {
        // Softassign relies on this: without a self-loop exclusion, the identity permutation
        // is the cheapest cover and the patcher has nothing to merge.
        let cost = vec![0.0; 9];
        assert_eq!(min_cost_assignment(&cost, 3), vec![0, 1, 2]);
    }

    #[test]
    fn ties_resolve_deterministically() {
        let cost = vec![1.0; 9];
        let first = min_cost_assignment(&cost, 3);
        let second = min_cost_assignment(&cost, 3);
        assert_eq!(first, second);
        assert!(is_permutation(&first, 3));
    }
}
