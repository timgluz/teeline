# Softassign / Sinkhorn relaxation

Issue: none (the candidate lived only in `docs/algorithm-candidates.md`). Status: accepted for
the successor form only. Plan: [`plans/softassign-sinkhorn.md`](plans/softassign-sinkhorn.md).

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

Nothing in the repo relaxes permutations continuously. The family is new.

## Acceptance bar

The bar written before the probe was competitive: beat `popmusic` on three of four core
instances at equal or better wall clock. It was **rejected during review**, and the rejection
was right. `popmusic` is a competitive deterministic metaheuristic; the repo ships
education-oriented solvers whose documented role is teaching, not competing. `gsa` carries
the note "Education-oriented implementation; known to produce very large gaps", and `fourier`
ships at +13.4% over the optimum on `berlin52`. A new family earns an ADR, a process gate, not
a competitive-quality gate.

The governing bar, applied to every member of the family:

- valid tours, deterministic, no external dependencies;
- beats `nn` on at least three of four core instances;
- lands inside the 5%-35% band the continuous/mean-field relaxation family is expected to
  produce;
- has a mechanism the repo does not already teach, worth an explainer;
- runs inside the 300 s meta budget on `dsj1000`.

## Research tree

| id | parent | hypothesis | cheapest falsifier | status | evidence |
| --- | --- | --- | --- | --- | --- |
| R0 | - | softassign earns a solver slot in a new `relaxation` family | measure both forms against the family bar | settled | successor accepted, position declined |
| B1 | R0 | the exact assignment optimum plus patching is a strong constructor | run Hungarian and patch | `settled` | the reference point, not the solver; 12.6%-19.4% gaps |
| B2 | R0 | the Sinkhorn relaxation matches or beats its exact assignment counterpart | measure both on the same matrix | `settled` | matches on `berlin52`, differs elsewhere, same band |
| B3 | R0 | the annealing schedule is the variable that matters | sweep 5 schedules from 6 to 320 sweeps | `settled` | `(16,20)` is the best default; all schedules stay in band |
| B4 | R0 | the relaxation is a useful seed for a local search | polish both the relaxation tour and `nn` with the same 2-opt | `settled` | wins 1 of 4 as a seed, so the solver does not ship a polish |
| B5 | R0 | the published position-encoded form does better | implement it and measure the same four instances | `prototype-prune` | raw output unusable on 3 of 4 |
| B6 | R0 | the assignment optimum works as a benchmark gap bound | compare it with the published optimum | `analytical-prune` | 79% to 94% of the optimum, weaker than the `held-karp-bound` candidate |
| B7 | R0 | it opens EXPLICIT-matrix instances that other solvers cannot take | check the data requirement | `analytical-prune` | needs no coordinates, and neither does `nn` or `2opt`; no quality effect |

B4 is why the family is a solver and not a pipeline stage: as a seed it wins one instance, so
a polish would be tuning, not algorithm.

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
  subtours. Only the reconnection a successor array can express is tried, so this is weaker
  than a patcher that can also reverse a segment. It biases the result upward and is disclosed
  in the explainer.
- **Position form:** mean field of the tour energy
  `sum_i sum_x sum_y d(x,y) v[x][i] v[y][i+1]`, evaluated as one dense product per sweep,
  sigmoid by annealed sharpness, 5 Sinkhorn iterations per sweep, exact rounding by Hungarian.
- **Diagnostic stage:** full-scan 2-opt including the closing edge, applied separately to the
  `nn` tour and the relaxation tour to compare them as seeds. The solver output is the raw
  tour, not the polished one.
- **Self-loop exclusion:** the successor cost matrix carries a `1e9` diagonal penalty. Without
  it the relaxation returns the identity permutation with cost zero. The implementation excludes
  self-loops from the Sinkhorn normalization instead of carrying the fixed penalty, which can
  become cheaper than a real edge on very large coordinates; the measured tours are unchanged.

## Evidence

### Family calibration

Gap over the published optimum. `fourier` and `gsa` are the shipped education-oriented
solvers that set the precedent.

| solver | berlin52 | kroA100 | a280 | dsj1000 |
| --- | --- | --- | --- | --- |
| `nn` | 19.1% | 30.7% | 22.4% | 32.0% |
| `fourier` | 13.4% | - | - | - |
| **softassign successor** | **16.3%** | **12.6%** | **19.4%** | **16.5%** |
| `popmusic` | 7.4% | 10.4% | 18.8% | 25.3% |
| `pso` | 6.4% | 9.2% | 12.8% | 8.6% |
| `fpa` | 4.5% | 5.2% | 11.2% | 8.8% |
| `gsa` | 1.0% | 6.1% | 7.9% | 9.0% |
| `2opt` | 4.0% | 3.1% | 6.9% | 10.0% |
| `gls` | 0.0% | 0.2% | 1.9% | 4.9% |

The successor form beats `nn` on all four and sits inside the 5%-35% band. It is the weakest
non-`nn` solver on every instance. That is the cost of the family, it is stated in the ADR,
and the catalogue row carries the same disclaimer.

