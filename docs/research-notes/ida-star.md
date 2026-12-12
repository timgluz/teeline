# IDA\* with the MST and two-nearest path bound

Issue: [#873](https://github.com/timgluz/teeline/issues/873). Status: declined.

## What was proposed

Issue #873 proposes `ida-star`: iterative-deepening A* over tour prefixes. Each pass is a
depth-first search bounded by `f(P) = g(P) + h(P) <= T`, and `T` rises to the smallest
exceeded bound until an optimal tour is proved. The heuristic is the parameter-free
MST plus two-nearest boundary bound, so the pitch is zero tuning, `O(n)` memory, WASM safety,
and a contour-by-contour explainer.

The sibling candidate `astar-1tree` was declined in 2026-11 for per-node subgradient tuning
and open-set memory. This session tests whether `IDA*` removes both objections while staying
competitive with the shipped exact solvers.

## Acceptance bar

Written before the prototype and calibrated to the exact family, not to a metaheuristic
(lesson 21). `EXACT_MAX_CITIES = 24` (`src/tsp/mod.rs`), the Tier A `exact` group is
`upto24` (`burma14`, `gr17`, `ulysses16`) with a 60 s budget, and `Solvers::BranchBound`
is seeded from `nn` through the CLI pipeline.

The scout's first draft also asked for `<= 1 s` on `upto24`. The reviewer showed that the
weakest shipped exact member, `branch_bound`, needs 5.6 s on `ulysses16`, so this record
replaces that arm with the 60 s family budget. The prototype ran before the replacement; the
runtime arm was not the deciding criterion, and the equal-bound comparison, which was in the
original bar, is what decided the verdict.

- **Baselines:** `bhk`, shipped `branch_bound`, and an equal-bound control,
  `branch_bound` with its `MST({start} ∪ U)` bound replaced by the hardened path bound and
  the same `nn` incumbent. The control isolates the search order from the bound (lessons 16,
  18).
- **Instances:** `burma14`, `gr17`, `ulysses16`, plus cap-boundary checks `ulysses22`,
  `gr24`, and a generated 22-city EUC_2D instance checked against `bhk`. Known costs come
  from `bench/optima.json`.
- **Quality and runtime:** exact tour (0.00% gap, equal to `bhk`), inside the 60 s exact
  budget, `O(n)` search memory, and strictly faster than the equal-bound control on at least
  2 of the 4 control instances (`gr17`, `ulysses16`, `ulysses22`, and one of `gr24` or the
  22-city EUC_2D).
- **Falsifier:** loses to `bhk` on all three `upto24` instances and fails to beat the
  equal-bound control on at least 2 of 4, or exceeds 60 s.
- **Determinism and degenerates:** three bit-identical runs; `n = 0..3`, duplicate points,
  collinear points, and an EXPLICIT matrix with `f32::INFINITY` (clean `Err`, no panic).

## Research tree

Root `R0`: does an `O(n)`-space `IDA*` variant clear the exact bar within
`EXACT_MAX_CITIES = 24` and beat equal-bound depth-first branch and bound (DFBnB)?

| id | parent | hypothesis | cheapest falsifier | status | evidence |
| --- | --- | --- | --- | --- | --- |
| B1 | R0 | Pure `IDA*` with the hardened path bound beats DFBnB through contour order. | Run it against the equal-bound control on the control instances. | `prototype-prune` | Loses on every instance where both finish; two 60 s timeouts. See the evidence below. |
| B2 | R0 | A Held-Karp subgradient 1-tree bound tightens `h` enough to beat `bhk`. | Existing-solver and premise check. | `analytical-prune` | Duplicates the declined `astar-1tree`, and per-node penalty updates break the zero-tuning premise. |
| B3 | R0 | Best-first A* with this bound avoids contour re-expansion. | Memory estimate at `n = 20..24`. | `analytical-prune` | Violates the `O(n)` premise, and `bhk` already dominates subset DP below 24 cities. |
| B4 | B1 | Coarse thresholds (`IDA*_CR`) cut the re-expansion cost enough to win. | Compare a single contour at `T0 = nn` with the control. | `prototype-prune` | `ida_seeded` beats `ida_pure` on both instances it ran (2.24 s vs 2.84 s on `burma14`, 5.71 s vs a 60 s timeout on `gr17`), so re-expansion is a real cost, but it still loses to the control on 2 of 2. Fewer contours do not rescue IDA*. |
| B5 | R0 | The path bound alone is a worthwhile upgrade to the shipped `branch_bound`. | Re-measure at comparable per-node cost with node counters. | `prototype-prune` | Fewer nodes (2.3x to 3.3x) but slower wall time on every finished instance. Recorded as `branch-bound-hpath`. |

## Evidence

### Method

- Rust probe at `/tmp/opencode/research/ida-star/` with the repo `teeline` crate as a path
  dependency, so GEO, EXPLICIT, and EUC_2D distances and rounding match the shipped code.
  Instances load through the public TSPLIB loader. Evidence bundle:
  <https://static.tspsolver.com/evidences/ida-star/INDEX.md>.
- Every arm is seeded with the repo's own `nearest_neighbor::solve` tour. The probe's `nn`
  cost reproduces the repo values (`burma14` 4,048, `gr17` 2,187), and the CLI arm
  `teeline solve branch_bound` is the same `[nn, branch_bound]` pipeline.
- Arms: `mstbound` is the shipped search copied verbatim with a node counter; `eqbound`
  uses the hardened path bound; `eqbound_fast` computes the min-pair term from the two
  smallest values per side and produces identical node counts; `branch_bound_cli` and
  `bhk_cli` run the shipped binary. The `IDA*` section adds `ida_pure` and `ida_seeded`
  (one contour at `T0 = nn`).
- The hardened bound for unvisited set `U`, current city `v_k`, and start `v_0` is
  `MST(U) + min over u != w in U of d(v_k, u) + d(w, v_0)`, with the `|U| = 1` and `|U| = 0`
  cases exact. It is admissible: the completion is a Hamiltonian path on `U` plus two end
  legs, and the minimisation covers the two distinct endpoints. It dominates the shipped
  bound: adding the edge `w*-v_0` to `MST(U)` spans `{v_0} ∪ U`, so
  `MST(U) + d(w*, v_0) >= MST({v_0} ∪ U)`, and `d(v_k, u*) >= min_c d(v_k, c)` for the
  shipped per-candidate term.
- Budgets: 60 s for the `IDA*` section, 240 s for the bound section, deadline checked every
  1,024 expansions. Wall times are medians of three where a run finishes; timeouts are
  single recorded runs with the exit status in `run.log`. Total reproduction time is about
  21 minutes, dominated by the `ulysses22` timeouts.

### IDA\* (B1) against the equal-bound control

All finished rows return the known optimum; `bhk` is shown as the family floor.

| instance | `ida_pure` | `ida_seeded`, `T0 = nn` | equal-bound DFBnB | `bhk` |
| --- | --- | --- | --- | --- |
| `burma14` | 2.84 s, 540,911 nodes, 430 contours | 2.24 s, 1,800,912 nodes | 29.5 ms, 7,202 nodes | 13.0 ms |
| `gr17` | 60 s timeout | 5.71 s, 1,048,823 nodes | 1.645 s, 237,784 nodes | 49.4 ms |
| `ulysses16` | 60 s timeout | not run | 6.794 s, 2,391,332 nodes | 20.0 ms |
| `gr24` | 55.25 s, 1,481,323 nodes, 167 contours | not run | 3.172 s, 104,325 nodes | 7.152 s |
| `ulysses22` | not run (bar already failed) | not run | 240 s timeout | 1.501 s |
| `euc22` | not run (bar already failed) | not run | 1.722 s, 81,303 nodes | 1.447 s |

`ida_pure` is 17x to 96x slower than the equal-bound control where both finish, and it times out
on two instances the control solves. `ida_seeded` is 3.5x to 76x slower on the two instances
it ran. Contour re-expansion is a real cost: it is 1.3x on `burma14` and past 10x on `gr17`.
It is not the only cost, because the one-contour arm still loses to the control on both
instances: DFBnB also prunes against a tightening incumbent inside a single pass, and `IDA*`
cannot.

### The path bound as a `branch_bound` upgrade

| instance | shipped bound (`mstbound`) | `h_path` (`eqbound_fast`) | nodes, shipped | nodes, `h_path` | wall change |
| --- | --- | --- | --- | --- | --- |
| `burma14` | 8.9 ms | 29.5 ms | 20,990 | 7,202 | 3.3x slower |
| `gr17` | 352.3 ms | 1,644.9 ms | 665,094 | 237,784 | 4.7x slower |
| `ulysses16` | 2,534.1 ms | 6,793.6 ms | 7,897,861 | 2,391,332 | 2.7x slower |
| `ulysses22` | 240 s timeout | 240 s timeout | - | - | neither finishes |
| `gr24` | 319.4 ms | 3,171.5 ms | 241,114 | 104,325 | 9.9x slower |
| `euc22` | 252.4 ms | 1,721.9 ms | 268,192 | 81,303 | 6.8x slower |

The bound is tighter, with 2.3x to 3.3x fewer nodes everywhere. It is still slower
everywhere. The likely cause is that exact-`f` child ordering needs a bound for every child,
so the prototype pays a Prim per child; no profile or single-MST-per-node arm was built, so
that explanation is an inference from the code, not a measurement. The earlier `eqbound` arm,
with an `O(n^2)` min-pair scan, showed the same picture at slightly higher cost (2.9x to
10.8x slower), so the min-pair loop was not the cost.

### Degenerate cases and determinism

Both search arms agree on every degenerate input. `n = 0` returns cost 0 with an empty route,
`n = 1` cost 0 with `[1]`, `n = 2` cost 10, `n = 3` cost 12. Two cities at identical
coordinates return a valid four-city tour, a collinear five-point instance returns a valid
tour, and an EXPLICIT matrix containing `f32::INFINITY` returns
`Err(no finite Hamiltonian tour)` from both arms with no panic. Three runs of `ida_pure` on
`burma14`, and of `eqbound_fast` on `burma14` and `gr17`, produced bit-identical costs and
routes.

### Correction to the first pass

The first prototype reported shipped `branch_bound` as slower than 240 s on `gr24` and
`ulysses22`, and built the `h_path` case on that. Those rows had no recorded run: the
background job was killed during `ulysses22` before `gr24` started. No log of the killed job
survives, so that sequence rests on the review trail. The rerun above records every command
and exit status. The shipped bound solves `gr24` in 319 ms in-process and 571 ms through the
CLI, and `euc22` in 252 ms and 452 ms. Against the in-process copy, the path bound is a
regression of 2.7x to 4.7x on the published `upto24` instances. Against the CLI binary it is
0.96x on `burma14`, 2.5x on `gr17`, and 1.2x on `ulysses16`; the binary's extra time likely
comes from process start, the `nn` stage, and its `HashSet` tie order. The corrected reading
removed the only argument for the upgrade.

## Decision and reasons

Decline `ida-star`, 3 of 3 after the scout saw the measurements. The scout first recommended
the prototype; running it settled the question, so the roll call is unanimous.

- **Dominated by the shipped exact solvers.** The equal-bound control beats `IDA*` on every
  instance where both finish, and `bhk` beats it on all three `upto24` instances by two to
  three orders of magnitude. A solver behind every sibling in its family is a docs, WASM,
  web, and benchmark cost with no result to show.
- **The issue's niche is inadmissible.** The claimed advantage at `n` around 25 to 30 is
  outside `EXACT_MAX_CITIES = 24`. Within the cap, `bhk` is the practical exact solver and
  `branch_bound` is the `O(n)`-memory one, so `IDA*`'s memory argument adds nothing.
- **The salvageable part does not survive measurement.** The bound is tighter, but a
  `branch_bound` upgrade would regress every published exact row against the in-process
  shipped search. It is recorded as `branch-bound-hpath` and declined too.

## Reusable findings

- The hardened path bound is admissible, dominates `MST({start} ∪ U)`, and cuts nodes
  2.3x to 3.3x. The bound is correct and tighter, but it did not produce a faster solver.
- A tighter bound is not a faster search. When exact-`f` ordering requires a bound per
  child, the bound's per-node cost rises with the node reduction, and wall time can regress
  even though fewer nodes are expanded. Node count is not the objective.
- `IDA*`'s contour overhead is not the whole loss. A single contour at `T0 = nn` still loses,
  because DFBnB prunes with a tightening incumbent inside the pass.
- At 14 to 24 cities the shipped exact baselines are `bhk` (milliseconds on `upto24`) and
  `branch_bound` (30 ms to 5.6 s on `upto24`, and past 240 s on `ulysses22`). Any new exact
  candidate should be compared there before its bound is discussed.
- The shipped `branch_bound` orders equal-bound candidates by iterating a `HashSet`, so tie
  order varies across processes. The probe's node counts are deterministic for its own arms;
  shipped wall times are medians of three. This session recorded the observation and did not
  treat it as part of the decision.

## Review trail

- **Scout (Gemini):** framed the question, wrote the bar, pruned B2 and B3 analytically, and
  recommended the B1 prototype as the cheapest falsifier. After the measurements it returned
  `decline`.
- **Prototyper (DeepSeek):** built the Rust probe, measured B1 against `bhk` and the
  equal-bound control, checked degenerates and determinism, and recommended decline.
- **Reviewer (Opus):** declined. Findings that changed the record: the first pass's
  `gr24`/`ulysses22` ">240 s" rows were unlogged; the probe budget check reset per contour;
  the `gr17` 137 s figure was not in the log; and `eqbound` paid an `O(n^3)` per-node cost,
  so the bound upgrade needed an equal-per-node-cost arm. The reviewer also judged the
  "<= 1 s on `upto24`" runtime arm too strict against the weakest exact member, while
  agreeing that the equal-bound control is the deciding criterion.
- **Repair pass:** re-ran both sections with recorded commands, added `mstbound` and
  `eqbound_fast`, and corrected the record. The verdicts did not change.
- **Consensus:** decline, 3 of 3. The scout's initial `prototype` recommendation is why the
  falsifier was measured, and its final verdict is `decline`.

## References

- Korf, R. E. (1985). Depth-first iterative-deepening: an optimal admissible tree search.
  *Artificial Intelligence* 27(1), 97-109.
  [doi:10.1016/0004-3702(85)90084-0](https://doi.org/10.1016/0004-3702(85)90084-0).
- Held, M., and Karp, R. M. (1970). The traveling-salesman problem and minimum spanning
  trees. *Operations Research* 18(6), 1138-1162.
  [doi:10.1287/opre.18.6.1138](https://doi.org/10.1287/opre.18.6.1138).
- Reinefeld, A., and Marsland, T. A. (1994). Enhanced iterative-deepening search.
  *IEEE Transactions on Pattern Analysis and Machine Intelligence* 16(7), 701-710.
  [doi:10.1109/34.297950](https://doi.org/10.1109/34.297950).
