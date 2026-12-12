# Assignment-problem branch and bound

Issue: [#874](https://github.com/timgluz/teeline/issues/874). Status: declined.
Candidate row: `assignment-bnb` in [`docs/algorithm-candidates.md`](../algorithm-candidates.md).

## What was proposed

Issue #874 proposed `assignment-bnb`: relax the TSP to the assignment problem, a minimum-cost
collection of disjoint directed cycles covering every city, solve it with Jonker–Volgenant in
`O(n^3)`, and, when the cover is not one cycle, pick the shortest subtour and branch into one
child per forbidden arc of that subtour. A single-cycle cover is a Hamiltonian tour, and
because the assignment is a relaxation, it is a provable optimum. The issue claimed `n = 30` to
`50` solves in milliseconds on metric and random instances, that the assignment solver would be
shared with an `assignment-vlsn` local-search candidate, and that the cycle cover gives a
strong explainer.

The session found three problems with the pitch before measuring:

1. **`assignment-vlsn` does not exist.** The assignment neighborhood (#870) was declined 3/3,
   and `ap-kick-ils` is a `hold` candidate owned by `lk`. `src/tsp/assignment.rs` already ships
   the `O(n^3)` shortest-augmenting-path Hungarian for `softassign`, so there is no missing
   shared primitive to unlock.
2. **Teeline is a symmetric TSP solver.** The constitution says so, and the TSPLIB parser
   rejects ATSP. Assignment branch and bound is an ATSP method, and its published larger-instance
   results are on random asymmetric matrices.
3. **Exact solvers are capped at 24 cities.** `EXACT_MAX_CITIES = 24` rejects larger inputs at
   the dispatcher. The claimed `n = 30` to `50` niche is outside the product, and raising the
   cap is a policy change, not a solver-research result.

The first prototype branch is Eastman-style: one child per forbidden arc, a fresh assignment
solve per child, no prefix inclusion, no incremental re-solve, no root symmetry break. It is
not a tuned Carpaneto–Toth implementation. That distinction matters for how far the measured
failure generalises.

## Acceptance bar

Written before the prototype and calibrated to the `exact` family (lesson 21). Every exact
solver returns the optimum, so the comparison is wall time, memory, determinism, and
engineering value, not tour quality.

- **Baselines:** `bhk` and shipped `branch_bound`, both in-process on the same machine.
- **Instances:** the Tier A `upto24` fixtures `burma14`, `gr17`, and `ulysses16`; the
  cap-boundary instances `gr24`, `ulysses22`, and generated 22-city and 24-city EUC_2D
  instances; a random asymmetric 20-city matrix as a structural control, explicitly not a
  Teeline user path.
- **Quality:** exact optimum (0.00% gap, equal to `bhk`) on every finished instance.
- **Runtime and memory:** inside the 60 s exact budget on every `upto24` instance; `O(n^2)` or
  `O(n)` search memory; strictly faster than shipped `branch_bound` on at least 2 of 3
  `upto24` instances, or on at least 2 of 3 cap-boundary instances.
- **Determinism:** zero RNG and three bit-identical runs per finished instance.
- **Falsifier:** a timeout on any `upto24` instance, or losing to `branch_bound` across both
  sets while the asymmetric control succeeds quickly.

The 24-city cap is a hard constitutional limit. The issue's larger-instance claim cannot earn
acceptance without a separate policy change, so the bar is measured entirely at or below the
cap.

## Research tree

Root `R0`: does an assignment-problem branch and bound earn a third exact solver slot at or
below 24 cities on Teeline's symmetric metric instances?

| id | parent | hypothesis | cheapest falsifier | status | evidence |
| --- | --- | --- | --- | --- | --- |
| `B1` | `R0` | Best-first Eastman AP B&B beats `branch_bound` on `upto24` or the cap boundary. | Run it on the real instances and record root gap, nodes, and wall time. | `prototype-prune` | Exact, but times out on `gr17` and loses to `branch_bound` on four of the five other symmetric instances. The runtime condition is met 0 of 3 on `upto24` and 1 of 3 on the cap boundary. |
| `B2` | `B1` | Carpaneto–Toth prefix-fixing, incremental re-solve, and a root symmetry break rescue the search. | Build and measure the tuned implementation. | `analytical-prune` | **Not measured.** The prune is on cost and repo fit, not on evidence. The reviewer estimated a 10x to 50x constant-factor gain, which could pass the runtime OR condition on paper; it would not change the cap or the third-exact-solver cost. |
| `B3` | `R0` | Jonker–Volgenant or a 2-cycle penalty makes AP B&B fast enough. | Constant-factor and formulation check. | `analytical-prune` | Jonker–Volgenant changes the AP solver constant, not the bound. A 2-cycle penalty changes the relaxation into a 2-matching, which needs blossom rather than the Hungarian; that is a different candidate with its own tuning. |
| `B4` | `B1` | DFS plus the `nn` incumbent removes the best-first memory cost and wins. | Run the same node logic in DFS order. | `prototype-prune` | Memory-safe at 5.7 MB, but the same node logic makes it 1.3x to 2.9x slower than `B1` and it still loses everywhere it finishes. |

The issue's own branching description, one child per forbidden arc, is the Eastman scheme that
`B1` and `B4` implement. `B2` is the fully tuned Carpaneto–Toth variant named in the issue
title; it remains unmeasured.

## Method

- Rust probe at `/tmp/opencode/research/assignment-bnb/probe/`, a Cargo project that depends
  on the repo `teeline` crate by path, so GEO, EUC_2D, and EXPLICIT distances and rounding
  match the shipped code. Evidence bundle:
  <https://static.tspsolver.com/evidences/assignment-bnb/INDEX.md>.
- The probe copies `src/tsp/assignment.rs::min_cost_assignment` verbatim. Self-arcs and
  forbidden arcs are set to a finite `BIG = 1e12`, because the Hungarian asserts finite costs
  (lessons 20 and 22). An assignment that uses a `BIG` arc is treated as infeasible.
- `B1` is best-first with a binary heap keyed by the AP lower bound. Each node branches on the
  shortest subtour, one child per arc forbidden. `B4` is the same node logic in DFS order,
  seeded with the `nn` tour as incumbent, with no open set.
- Baselines are the in-process `bhk` and `branch_bound` solvers, the latter seeded with `nn`
  as the shipped CLI pipeline does.
- Three controls were added after the first review:
  - `mst`: Prim over all cities, which is `branch_bound`'s root bound, so the two bounds can
    be compared on the same instance.
  - `sym20`: the same random `atsp20` matrix symmetrized as
    `s_ij = round_half_up((c_ij + c_ji) / 2)`, which isolates symmetry from randomness and
    metric structure.
  - `deg`: the degenerate inputs, recorded with command and exit status.
- Every run records the command, wall clock, exit status, AP solves, expanded nodes, and peak
  RSS. Timeouts are recorded as `EXIT 124` (lesson 27).
- **Gap definition:** the tables below use the gap to the optimum. The raw log's
  `root_gap_pct` column is the gap to the `nn` incumbent, which is larger; the manifest records
  the optimum-relative numbers used here.

## Evidence

Baselines and AP B&B, in-process, same machine and commit `110fa75d`:

| instance | n | `bhk` | `branch_bound` | AP-B1 | AP-B4 |
| --- | --- | --- | --- | --- | --- |
| `burma14` | 14 | 0.003 s | 0.016 s | 0.82 s, 52,772 nodes, 86 MB | 1.08 s, 5.7 MB |
| `gr17` | 17 | 0.035 s | 0.651 s | timeout >60 s | timeout >60 s |
| `ulysses16` | 16 | 0.015 s | 5.637 s | 15.9 s, 725,454 nodes, 1.27 GB | 16.1 s, 5.7 MB |
| `gr24` | 24 | 6.90 s | 0.542 s | 0.17 s, 4,868 nodes | 0.32 s |
| `ulysses22` | 22 | 1.46 s | timeout >60 s | timeout >60 s | timeout >60 s |
| `euc22` | 22 | 1.66 s | 0.010 s | 0.92 s, 45,515 nodes | 1.11 s |
| `euc24` | 24 | 7.55 s | 0.060 s | timeout >60 s | timeout >60 s |
| `atsp20` control | 20 | 163 (Held–Karp) | not run | 0.001 s, 26 nodes | 0.006 s, 69 nodes |

Every finished AP run returns the optimum. `B1` wins on `gr24` (0.17 s against 0.542 s for
`branch_bound` and 6.90 s for `bhk`) and loses on every other symmetric instance; the runtime
condition is met 0 of 3 on `upto24` and 1 of 3 on the cap boundary. The `gr17` timeout is a
Tier A instance and trips the falsifier on its own.

Root lower bounds, before any branching (gap to optimum):

| instance | AP root | MST root | AP gap | MST gap | tighter bound |
| --- | --- | --- | --- | --- | --- |
| `burma14` | 2,747 | 2,345 | 17.3% | 29.4% | AP |
| `gr17` | 1,652 | 1,421 | 20.8% | 31.8% | AP |
| `ulysses16` | 5,598 | 4,540 | 18.4% | 33.8% | AP |
| `gr24` | 1,052 | 1,011 | 17.3% | 20.5% | AP |
| `ulysses22` | 5,289 | 4,660 | 24.6% | 33.6% | AP |
| `euc22` | 300 | 315 | 20.4% | 16.4% | MST |
| `euc24` | 306 | 338 | 27.3% | 19.7% | MST |

The AP bound is tighter than `branch_bound`'s MST bound on five of the seven symmetric
instances. The loss is therefore not simply a weaker bound. It is the per-node cost: a fresh
`O(n^3)` Hungarian per child against `branch_bound`'s `O(n^2)` MST shared across a node's
children, plus the Eastman prototype's missing prefix-fixing and incremental re-solve. This is
lesson 28 again: a tighter bound that is more expensive per node can still lose the wall clock.
The reviewer estimated that a tuned Carpaneto–Toth version could cut the constant by 10x to
50x, which would move `ulysses16` near `branch_bound` but still leaves `gr17` needing more than
92x to tie. That estimate is an inference, not a measurement.

### The 2-cycle explanation, corrected

The first pass attributed the blow-up to symmetry: the root cover of every symmetric instance
is mostly 2-cycles, the same cheap edge traversed both ways. The `sym20` control tests that
explanation directly:

| instance | n | `nn` | optimum | AP root | gap to optimum | root cover | AP-B1 nodes | wall |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `atsp20` (random asymmetric) | 20 | 270 | 163 | 154 | 5.5% | `[3,5,12]` | 26 | 0.001 s |
| `sym20` (same numbers symmetrized) | 20 | 489 | 417 | 386 | 7.4% | ten 2-cycles | 144 | 0.003 s |

Symmetry alone does not produce the 17% to 27% gap: the symmetrized random matrix also has
ten 2-cycles, but its root gap is 7.4% and the search closes it in 144 nodes. What the failing
instances share is a symmetric **metric** cost matrix, where short edges form cheap 2-cycles
and the 2-factor sits far below the tour. The random asymmetric control is the textbook best
case for the AP bound, and the symmetrized copy shows that the metric structure, not symmetry
by itself, is the relevant property.

The literature supports the narrow claim: the assignment relaxation is a standard ATSP bound,
while symmetric exact work generally uses 1-tree or 2-matching bounds, which are tighter on
metric instances. Miller and Pekny note that their assignment-based branch and bound cannot
solve symmetric instances as small as 30, and their algorithm is explicitly for matrices
without a high degree of symmetry. The issue's `n = 30` to `50` millisecond claim is an ATSP
result and does not transfer to Teeline's metric instances.

### Degenerate cases and determinism

`n = 0` is skipped, `n = 1` returns cost 0 with no tour, `n = 2` returns twice the edge, and
the 3-4-5 triangle at `n = 3` returns 12. Duplicate points return the `nn` cost, collinear
points return 8, and all-zero distances return 0. A huge finite edge is avoided, and a single
infinite edge returns a finite alternative without a panic. A disconnected 2+2 instance
returns two finite 2-cycles without hanging, and an isolated vertex returns an infeasible AP
result instead of tripping the Hungarian's finite-delta assertion. The full `deg` run is in
the evidence bundle.

Zero RNG throughout. Every finished instance ran three times with bit-identical tour ids,
cost, AP-solve count, and expanded-node count. The `gr17`, `ulysses22`, and `euc24` timeouts
each have three recorded `EXIT 124` runs.

## Decision and reasons

Decline `assignment-bnb`, 3 of 3 after the evidence.

- **The measured bar fails on both sets.** 0 of 3 on `upto24` and 1 of 3 on the cap boundary;
  `gr17` times out while `branch_bound` solves it in 0.651 s. A Tier A timeout, not a single
  lost comparison, is the falsifier the bar named in advance. The decision does not claim that
  every Carpaneto–Toth implementation would lose; the tuned branch `B2` is unmeasured.
- **The AP bound is tighter but the solver is slower.** AP beats the MST root bound on five of
  seven instances, yet loses the wall clock because each child pays `O(n^3)` for a fresh
  Hungarian and the prototype does no prefix-fixing, incremental re-solve, or symmetry break.
  The reviewer's 10x to 50x estimate is plausible but does not reach the bar on `gr17` and
  would still leave the repo with a third exact solver.
- **The exact slot is already covered.** `bhk` is two to three orders of magnitude faster on
  the `upto24` fixtures, and `branch_bound` is the `O(n)`-memory option. AP B&B is the fastest
  exact solver on `gr24` alone. A third exact variant needs a distinct result, not one win.
- **The issue's niche is inadmissible or a different algorithm.** `n = 30` to `50` is outside
  `EXACT_MAX_CITIES = 24`, and the claim is an ATSP result. A 2-matching relaxation or a
  Lagrangian 1-tree bound would be a different candidate, not an implementation detail of this
  one.
- **The shared-code and explainer arguments do not survive.** `assignment.rs` already exists
  for `softassign`; the cycle-cover visual is already `softassign`'s cover-and-patch story, and
  exact branching is already `branch_bound`'s story. A third exact page would repeat one of
  those without a new mechanism.

**Revisit condition:** a faithful Carpaneto–Toth probe with prefix-fixing, incremental
re-solve, and a root symmetry break, with no `upto24` timeout, beating `branch_bound` on 2 of 3
in both the `upto24` and cap-boundary sets, reported with node counts and wall time together
(lesson 28). Alternatively, an explicit ADR adding ATSP support to Teeline. A 2-matching or
1-tree relaxation is a separate candidate.

## What the evidence does not show

- How a tuned Carpaneto–Toth implementation performs. `B2` was pruned on cost and repo fit,
  not measured.
- Whether a 10x to 50x constant-factor gain would clear the runtime OR condition. The reviewer's
  estimate is an inference.
- Any result for `n = 30` to `50`, on metric asymmetric instances or otherwise.

## Reusable findings

- **A tighter bound is not a faster search.** The AP root bound beats the MST root bound on
  five of seven instances, but the `O(n^3)` Hungarian per child loses to `branch_bound`'s
  shared `O(n^2)` MST. Compare bound strength and per-node cost together, as lesson 28 says.
- **A control must change one variable.** The random ATSP control mixed asymmetry with
  non-metric randomness and made the failure look like a symmetry effect. Symmetrizing the
  same matrix gave a 7.4% gap and 144 nodes, so the metric structure was the cause. Build the
  control that changes only the suspect property.
- **`O(n^2)` memory is not enough if the bound is expensive.** Best-first AP B&B used 1.27 GB
  on `ulysses16`; DFS stayed at 5.7 MB but was slower at the same node logic. Search memory and
  per-node cost are separate constraints.
- **A finite `BIG` diagonal is the safe way to exclude self-arcs.** The shipped Hungarian
  asserts finite deltas; an infinite diagonal would panic or hang. Detect a cover that uses a
  `BIG` arc and treat it as infeasible.
- **Report the gap definition.** The prototype log's `root_gap_pct` was relative to the `nn`
  incumbent, while the decision table used the gap to the optimum. Both are useful; mixing
  them makes the root gap look larger than it is.
- **The exact family is already dense at 24 cities.** `bhk` dominates the `upto24` fixtures;
  `branch_bound` is the `O(n)`-memory option. A third exact solver needs a distinct result.

## Review trail

- **Scout (Gemini):** framed the question, wrote the bar, and recommended the cheapest
  falsifier, `B1` plus `B4`. After the measurements it returned `decline`.
- **Prototyper (DeepSeek):** built the Rust probe, measured both search arms against `bhk` and
  `branch_bound`, ran the ATSP control, checked degenerates and determinism, and recommended
  `decline`. The first report's `INDEX.md` mixed the gap-to-`nn` and gap-to-optimum
  definitions; a follow-up corrected it, recorded the `deg` run, and added the `sym20` and
  `mst` controls.
- **Reviewer (Opus):** declined. Findings that changed the record: the prototype is a weaker
  Eastman implementation than a tuned Carpaneto–Toth, so the decline rests on the measured
  failure plus cost and repo fit, not a proof that the algorithm is slower; the random ATSP
  control is the textbook best case and does not isolate symmetry; the `root_gap_pct` labels
  were inconsistent; and the degenerate run was unrecorded. The follow-up controls moved the
  explanation from "the AP bound is weak" to "the AP bound is tighter but costs more per node,
  and the metric structure is what produces the 2-cycles."
- **Consensus:** decline, 3 of 3. The scout's initial `prototype` recommendation is why the
  falsifier was run; its final verdict is `decline`. No dissent on the verdict; the reviewer's
  caveats are recorded above.

## References

- Eastman, W. L. (1958). A linearization of the traveling salesman problem. Unpublished
  manuscript, University of California, Berkeley.
- Carpaneto, G., and Toth, P. (1980). Some new branching and bounding criteria for the
  asymmetric travelling salesman problem. *Management Science* 26(7), 736-743.
  [doi:10.1287/mnsc.26.7.736](https://doi.org/10.1287/mnsc.26.7.736).
- Jonker, R., and Volgenant, A. (1987). A shortest augmenting path algorithm for dense and
  sparse linear assignment problems. *Computing* 38, 325-340.
  [doi:10.1007/BF02278710](https://doi.org/10.1007/BF02278710).
- Miller, D. L., and Pekny, J. F. (1991). Exact solution of large asymmetric traveling
  salesman problems. *Science* 251(4995), 754-761.
  [doi:10.1126/science.251.4995.754](https://doi.org/10.1126/science.251.4995.754).
- Balas, E., and Toth, P. (1985). Branch and bound methods. In Lawler et al. (eds.), *The
  Traveling Salesman Problem: A Guided Tour of Combinatorial Optimization*. Wiley.
