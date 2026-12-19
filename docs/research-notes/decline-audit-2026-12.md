# Decline audit, 2026-12

Point-in-time audit of the 21 `declined` candidates in
[`algorithm-candidates.md`](../algorithm-candidates.md) at commit `b4bb0735` (2026-12-19),
after the `alns` session (#984). The audit checks whether the research workshop is rejecting
viable mechanisms because of noise or missing measurements, or filtering out duplicates,
non-novel wrappers, and measured failures.

## Method

Each declined row was read against its row in `algorithm-candidates.md`, its research note in
this directory where one exists, and the relevant lessons. Each decline has one primary cause
and optional secondary flags:

- **Duplicate / option:** the mechanism already ships, reduces to an existing solver or
  operator, or is an improvement that belongs as an option inside a shipped solver (lessons 16
  and 34).
- **Measured / analytical failure:** the prototype failed its bar or lost to an existing solver
  or control, or the analysis showed the mechanism is dominated by an existing solver.
- **External limit / scope:** dependency, license, runtime, distribution, or policy boundary.
- **Noisy / unresolved:** the evidence depends on unresolved measurements or noise.

The counts use the primary cause. Secondary flags are recorded per candidate.

## Counts

| primary cause | count | ids |
| --- | ---: | --- |
| Duplicate / option | 8 | `alns`, `stem-and-cycle`, `chained-lk`, `multilevel-tsp`, `space-time-elastic-band`, `astar-1tree`, `dynasearch`, `ils-double-bridge` |
| Measured / analytical failure | 10 | `polar-sweep`, `assignment-bnb`, `ida-star`, `branch-bound-hpath`, `discrete-morse-saddle`, `assignment-neighborhood`, `balas-simonetti-dp`, `karp-partitioning`, `cross-entropy`, `spectral-fiedler` |
| External limit / scope | 3 | `llm-end-to-end`, `concorde`, `lkh-3` |

**18 of 21** declines are duplicate/option or measured/analytical failure. **3 of 21** are
external or policy limits, not algorithm verdicts. **0 of 21** have a primary noisy/unresolved
cause.

## Per-candidate audit

| id | primary cause | decisive reason | secondary / quality note |
| --- | --- | --- | --- |
| `alns` | duplicate / option | Single `string+regret-2` matched or beat the full portfolio by mean 3/3; the gain belongs inside `ruin_recreate` (lesson 16). | Secondary noise/unresolved: median outlier, missing exact shipped comparator and dominant-pair cells. Verifier caught comparator fidelity and tie-reward deviations. |
| `stem-and-cycle` | duplicate / option | The win was against buggy `lk_pass`, not a fair `lk`; the improvement belongs in `lk`/`improve-lk` (lessons 16, 18). | B3 `improve-lk` control unrun. Honest revisit condition owned by `improve-lk`. |
| `chained-lk` | duplicate / option | B1 ships as `lk`; B2 lost to the uniform double-bridge null 6/6 and to `vns`/`gls` on `dsj1000`; B3 is an `lk` option. | Secondary equal-epoch rather than equal-wall and untested `(T > 0, uniform)` cell. Earlier 3-vs-5 seed label error was caught and repaired. |
| `multilevel-tsp` | duplicate / option | Prototype was `greedy_edge` stopped K edges early plus an exact tail join and one 2opt pass, not multilevel; margins were inside K-sweep noise (lessons 16, 34). | True per-level B5 was not built. Strong reviewer catch. |
| `space-time-elastic-band` | duplicate / option | Only concrete move is Or-1, a subset of `or_opt`; force ranking was a no-op; the elastic band/net builder is covered by `som`/`fourier`/`softassign`. | Measured losses to `or_opt` 3/4, `2opt` 4/4, and random-selection null 4/4. |
| `astar-1tree` | duplicate / option | Analytical rejection: exact slot is covered by `branch_bound`/`bhk`; 1-tree insight overlaps `held-karp-bound`; per-node tuning and forced-edge handling are brittle. | No prototype. Minimal note added in this audit pass. |
| `dynasearch` | duplicate / option | No quality over corrected 2-opt; the apparent win came from the `two_opt` closing-edge bug. Fix is issue #852, not a new solver (lesson 18). | Good review catch. |
| `ils-double-bridge` | duplicate / option | Already ships as `lk`; `lk --max-depth=1` is 2opt+ILS, and the `lk` explainer already animates the kick (lesson 15). | None. |
| `polar-sweep` | measured failure | `berlin52` +92%, `a280` +298%, `dsj1000` +543%; loses `sfc` 12/12; banded variant also fails. | Repeats the `spectral-fiedler` radial-sweep lesson. |
| `assignment-bnb` | measured failure | Eastman prototype loses `branch_bound`/`bhk` (0/3 `upto24`, `gr17` timeout); O(n^3) Hungarian per child (lessons 28, 29). | Tuned Carpaneto-Toth B2 unbuilt; logged as revisit condition. Candid about what the evidence does not show. |
| `ida-star` | measured failure | Loses to equal-bound DFBnB and `bhk`; two timeouts; contour variant loses 2/2 (lessons 27, 30). | High quality, clean equal-bound control. |
| `branch-bound-hpath` | measured failure | Tighter bound gives 2.3x-3.3x fewer nodes but 2.7x-9.9x slower wall time. | Upgrade inside `branch_bound` (lessons 16, 28). |
| `discrete-morse-saddle` | measured failure | Under 0.5% over `2opt`; loses double-bridge null 4/4; uniform random uphill beats minimal-uphill 4/4. | Issue never defined saddle detection; tabu control was vacuous, noted in the note, but other falsifiers are decisive (lesson 25). |
| `assignment-neighborhood` | measured failure | Canonical and rectangular assign lose `or_opt`/`2opt` 4/4; the only passing AP+2opt kick is dominated by `vns` 4/4 (lessons 22, 23). | Reviewer caught and fixed the both-directions-free anchor bug before measurement. AP kick is tracked separately as `ap-kick-ils`. |
| `balas-simonetti-dp` | measured failure | Window DP was flat over radii 14-20 (0.03%-0.05% on `vns`); stride-1 gave 0.4%-1.8% at 7x-9x runtime, not worth it at `popmusic` budget (lesson 19). | Bitmask-band machinery never built because the ceiling was flat. |
| `karp-partitioning` | measured failure | Loses `nn` on `a280`; beats `popmusic` 1/4; measured O(n^2), not O(n log n); `pipeline(karp,2opt)` splits 3-3 with `pipeline(nn,2opt)`. | Premise correction and revisit condition recorded. |
| `cross-entropy` | measured failure | Dense and candidate-list prototypes lose to `nn` on three instances; real complexity is `O(epochs * N * n^2)`; 2opt hybrids dominated. | Persistent distance term turns the rescue into `aco` (lesson 16). |
| `spectral-fiedler` | measured failure | Dense probe +68% vs `nn` +19% on `berlin52`, +367% vs +22% on `a280`, worse at larger n; works only on thin annuli. | Polar readout repeats `polar-sweep`; reusable eigensolver findings preserved. |
| `llm-end-to-end` | external limit | Proprietary LLM API, expensive, slow, non-reproducible, poor TSP quality. | ViTSP decomposition is a separate candidate. |
| `concorde` | external limit | External C code, license/distribution constraints, not pure Rust. | Policy/dependency. |
| `lkh-3` | external limit | External C plus license terms; `lk` is the pure-Rust representative. | Policy/dependency. |

## Review quality

Strong catches in the record:

- `dynasearch` exposed a real `two_opt` closing-edge bug rather than accepting a win over a
  broken baseline.
- `stem-and-cycle` caught that `lk_pass` was structurally weak and rejected a win against a
  bug.
- `multilevel-tsp` caught that the prototype was `greedy_edge` plus a tail join, not
  multilevel.
- `assignment-neighborhood` caught the unanchored assignment relaxation before trusting it.
- `alns` verification caught comparator fidelity, tie-reward deviation, and the seed-level
  reversal hidden by medians.
- `chained-lk` verification caught a mislabeled seed count and repaired the bundle before the
  verdict.

Process observations:

1. **No decline rests only on noise or an unresolved measurement.** The five candidates with a
   material secondary unresolved or noisy cell (`alns`, `stem-and-cycle`, `chained-lk`,
   `multilevel-tsp`, `assignment-bnb`) each have an independent duplicate, failure, or
   repo-fit reason and a recorded revisit condition. That is the healthy use of a decline with
   a revisit condition under lesson 32, not a missing measurement parked as a hold.
2. **Two candidates met their written numeric bars before being declined.** `alns` passed
   narrowly and was declined on the single-pair mean result and repo fit (lessons 16, 39, 40).
   `multilevel-tsp` met its written bar at K=12 and was declined because the prototype was not
   actually multilevel and its margins were inside K-sweep noise (lessons 16, 34, 37). Future
   bars should pre-register the mean/per-seed, mechanism-fidelity, and "option inside existing
   solver" tests so the decision rule is visible before the prototype.
3. **The record filters novelty and value, not just speed.** Duplicate or non-novel mechanisms
   include `alns` (one operator pair), `stem-and-cycle` and `ils-double-bridge` (`lk`),
   `chained-lk` (`lk`), `multilevel-tsp` (`greedy_edge`), `space-time-elastic-band`
   (`or_opt`/`som`), `astar-1tree` (existing exact/1-tree), `dynasearch` (2-opt bug),
   `cross-entropy` (`aco`), and `polar-sweep`/`spectral-fiedler` (same radial sweep).
   Little-effect papers include `balas-simonetti-dp` (0.03%-0.05%), `discrete-morse-saddle`
   (under 0.5%), and ALNS adaptivity.
4. **External limits are not algorithm verdicts.** `llm-end-to-end`, `concorde`, and `lkh-3`
   were declined on dependency, license, runtime, or distribution constraints. Future audits
   should keep this bucket separate so the decline rate is not misread as algorithmic failure.
5. **Row-only declines were fixed during this audit.** `astar-1tree`, `llm-end-to-end`,
   `concorde`, and `lkh-3` had no dedicated research note. Minimal notes were added so the
   declined set follows the README convention that every declined algorithm keeps a durable
   note.

## Sources

- [`docs/algorithm-candidates.md`](../algorithm-candidates.md) declined table at `b4bb0735`.
- Per-algorithm research notes in `docs/research-notes/`, especially `alns.md`,
  `stem-and-cycle.md`, `chained-lk.md`, `multilevel-tsp.md`, `polar-sweep.md`,
  `assignment-bnb.md`, `ida-star.md`, `discrete-morse-saddle.md`, `assignment-neighborhood.md`,
  `balas-simonetti-dp.md`, `karp-partitioning.md`, `dynasearch.md`, `cross-entropy.md`, and
  `spectral-fiedler.md`, plus the minimal notes added during the audit for `astar-1tree`,
  `llm-end-to-end`, `concorde`, and `lkh-3`.
- [`docs/research-notes/lessons.md`](lessons.md), lessons 15-40.
