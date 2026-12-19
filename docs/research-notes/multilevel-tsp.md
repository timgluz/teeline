# Multilevel / Hierarchical Coarsening TSP

Issue: [#975](https://github.com/timgluz/teeline/issues/975). Status: declined.

## What was proposed

A `multilevel-tsp` solver in the `decomposition` / `meta` family: iteratively contract short edges
into super-nodes until `n <= 20`, solve the coarsened graph exactly with `bhk`, then uncoarsen
level by level while running `2opt` or `or_opt` refinement. The issue cited Walshaw's multilevel
TSP and claimed the method works on any symmetric distance matrix, needs no external
dependencies, and naturally showcases `bhk` inside a scalable pipeline.

The scout corrected the issue's premise before prototyping. Walshaw (2002) does not merge
vertices with `min` or `mean` super-node distances. It fixes matched short edges between
degree-0/1 endpoints (with a cycle guard), keeps exact original pairwise distances, and refines
at every uncoarsening level. The prototype therefore tested fixed-edge path coarsening rather
than the literal super-node contraction in the issue.

## Acceptance bar

Written by the scout before the prototype, calibrated to the decomposition family and its
single-level null controls (lessons 1, 7, 8, 10, 14, 21, 23, 24, 30, 33).

- **Baselines:** `nn`, `greedy_edge`, `savings`, `christofides`, `2opt` (`nn -> 2opt`),
  `pipeline(greedy_edge, 2opt)`, and `pipeline(savings, 2opt)`; decomposition and meta peers
  `popmusic`, `pipeline(savings, popmusic)`, `or_opt`, `ruin_recreate`, `gls`, and `vns`. The
  no-`bhk` coarsest control used the same coarsening and uncoarsening with a greedy or nearest
  completion at the coarsest level. `bhk` on `n <= 20` is a correctness check only, not a
  quality bar.
- **Instances:** full Tier A (`burma14`, `gr17`, `ulysses16`, `ulysses22`, `att48`,
  `berlin52`, `eil76`, `kroA100`, `gr120` EXPLICIT, `ch150`, `a280`, `dsj1000` CEIL_2D),
  plus `att532` and synthetic EXPLICIT instances (`n ~ 200`, metric and non-metric).
  Degenerates: `n = 0..5`, `n = 16..24`, all-identical distances, collinear points, outliers,
  and disconnected or infinite edges.
- **Required quality:** beat `nn` and `popmusic` on all 4 core instances and `gr120`; beat
  `2opt` (`nn -> 2opt`) on at least 3 of 4 core instances and on `gr120`; beat both
  `pipeline(greedy_edge, 2opt)` and `pipeline(savings, 2opt)` on at least 3 of 4 core
  instances; beat or match the no-`bhk` coarsest control on at least 3 of 4 core instances.
- **Runtime and determinism:** single-pass `dsj1000` at or below 5.0 s, hard `timeout 60s` on
  every command with command, exit status, and per-phase wall recorded; bit-identical tours
  and costs over 5 runs on `berlin52`, `a280`, `dsj1000`, and `gr120`; valid Hamiltonian tours
  matching `problem.distances.tour_length`.
- **Falsifier:** non-determinism, invalid or non-finite tours on degenerates or EXPLICIT
  matrices, exceeding 5.0 s on `dsj1000`, losing to `2opt` on 2 or more core instances, or
  failing to beat both single-level pipelines on 3 of 4 core instances.

## Research tree

Root: add `multilevel-tsp` as a bottom-up decomposition solver using exact fixed-edge
coarsening and level-wise refinement.

| id | parent | hypothesis | approach | cheapest falsifier | status | evidence |
| --- | --- | --- | --- | --- | --- | --- |
| `B1` (prototyped) | root | Fixed-edge coarsening to `K` chains, exact chain DP, and 2opt clears the bar. | Stop greedy edge matching at `n - K` edges, solve the `K` oriented fragments exactly, expand, run 2opt once. | Run Tier A plus controls under `timeout 60s`. | `prototype-prune` | Passed the written bar numerically but is a `greedy_edge` prefix plus exact tail join plus one 2opt pass, not multilevel. Margins over single-level nulls on `kroA100`, `a280`, `dsj1000`, and `gr120` are 0.04% to 0.22%, inside K-sensitivity noise. |
| `B2` | root | Literal super-node contraction with mean or min linkage plus `bhk` and orientation DP. | Merge shortest pairs into super-nodes with scalar distances, solve coarse graph exactly, split and refine. | Analytical exactness and `EXPLICIT` check. | `analytical-prune` | Scalar linkage makes coarse distances inexact; `Theta(n^2)` memory and time, and coordinate averaging fails on `EXPLICIT` matrices. |
| `B3a` | `B1` | Shipped `or_opt` at every level reaches the meta tier. | Run shipped best-improvement `or_opt` after 2opt at each level. | Tier A runtime and quality check. | `analytical-prune` | Shipped `or_opt` takes 95.90 s on `dsj1000` and lands at +11.22% versus `2opt` +10.02%. |
| `B3b` | true multilevel | Iterated V-cycles with 2opt and or-opt reach `vns` or `gls`. | Re-coarsen and iterate V-cycles with fast VND. | Compare against `vns`, `gls`, and `ruin_recreate` at equal wall. | `analytical-prune` | Without LK it overlaps `vns` and `gls`; with LK it is `MLCLK` and belongs in `lk` or `improve-lk` (lessons 15, 16, 34). |
| `B4` | root | 2D coordinate-averaging contraction plus `bhk` plus 2opt gives fast coarsening. | Average coordinates of merged pairs and solve on centroids. | Check `DistanceSource::is_coordinate_metric()` and `gr120`. | `analytical-prune` | Fails non-coordinate EXPLICIT inputs and breaks TSPLIB rounding and non-Euclidean metrics. |
| `B5` | root | True per-level Walshaw coarsening with independent matching rounds, exact coarsest solve, and constrained refinement at every level clears the bar. | Build a hierarchy of matching rounds down to `<= 20` active endpoints, solve the coarsest level with `bhk` or `held_karp_path`, refine at each intermediate level during uncoarsening. | Not run this session; go/no-go gate in the revisit condition. | `unexplored` | The prototyped B1 did not implement per-level matching or per-level refinement. Not pruned on B1's data; deferred to the revisit condition under lesson 32. |

## Evidence

### Method

- Throwaway Rust binary under `/tmp/opencode/research/multilevel-tsp/`, depending on the repo
  `teeline` crate only for TSPLIB parsing and distance semantics. Repo HEAD `62723441`. No
  production code and no repo edits.
- Evidence bundle: <https://static.tspsolver.com/evidences/multilevel-tsp/INDEX.md> with
  source, logs, `results.tsv`, `robustness.tsv`, and input hashes.
- B1 coarsens the complete graph by accepting shortest valid edges with degree and union-find
  guards until `K` disjoint chains remain, solves the chain cycle exactly with a bitmask DP
  over `K` chains and both orientations, expands the chains, and calls the shipped `two_opt`.
  The prototype has one coarsening pass and one full-resolution 2opt pass, not Walshaw's
  per-level matching rounds and per-level refinement.
- Every run used an explicit `timeout 60s`; the 212 primary rows and 35 sensitivity rows
  completed with exit 0. Phase timings on `dsj1000` were 20 ms coarsen, 2 ms chain DP plus
  projection, and 123 ms 2opt (147 ms total; range 133 to 166 ms across rows). Phase times
  vary by run; costs reproduced exactly.

### Results

Gaps are against the published optimum. `dsj1000` optimum is the repo canonical 18,660,188;
`att532` optimum is 27,686.

| instance | opt | nn | popmusic | 2opt | greedy+2opt | savings+2opt | no-bhk (nn) | B1 K=12 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `berlin52` | 7,542 | 8,980 | 8,098 | 7,842 | 8,297 | 7,962 | 8,024 | 7,657 (+1.52%) |
| `kroA100` | 21,282 | 27,807 | 23,498 | 21,946 | 21,393 | 22,051 | 21,393 | 21,379 (+0.46%) |
| `a280` | 2,579 | 3,157 | 3,064 | 2,756 | 2,758 | 2,790 | 2,762 | 2,757 (+6.90%) |
| `dsj1000` | 18,660,188 | 24,631,468 | 23,391,160 | 20,529,572 | 19,841,700 | 19,986,204 | 20,359,816 | 19,816,708 (+6.20%) |
| `gr120` | 6,942 | 9,351 | 8,688 | 7,704 | 7,164 | 7,163 | 7,207 | 7,147 (+2.95%) |
| `att532` | 27,686 | 35,516 | 34,427 | 28,867 | 29,114 | 29,368 | 29,253 | 28,977 (+4.66%) |

`pipeline(savings, popmusic)` reaches 19,802,896 on `dsj1000`, beating B1, and 7,148 on
`gr120`, within one unit. Without 2opt refinement, the B1 coarsen plus chain DP construction
loses to `savings` on 5 of 6 measured instances (`kroA100` 22,976 vs 22,568, `a280` 2,963 vs
2,857, `dsj1000` 21,511,104 vs 20,475,032, `gr120` 8,193 vs 7,392, `att532` 32,193 vs
30,374), winning only `berlin52` (8,151 vs 8,376).

### K sensitivity and correctness

Logged K sweeps cover K=4, 6, 8, 12, and 16 on six instances:

| instance | K=4 | K=6 | K=8 | K=12 | K=16 |
| --- | ---: | ---: | ---: | ---: | ---: |
| `berlin52` | 8,297 | 8,107 | 8,045 | 7,657 | 7,657 |
| `kroA100` | 21,393 | 21,393 | 21,393 | 21,379 | 21,379 |
| `a280` | 2,758 | 2,730 | 2,757 | 2,757 | 2,691 |
| `dsj1000` | 19,860,070 | 19,860,070 | 19,968,068 | 19,816,708 | 19,816,708 |
| `gr120` | 7,183 | 7,147 | 7,147 | 7,147 | 7,177 |
| `att532` | 29,223 | 29,223 | 29,003 | 28,977 | 28,977 |

K=16 fixes the 1-unit `a280` loss against `2opt`, but regresses `gr120` from 7,147 to 7,177.
Choosing K=12 or K=16 per instance is post-hoc selection, so the declared K=12 result is 3 of
4 core against `2opt`. The sensitivity also shows that the K=12 margins over the single-level
nulls (0.04% to 0.22% on `kroA100`, `a280`, `dsj1000`, `gr120`) are smaller than the K
sensitivity itself; only `berlin52` (3.8%) is clearly outside that noise. The chain DP table
is `2^K * K * 2 * 8` bytes: 16 MiB at K=16 and 6 GiB at K=24. The sensitivity sweep skipped
K=24 on the larger instances for that reason; one correctness run on `deg_rand24` used
effective K=24 (4-minute-class cost 45.8 s) and matched `bhk` at 804.

`B1(K=n)` reproduced `bhk` optimal values on `gr17` 2,085, `ulysses16` 6,859, `deg_rand16`
644, and `deg_rand24` 804. Forced gr17 coarsen K=6 gave a valid tour of 2,095, K=17 gave
2,085. Degenerates `n=2..5`, `n=16..24`, identical distances, collinear points, outliers, and
metric and non-metric EXPLICIT instances produced valid finite tours. The bar's `n = 0` and
`n = 1` cases were not exercised: the repo TSPLIB parser and `DistanceMatrix` require at
least two points, so those inputs could not be constructed. The prototype has defensive
guards in code, but that part of the bar is untested. Five runs were bit-identical on
`berlin52`, `a280`, `dsj1000`, and `gr120`.

### Independent verification

The evidence verifier returned `reproduced` after the bundle was repaired. The decisive costs
reproduced exactly, including the one-unit `a280` loss (`B1` 2,757 versus `2opt` 2,756),
`dsj1000` B1 19,816,708, and determinism 5/5. An initial metadata discrepancy (phase timings,
unlogged K sweep, missing hashes, and memory-note arithmetic) was repaired; the verifier
rechecked the sweep rows and hashes. The verifier also noted that `chain_dp` returning `None`
after greedy fragments are fixed proves only that those constrained fragments cannot complete,
not that the original graph has no finite Hamiltonian tour.

## Decision and reasons

**Declined** (2 of 3: scout and reviewer; prototyper recommended accept, recorded as
dissent). Education review was advisory `decline`, `no-explainer`, `marginal`. Candidate row
state is `declined`.

The written bar was met numerically at K=12 on 3 of 4 core against 2opt, and 4 of 4 against
the single-level pipelines, but the independent review found that the result does not support
a multilevel solver:

1. **The mechanism is not multilevel.** `coarsen` repeats `greedy_edge`'s edge order and
   degree/union-find guards and stops at `n - K` edges. The K chains are a prefix of
   `greedy_edge`'s edges, so B1 is "`greedy_edge` with an exact tail join of K fragments,
   then one full-resolution 2opt". It has no per-level independent matching rounds and no
   refinement at intermediate levels, the two mechanisms that define Walshaw's method
   (lessons 16, 34).
2. **The margins are inside K-sensitivity noise.** Against the best of
   `pipeline(greedy_edge, 2opt)` and `pipeline(savings, 2opt)`, B1 at K=12 wins by 14 units
   on `kroA100` (0.07%), 1 on `a280` (0.04%), 24,992 on `dsj1000` (0.13%), and 16 on `gr120`
   (0.22%). The K sweep moves `a280` by 2.5% and `gr120` by 0.5%. `nn -> 2opt` beats B1 on
   `a280` and `att532`. Only `berlin52` separates clearly. A different 2opt start tour is the
   likely cause, not a systematic hierarchy gain (lessons 7, 23, 24).
3. **The no-`bhk` control changed the wrong variable.** It closed the K fragments with
   nearest-neighbor instead of greedy closure (which is `greedy_edge + 2opt`). The isolating
   control should hold the strongest substrate fixed (lessons 29, 35). The greedy closure
   control shows the exact DP's added value on n >= 100 is tiny.
4. **K=12 versus K=16 was post-hoc.** K=12 was the declared configuration; its honest result
   is 3 of 4 core with the one-unit `a280` loss recorded, not selected after seeing K=16.
5. **It does not showcase `bhk`.** `chain_dp` is a second exact DP over oriented fragments
   with `2^K * K * 2` states and a 6 GiB table at K=24; it does not reuse `bellman_karp` or
   `held_karp_path`.
6. **The constrained-completion error is unsound as written.** Returning "no finite
   Hamiltonian cycle" when chain DP fails can misreport a greedy-prefix dead end on a sparse
   graph that still has a finite tour.
7. **Repo fit.** The full `O(n^2 log n)` edge sort gives no scaling advantage over
   `greedy_edge` or `savings`; `popmusic` already owns exact DP inside a symmetric-matrix
   decomposition, and `pipeline(savings, popmusic)` beats B1 on `dsj1000`. A new `Solvers`
   variant would add a CLI/TOML/WASM/web/docs/benchmark surface for noise-level gains.

The scout's final verdict and the reviewer's verdict were both `decline`. The prototyper's
`accept` is recorded as a dissent: its bar tally was correct, but the review showed the bar
was satisfied by a renamed single-level mechanism inside its own sensitivity noise.

## Educational and novelty review

The education reviewer returned advisory `decline`, explainer verdict `no-explainer` for the
B1 prototype, and novelty verdict `marginal`.

- **Learning objective:** stopping shortest-edge matching at K disjoint paths freezes local
  subpaths so an exact 2-port DP can optimize the global backbone and chain orientations
  before local search repairs seams.
- **Misconception corrected:** exact DP can only scale by sliding windows along an existing
  tour, or contracted clusters can be replaced by scalar centroid distances without tracking
  two endpoints and orientation.
- **Aha:** freeze short local edges into reversible chains, solve the macro-routing exactly,
  then unfreeze and polish.
- **Shipped comparison:** `greedy_edge.tsx` already teaches the exact coarsening scan,
  `bhk.tsx` teaches subset DP, `popmusic.tsx` teaches exact Held-Karp inside a scalable
  pipeline, and `two-opt.tsx` teaches the final polish. Only the 2-port chain orientation is
  new, and B1 lacks the multilevel hierarchy.
- **Explainer decision:** no standalone explainer for B1. A true multilevel V-cycle could be
  `explainer-later` after higher-priority unexplained solvers, and the 2-port chain DP is a
  reusable docs figure rather than a route.

## Reusable findings

- `greedy_edge` stopped at `n - K` edges plus exact completion of the K fragments is a
  greedy-edge tail option, not a multilevel algorithm.
- An exact tail DP over K fragments on top of a 2opt pass improves `greedy_edge + 2opt` by
  under 0.25% on `kroA100`, `a280`, `dsj1000`, and `gr120`, inside the K sweep's own spread.
  Do not add a `K` option or a second exponential DP for that noise-level gain.
- A control must hold the strongest baseline substrate fixed. Closing fragments with
  nearest-neighbor compared the exact DP against a weak null; greedy closure is the isolating
  control.
- The `chain_dp` formulation over oriented 2-port chains is a correct, deterministic primitive
  (K=n matches `bhk`), but its table grows as `2^K * K * 2` and needs a cap near K=16.
- A failed constrained completion after fixed greedy edges does not prove graph infeasibility.
  Name the error after the constrained state and add a sparse-finite fixture before shipping
  any such solver.
- `pipeline(savings, popmusic)` beats `popmusic`'s default `nn` seed on `dsj1000`; comparing
  only against `nn -> popmusic` repeats the weak-sibling pattern from `karp-partitioning`.

## Review trail

- **Scout:** recommended `prototype` for B1 initially; after review agreed with all findings,
  marked B1 `prototype-prune`, recorded true Walshaw `B5` as unexplored, and voted `decline`.
- **Prototyper:** `B1 prototype-passes`, recommended `accepted`; recorded as dissent.
- **Evidence verifier:** `reproduced` after repairing phase-timing metadata, K-sweep logs,
  manifest hashes, and the DP memory note.
- **Reviewer:** `decline`; decisive findings on the non-multilevel mechanism, noise-level
  margins, wrong no-`bhk` control, post-hoc K choice, missing `bhk` reuse, and constrained
  completion error.
- **Education reviewer (Gemini Hydrogen):** advisory `decline`, `no-explainer`, `marginal`;
  B1 overlaps `greedy_edge`, `bhk`, `popmusic`, and `two-opt`, and true multilevel V-cycle
  teaching would need an honest implementation of it first.
- **Consensus:** `decline` (2 of 3: scout and reviewer). No adjudication.
- **Issue:** [#975](https://github.com/timgluz/teeline/issues/975).

## Revisit condition

Reopen `multilevel-tsp` only with a true per-level Walshaw prototype (`B5`), not a single
coarsen-to-K plus one full-resolution 2opt pass:

1. Build multiple independent matching rounds down to `<= 20` active endpoints, solve the
   coarsest level with `bhk` or `held_karp_path` rather than a new larger DP, and run
   constrained refinement at every intermediate uncoarsening level.
2. Use a single pre-declared configuration (no post-hoc K selection) and a greedy-closure null
   at the same level. Beat both `pipeline(greedy_edge, 2opt)` and
   `pipeline(savings, 2opt)` by more than seed or tie-perturbation noise (at least 1% median
   improvement over repeated starts) on at least 3 of 4 core instances plus `gr120` and
   `att532`.
3. Stay deterministic, keep `dsj1000` at or below 5.0 s single-pass, and handle sparse finite
   graphs and EXPLICIT matrices with an honest constrained-incompletion error and fallback.
4. If the refinement uses LK or Chained LK, treat it as an `lk` / `improve-lk` change rather
   than a new solver (lessons 15, 16, 34). If it is iterated, beat `gls` and `ruin_recreate`
   on at least 3 of 4 core instances under enforced equal per-seed wall caps (lesson 33).

The exact-tail idea on `greedy_edge` should be considered only as an option if it shows a
standalone win over `savings` without a new exponential DP; the measured post-2opt gain does
not justify that surface.