Correction (2026-12-12): the berlin52 cell was first written as 13.7%. The measured cost is
8,775 against the 7,542 optimum, which is 16.3%. The decision, the band, and the weakest-solver
claim are unchanged; the implementation plan and the catalogue row carry the corrected figure.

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

`(16,20)` is the default: best on three instances. `a280` shows what under-convergence costs,
3819 and 3922 at short schedules, because the matrix is still far from doubly stochastic when
it is rounded.

### Successor form, as a seed for 2-opt

| instance | `2opt` from `nn` | (1,6) | (2,8) | (4,10) | (8,14) | (16,20) |
| --- | --- | --- | --- | --- | --- | --- |
| berlin52 | **7842** | 8501 | 8067 | 8253 | 8234 | 8398 |
| kroA100 | **21946** | 23038 | 23069 | 22725 | 23580 | 22907 |
| a280 | **2756** | 2869 | 2863 | 2817 | 2956 | 2867 |
| dsj1000 | 20529072 | - | - | **20317529** | 20606959 | 20641541 |

One instance wins, so no polish ships inside the solver.

### Published position form

Fixed schedule: 6 annealing steps, 8 sweeps each.

| instance | `nn` | raw | raw time | +2opt | `2opt` from `nn` |
| --- | --- | --- | --- | --- | --- |
| berlin52 | 8980 | 22205 | 0.02 s | 7776 | 7842 |
| kroA100 | 27807 | 191387 | 0.05 s | 23183 | 21946 |
| a280 | 3157 | **2808** | 0.94 s | 2772 | 2756 |
| dsj1000 | 24630960 | 557633555 | 51.48 s | 20795349 | 20529072 |

The raw tour is unusable on three of four, from 2.5x to 22.6x `nn`. `a280` is the outlier at
2808, better than `popmusic`. The same schedule, energy and rounding produce a near-`2opt`
tour on clustered `a280` and a 22x disaster on `dsj1000`, with no parameter that separates
them. That fragility is why the family ships only the successor form.

### Determinism

Measured, not inferred. Two runs per instance produce identical tour hashes:

| instance | AP + patch | sinkhorn + patch |
| --- | --- | --- |
| berlin52 | `6075b71fdba1035b` | `62eeade406608907` |
| kroA100 | `bcf67585aa294a93` | `9679612f86f0b025` |
| a280 | `6f90525622c1ec5f` | `a01fdf819ff00461` |
| dsj1000 | `bb1fc76039ff81e1` | `cc6cb9730794714b` |

The position form is deterministic too (`a280` hash `f39e98325026f03f` twice), but it is not
going to ship.

## Decision and reasons

**Accept the successor form** as a new `relaxation` family solver. It is deterministic, has no
dependencies, beats `nn` on four of four, lands at 12.6% to 19.4% above the optimum, runs in
8.5 s on `dsj1000`, and the mechanism is unlike anything the catalogue teaches.

**Decline the position form.** Its raw output is unusable on three of four, and the one good
case is not reproducible across instance families.

Conditions recorded for the implementation plan:

1. The ADR fixes the family bar at "beats `nn`, inside the 5%-35% band, deterministic" so the
   next relaxation candidate, including `held-karp-bound`, is judged the same way.
2. The solver is documented as education-oriented, with the same disclaimer as `gsa`.
3. The explainer teaches the Birkhoff polytope, Sinkhorn normalization, rounding to a cycle
   cover, and subtour patching, and states the patcher's single-reconnection, order-dependent
   limitation.
4. No 2-opt polish inside the solver.

## Reusable findings

- **A permutation relaxation must exclude the fixed point.** With self-loops allowed, the
  successor assignment "optimum" is the identity permutation with cost zero, and the patcher
  has nothing to merge. The first run reported an AP bound of 0 with 52 cycles on `berlin52`.
- **Greedy patching is order-dependent, so the exact assignment cover is not a strict ceiling
  for the patched tour.** On `berlin52` at `(1,6)`, `kroA100` and `dsj1000` a Sinkhorn cover
  patched better than the exact assignment cover.
- **The family bar belongs in the note, not in the reviewer's head.** The first bar was
  competitive, failed on the first pass, and only the review of `fourier` and `gsa` showed
  that the repo judges teaching solvers differently. A candidate's bar should be calibrated
  against the weakest shipped member of the category it would join.
- **The position form's quality is instance-dependent in a way nothing controls.** The same
  schedule produced 2808 on `a280` and 557633555 on `dsj1000`.
- **The assignment bound is weak on Euclidean instances.** 79% to 94% of the optimum.

## Review trail

First review: decline, under the competitive bar. Second review, after the bar was recalibrated
against `fourier` and `gsa`: **accept the successor form, accept the ADR, decline the position
form**. The second review verified every cell of the calibration table against
`bench/solvers.json` and the run log, and required the determinism measurement, the position
form numbers, the family-bar rewrite, and the education disclaimer that this note now carries.

Evidence bundle: <https://static.tspsolver.com/evidences/softassign-sinkhorn/>. It carries the
probe, `BAR.md`, `run-evidence.sh`, the raw `results.txt` with the command behind every row,
and `manifest.json`.
