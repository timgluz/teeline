# Softassign / Sinkhorn relaxation

Issue: none (the candidate lived only in `docs/algorithm-candidates.md`). Status: declined.

## What was proposed

Two different algorithms share the name, and the backlog row and its references point at
different ones, so the session tested both.

- **Successor form**, which is what the row describes: relax the tour's permutation matrix
  into the doubly stochastic Birkhoff polytope, anneal the Sinkhorn normalization, round to a
  permutation, then patch the resulting cycle cover's subtours. "Rounded matrices still need
  subtour patching" only makes sense for this form.
- **Position form**, which is what the cited papers benchmark: a city-by-position matrix
  `v[x][i]`, a tour-shaped quadratic energy, Sinkhorn in place of the row and column penalty
  terms, annealing on the sigmoid sharpness.

Neither is in the repo. Nothing here relaxes permutations continuously.

## Acceptance bar

Written before the probe.

- **Instances:** `berlin52`, `kroA100`, `a280`, `dsj1000`.
- **Baselines:** `nn`, `2opt`, `popmusic` (the weakest shipped deterministic solver), the
  published optimum.
- **Must clear:** beat `popmusic` on at least three of the four at equal or better wall
  clock, with valid deterministic tours. A new family that cannot beat the weakest shipped
  solver is dead weight, whatever its novelty.
- **Stretch, not required:** reach `2opt`.
- **Falsifiers:** patched tours lose to `nn`; the relaxation does not beat `popmusic` under
  any schedule; or the runtime is an order of magnitude above `popmusic`.

## Research tree

| id | parent | hypothesis | cheapest falsifier | status | evidence |
| --- | --- | --- | --- | --- | --- |
| R0 | - | softassign earns a solver slot in a new `relaxation` family | measure both forms against `popmusic` at equal time | settled | declined |
| B1 | R0 | the exact assignment optimum plus patching is a strong constructor | run Hungarian and patch | `prototype-prune` | beats `popmusic` on 1 of 4 |
| B2 | R0 | the Sinkhorn relaxation matches or beats its exact assignment counterpart | measure both on the same matrix | `prototype-prune` | matches on `berlin52`, differs elsewhere, never enough |
| B3 | R0 | the annealing schedule is the variable that matters | sweep 5 schedules from 6 to 320 sweeps | `prototype-prune` | best constructor is 1 of 4 vs `popmusic`; the schedule changes which instance wins, not the count |
| B4 | R0 | the relaxation is a useful seed for a local search even if the raw tour is weak | polish both the relaxation tour and `nn` with the same 2-opt | `prototype-prune` | successor form wins 1 of 4, `dsj1000` by 1.0%, only at the shortest schedule |
| B5 | R0 | the published position-encoded form does better than the successor form | implement it and measure the same four instances | `prototype-prune` | raw output is unusable on 3 of 4; as a 2-opt seed it wins 1 of 4 |
| B6 | R0 | the assignment optimum works as a benchmark gap bound | compare it with the published optimum | `analytical-prune` | 79% to 94% of the optimum, weaker than the 1-tree bound already on the backlog |
| B7 | R0 | it opens EXPLICIT-matrix instances that other solvers cannot take | check the data requirement | `analytical-prune` | needs no coordinates, and neither does `nn` or `2opt`; nothing about the quality ceiling changes |

B1 through B5 are the same question at increasing effort. The tree stops there because both
forms fail, and because the remaining variants (multiple-membership softassign for graph
partitioning, `lk`-grade patching) are different problems or different solvers.

## Method

- Single-file probe, `rustc -O`, no crates, archived at
  <https://static.tspsolver.com/evidences/softassign-sinkhorn/>.
- TSPLIB `EUC_2D`, distances `nint(sqrt(dx^2 + dy^2))`, same metric as the published rows.
- **Assignment:** shortest-augmenting-path Hungarian, `O(n^3)`. Checked against brute-force
  enumeration on 32 random matrices up to `n = 7` (`--selftest`), exact in every case.
- **Successor form:** Sinkhorn on the dual potentials, `M_ij = exp((u_i + v_j - C_ij) / tau)`,
  geometric cooling from `cmax / 2` to `cmax / 10000` over `tau_steps`, `sweeps` row and
  column normalizations per temperature. Rounded exactly by solving the assignment problem on
  `-M`, because greedy rounding can leave a row with no free column.
- **Patching:** greedy, repeatedly applying the cheapest 2-opt exchange that merges two
  subtours. Only the reconnection that a successor array can express is tried, so this is
  weaker than a patcher that can also reverse a segment. It biases the successor form's
  results upward, not downward, so it cannot rescue the verdict.
- **Position form:** mean field of the tour energy `sum_i sum_x sum_y d(x,y) v[x][i] v[y][i+1]`,
  evaluated as one dense product per sweep, sigmoid by annealed sharpness, 5 Sinkhorn
  iterations per sweep, exact rounding by Hungarian.
- **Diagnostic stage:** full-scan 2-opt including the closing edge, applied separately to the
  `nn` tour and the relaxation tour to compare them as seeds. The solver's output is the raw
  tour, not the polished one.
- **Self-loop exclusion:** the successor cost matrix carries a `1e9` diagonal penalty. Without
  it the relaxation returns the identity permutation with cost zero.

## Evidence

### Bounds and baselines

| instance | `nn` | `popmusic` | `2opt` | optimum | AP bound | AP / optimum |
| --- | --- | --- | --- | --- | --- | --- |
| berlin52 | 8980 | 8098 | 7842 | 7542 | 6287 | 83.4% |
| kroA100 | 27807 | 23498 | 21946 | 21282 | 17087 | 80.3% |
| a280 | 3157 | 3064 | 2756 | 2579 | 2423 | 94.0% |
| dsj1000 | 24630960 | 23390662 | 20529072 | 18660188 | 14809766 | 79.4% |

### Successor form, constructor output

Rows are the annealing schedule as `(sweeps, tau_steps)`; the ceiling column is the exact
assignment optimum with the same greedy patching.

| instance | ceiling | (1,6) | (2,8) | (4,10) | (8,14) | (16,20) | `popmusic` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| berlin52 | 8582 | **8578** | 8662 | 8596 | 8582 | 8775 | 8098 |
| kroA100 | 24873 | 24725 | 25061 | 23974 | 24459 | **23953** | 23498 |
| a280 | 3118 | 3819 | 3922 | 3207 | 3359 | **3080** | 3064 |
| dsj1000 | 22027960 | - | - | 21851269 | 21797139 | **21737516** | 23390662 |

The successor form loses to `popmusic` on three of four at every schedule. `dsj1000` is the
exception, by 7.1% at `(16,20)`, for 8.5 s of Sinkhorn and patching against `popmusic`'s 0.5 s.

`a280` shows what under-convergence costs: `(1,6)` and `(2,8)` produce 3819 and 3922, worse
than `nn` at 3157, because a short schedule leaves the matrix far from doubly stochastic.

### Successor form, as a seed for 2-opt

| instance | `2opt` from `nn` | (1,6) | (2,8) | (4,10) | (8,14) | (16,20) |
| --- | --- | --- | --- | --- | --- | --- |
| berlin52 | **7842** | 8501 | 8067 | 8253 | 8234 | 8398 |
| kroA100 | **21946** | 23038 | 23069 | 22725 | 23580 | 22907 |
| a280 | **2756** | 2869 | 2863 | 2817 | 2956 | 2867 |
| dsj1000 | 20529072 | - | - | **20317529** | 20606959 | 20641541 |

One instance wins. At `(4,10)` the polished successor tour reaches 20317529 on `dsj1000`,
1.0% better than `2opt` from `nn`. Everywhere else it is a worse seed than the trivial
constructor.

### Published position form

Fixed schedule: 6 annealing steps, 8 sweeps each. Times are for the relaxation only.

| instance | `nn` | raw | raw time | +2opt | `2opt` from `nn` | `popmusic` |
| --- | --- | --- | --- | --- | --- | --- |
| berlin52 | 8980 | 22205 | 0.02 s | **7776** | 7842 | 8098 |
| kroA100 | 27807 | 191387 | 0.05 s | 23183 | **21946** | 23498 |
| a280 | 3157 | **2808** | 0.94 s | 2772 | **2756** | 3064 |
| dsj1000 | 24630960 | 557633555 | 51.48 s | 20795349 | **20529072** | 23390662 |

The raw tour is unusable on three of four: 2.5x `nn` on `berlin52`, 6.9x on `kroA100` and
22.6x on `dsj1000`. `a280` is the outlier, where the raw tour at 2808 beats `popmusic` at
3064 and comes within 1.9% of `2opt`. As a 2-opt seed the form wins one of four, `berlin52`
by 0.8% for 0.02 s.

The instance dependence is the finding. The same schedule, energy and rounding produce a
near-`2opt` tour on clustered `a280` and a 22x disaster on `dsj1000`, with no parameter that
separates them.

## Decision and reasons

**Decline as a new solver, and do not write the relaxation-family ADR.**

1. **Successor form fails the bar.** It beats `popmusic` on one of four instances, and needs
   8.5 s against 0.5 s to do it.
2. **Position form fails the bar worse.** Its raw tour is unusable on three of four, and it
   beats `popmusic` only on `a280`. Its best seed result, `berlin52` at 7776, is 0.8% ahead of
   `2opt` and 3.1% above the optimum.
3. **No schedule closes the gap.** The sweep across five successor schedules moved which
   instance wins, never the count.
4. **The bound role fails.** The assignment bound is 79% to 94% of the optimum, well behind
   the 1-tree bound already a backlog candidate for that job.

Lesson 1 applies: the exact-assignment comparison answered the successor question before the
annealing machinery had to be tuned. Lesson 19 applies too: the radius analogue here is the
temperature schedule, and sweeping it moved one instance, not the verdict.

An earlier draft of this note claimed that no rounding of the relaxation could clear the bar,
on the strength of the exact-assignment ceiling. That was too strong: greedy patching is
order-dependent, so a Sinkhorn cover can patch better than the exact-assignment cover, and it
does on `berlin52`, `kroA100` and `dsj1000`. The measured sweep, not the ceiling, is what
settles the decision.

## Reusable findings

- **A permutation relaxation must exclude the fixed point.** With self-loops allowed, the
  successor assignment "optimum" is the identity permutation with cost zero, and the patcher
  has nothing to merge. The first run reported an AP bound of 0 with 52 cycles on `berlin52`.
  The `1e9` diagonal penalty is what turns the assignment into a cycle-cover relaxation.
- **Greedy patching is order-dependent, so the exact assignment cover is not a strict ceiling
  for the patched tour.** On `berlin52` at `(1,6)`, `kroA100` and `dsj1000` a Sinkhorn cover
  patched better than the exact assignment cover.
- **Under-converged Sinkhorn is a mildly better large-`n` seed, and worse everywhere else.**
  The `(4,10)` schedule is the only configuration that beats `nn` plus 2-opt, and only on
  `dsj1000`. It is recorded rather than implemented: a solver that needs a different
  temperature per instance is a tuning surface, not an algorithm.
- **The position form's quality is instance-dependent in a way nothing controls.** The same
  fixed schedule produced 2808 on `a280` and 557633555 on `dsj1000`. Any future position-form
  candidate must report the spread across instance families, not a single good case.
- **The assignment bound is weak on Euclidean instances.** 79% to 94% of the optimum here.
  Useful as a sanity floor, not as a benchmark gap metric.

## Review trail

Independent reviewer verdict: **decline** the solver variant, **do not** write the
relaxation-family ADR.

Corrections it forced, all applied above:

- It caught that the first draft only tested the successor form while the row's references
  describe the position-encoded form, and that a decline would overreach the citations. The
  position form was implemented and measured (B5), and it fails too.
- It caught an overclaim: "no rounding, schedule or temperature can clear the bar" contradicted
  the note's own finding that patching is order-dependent. The decision now rests on the
  measured sweep.
- It caught a bolded wrong cell in the `dsj1000` constructor row and an omitted `berlin52`
  case in the patching finding.
- It noted the patcher only tries one of the two 2-opt reconnections. That is disclosed in the
  Method section; it can only make the successor form look better than it is.

Evidence bundle: <https://static.tspsolver.com/evidences/softassign-sinkhorn/>. It carries the
probe, `BAR.md`, `run-evidence.sh`, the raw `results.txt` with the command behind every row,
and `manifest.json`.
