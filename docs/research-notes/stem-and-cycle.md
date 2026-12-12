# Stem-and-cycle

Issue: [#897](https://github.com/timgluz/teeline/issues/897). Status: declined.

## What was proposed

Stem-and-cycle (S&C) ejection-chain local search. A stem attached to a cycle coordinates
compound moves, and the candidate row claims the neighbourhood strictly contains the
Lin-Kernighan moves. The proposed first step was the preliminary SEC variant (P-SEC), reusing
`CandidateList`, dense positions, and the `lk` double-bridge loop, plus the simple tabu
guidance from Rego 1998.

The literature audit corrected three claims before the prototype:

- "Strictly contains LK" is theoretical. Funke, Grünert and Irnich (2005) prove it for
  single-alternating-cycle moves with disjoint added and deleted edges, but heuristic P-SEC
  does not explore all of S&C while LK backtracks under positive-gain pruning. Neither
  heuristic move set strictly contains the other.
- Rego (1998) tested both P-SEC and F-SEC on 67 TSPLIB instances. The F-SEC quality relied on
  two-level trees and 12-quadrant plus Delaunay candidate lists, and still trailed LKH on
  `dsj1000` (1.10% vs 0.035% in Punnen and Kabadi 2002).
- Gamboa, Rego and Glover (2006) compared a P-SEC variant against classical and chained LK
  implementations with two-level trees and 12-quadrant plus Delaunay candidates. That is not
  a like-for-like comparison with a flat-array Rust solver.
- The second review added the independent DIMACS Challenge check. Johnson and McGeoch (2002)
  found `SCLK-B` close to basic `LK-JM` in quality but not better in win rate and 4x to 1300x
  slower; single-trial `LKH-1` (`Helsgaun.d`) beat `SCLK-B.d` on 66 of 73 shared instances.
  Rego and Glover (2010) is the journal version of Glover and Rego (2006, 4OR), not an
  independent replication.

## Acceptance bar

Written by the scout before the prototype, calibrated to the `local` family and the existing
`lk` sibling (lessons 8, 14, 21, 23, 24, 25).

- **Baselines:** published `2opt` as the floor, `lk --n_nearest 10` and `16` as the primary
  sibling, standalone `lk_pass` (`lk --epochs 0`) as the operator control, and `vns`/`gls` as
  reference ceilings. Do not benchmark only against the unflagged CLI `lk`, which runs at
  `n_nearest = 3`.
- **Instances:** `berlin52` (optimum 7,542), `kroA100` (21,282), `a280` (2,579), `dsj1000`
  (18,659,688); EXPLICIT checks `gr17` (2,085) and `gr120` (6,942); degenerate cases
  `n = 0..7`, duplicate coordinates, collinear points, an all-zero EXPLICIT matrix, huge
  sparse city IDs, and an invalid `init_tour`.
- **Quality:** tie 7,542 on `berlin52` and strictly beat equal-width `lk` on at least 2 of 3
  unsaturated core instances (`kroA100`, `a280`, `dsj1000`). Standalone P-SEC must beat
  standalone `lk_pass` at equal `n_nearest` on at least 2 of those. Five-seed medians for
  stochastic arms.
- **Runtime and determinism:** 300 s local budget, target at most 60 s median on `dsj1000`;
  bit-identical fixed-seed runs; valid Hamiltonian tours and finite costs.
- **Falsifiers:** (a) standalone P-SEC fails to beat standalone `lk_pass` on at least 2 of the
  unsaturated instances; (b) ILS P-SEC fails to beat equal-width `lk` at equal wall or times
  out on `dsj1000`; (c) an isolated `improve-lk` control matches or beats P-SEC at equal wall.
- **Timeout policy:** every run after the initial B4 sweep was wrapped in a hard timeout sized
  from the bar, with the command and exit status recorded (lesson 30).

## Research tree

Root `R0`: does P-SEC clear the `local` bar and earn a new `Solvers` variant, or does fixing
`lk` capture the same gain without a new solver?

| id | parent | hypothesis | cheapest falsifier | status | evidence |
| --- | --- | --- | --- | --- | --- |
| `B4` | `R0` | Minimal standalone P-SEC with dense positions and candidate lists beats `lk_pass` from `nn` at equal `n_nearest`. | Run `nn -> P-SEC` against `nn -> lk_pass` at `k = 10, 16` on the four core instances. | `settled` | P-SEC beats `lk_pass` 6/6 and beats standalone `lk_pass` by 7.16% / 7.67% / 12.6% on `kroA100` / `a280` / `dsj1000`. The win is against a structurally weak `lk_pass`; see the review findings. |
| `B1` | `B4` | Wrapping P-SEC in the `lk` double-bridge loop and Gamboa-style re-routing beats equal-width `lk` on 3/4 and stays under 60 s on `dsj1000`. | Five-seed equal-wall comparison against `lk --n_nearest 10/16`. | `settled` | P-SEC-ILS adds about 0.17% on `dsj1000` and almost nothing elsewhere, so the S&C neighbourhood, not the kick, produces the gain (lesson 23). It ties `berlin52`, beats equal-width `lk` on all three unsaturated instances, and loses to `vns` on `a280` and `dsj1000`. |
| `B2` | `B1` | Full F-SEC with outer tabu, two-level trees, and Delaunay candidates closes the remaining gap. | Cost check against the already-shipped `vns` and `tabu`. | `analytical-prune` | Deferred on cost, not refuted. It is the heavier superset of P-SEC, and the candidate row itself says to start with P-SEC. |
| `B3` | `R0` | Fixing `lk` (higher `n_nearest`, Regime B both-orientation breaks, relaxed gain, or-opt) matches or beats P-SEC inside the existing solver. | Run the three B3 arms at equal per-seed wall against P-SEC at a pre-declared depth. | `unexplored` | The control was not built. Equal-width shipped `lk` is the weak sibling, not the control (lesson 18), so it cannot stand in for B3. This is the decline reason and the revisit condition. |

## Evidence

### Method

- Throwaway Rust crate at `/tmp/opencode/research/stem-and-cycle/proto/`, depending on the
  repo `teeline` crate by path. Repo HEAD `590971cb`. No production code and no repo edits.
  Evidence bundle:
  <https://static.tspsolver.com/evidences/stem-and-cycle/INDEX.md>.
- The baselines (`nn`, `2opt`, `lk`, `vns`, `gls`) are the real library `solve` entry points
  called in process with CLI-equivalent options. `lk` is seeded with the `nn` tour.
- P-SEC uses dense positions, a brute-force k-nearest candidate list (`k = 10, 16`), depth
  `L` in {10, 25, 50}, cycle- and stem-ejection moves, two trial moves per level, an
  edge-keyed legitimacy vector, greedy best-gain selection, and commit only at chain end.
- The prototype is not F-SEC: no two-level tree, no outer tabu, no Delaunay or quadrant
  candidate augmentation. The production version would use the repo `CandidateList`.
- Every run after the initial B4 sweep was wrapped in a shell timeout and the exit status was
  recorded. Rows that did not finish inside the cap are marked as not run or as a timeout.

### B4 operator probe

Single deterministic pass from `nn`, best of `L = 10, 25, 50`:

| instance | `lk_pass` k=10 | P-SEC k=10 | `lk_pass` k=16 | P-SEC k=16 |
| --- | --- | --- | --- | --- |
| `berlin52` | 8,086 (+7.21%) | **7,542 (0.00%)** | 8,086 | **7,542 (0.00%)** |
| `kroA100` | 22,924 (+7.72%) | **21,282 (0.00%)** | 22,627 (+6.32%) | **21,282 (0.00%)** |
| `a280` | 2,816 (+9.19%) | **2,600 (0.81%)** | 2,850 (+10.51%) | **2,603 (0.93%)** |
| `dsj1000` | 21,547,200 (+15.47%) | **18,836,908 (0.95%)** | 21,441,962 (+14.91%) | **18,812,024 (0.82%)** |
| `gr17` | 2,181 (+4.60%) | **2,085 (0.00%)** | 2,090 (+0.24%) | **2,085 (0.00%)** |
| `gr120` | 7,624 (+9.82%) | **6,956 (0.20%)** | 7,632 (+9.94%) | **6,956 (0.20%)** |

The P-SEC column uses the best of three depths while the baseline has no selection. At fixed
`L = 25`, P-SEC still beats `lk --n_nearest 10` on all three unsaturated instances (`kroA100`
0.00%, `a280` 1.01%, `dsj1000` 0.95%). At fixed `L = 10`, `dsj1000` is 1.88% and loses to
`lk-10`'s 1.58%.

P-SEC is a weak polish step. From a `2opt` tour it is worse than from `nn` on `a280` (3.72%
vs 1.01%) and `dsj1000` (2.26% vs 0.95%), so the default should auto-seed from `nn` rather
than advertise `pipeline(2opt, sec)`.

### Reference ceiling

Five-seed medians on this machine:

| instance | `lk-10` | `lk-16` | P-SEC standalone | P-SEC-ILS | `vns` | `gls` |
| --- | --- | --- | --- | --- | --- | --- |
| `berlin52` | 7,542 | 7,542 | 7,542 | 7,542 | 7,542 | 7,542 |
| `kroA100` | 21,353 (+0.33%) | 21,296 (+0.07%) | **21,282 (0.00%)** | 21,282 | 21,282 | 21,320 |
| `a280` | 2,653 (+2.87%) | 2,659 (+3.10%) | 2,600 (+0.81%) | 2,600 | **2,586 (+0.27%)** | 2,627 |
| `dsj1000` | 18,953,908 (+1.58%) | not run | 18,836,908 (+0.95%) | 18,804,468 (+0.78%) | **18,773,212 (+0.61%)** | 19,582,412 |

`lk --n_nearest 10` reproduces the candidate row's `improve-lk` figure on `kroA100`
(21,353). `vns` is a reference ceiling, not part of the written bar. It is a `meta` solver;
standalone P-SEC is a deterministic `local` solver.

### Evidence gaps

The review found that the saved logs do not all come from the saved code. `main.rs` was
modified after `b4.log` and `refs.log` were written, and `b4geo` calls the same loader as
`b4`, so it cannot have fixed the distance semantics. The older loader used EUC_2D for
`dsj1000`, whose published `2opt` row is 20,529,572 rather than the log's 20,529,072; the
500-unit shift is about 1000 edges times 0.5, consistent with EUC rounding instead of
CEIL_2D. The corrected `gr17` and `gr120` rows are in `RESULTS.md` but have no raw log; both
are EXPLICIT, not GEO. The B1 `dsj1000` row has no raw file. These gaps do not reverse the
direction of the quality comparison, but they must be closed before an accept.

Other gaps:

- P-SEC ran at depth 10, 25, or 50 while `lk` ran at `max_depth 5`. The comparison had equal
  width, not equal depth.
- The B4 table selects the best of three depths while the baseline gets no selection
  (lesson 23).
- Equal wall was not enforced. `lk` had more wall time on `kroA100` and `dsj1000`; P-SEC had
  about 1.7 times more on `a280`.
- The B1 `dsj1000` arm used a 60 s per-seed wall-clock stop, which makes seeded runs depend on
  machine load. A plan should use an epoch cap for reproducibility.
- Determinism was checked on `berlin52` and `kroA100` only. The code has no RNG and its
  `HashSet` is membership-only, so the descent is deterministic by construction, but `a280`
  and `dsj1000` should be added.
- The 941.8 s `lk-10` row is a five-seed batch total, not a per-seed timeout. `lk-16` on
  `dsj1000` is correctly not run, but the reason should be a per-seed budget, not the batch
  total (lessons 26, 27).
- The evidence bundle includes `regenerate.sh`, which reruns the current binary with an
  explicit timeout on every command. The committed logs are kept as the historical record,
  not silently replaced.
- The prototype is a greedy, non-backtracking variant. It picks one best-gain ejection per
  level, restarts from the root on every improvement, and allocates two `n`-vectors per
  recursion level. It is not full P-SEC with re-routing, backtracking, or tabu, so its
  quality is a preliminary reading rather than the full P-SEC result.

## Decision and reasons

**Declined** under the simplified decision rule. The initial consensus was hold (2 of 3:
scout `hold`, reviewer `hold`, prototyper `decline`), but the only remaining uncertainty was
the internal B3 `improve-lk` control. That is a measurement, not an external dependency or a
technical decision, so the session declines now and records the B3 comparison as the revisit
condition rather than parking the candidate (lesson 32). The candidate row state is `declined`.

Reasons:

1. P-SEC clears the written bar. It ties `berlin52`, beats equal-width `lk` on all three
   unsaturated core instances, beats `lk_pass` 6/6, is deterministic, and reaches 0.95% on
   `dsj1000` in about 25 s with plain arrays at `L = 25`. The operator separation is clean:
   the ILS kick adds about 0.17%, so the S&C neighbourhood is doing the work (lesson 23).
2. The `lk` baseline is structurally weak. `src/tsp/lin_kernighan.rs` uses Regime A only
   (`t_break = next[t_next]`), and an invalid first close abandons the whole `(t1, t2)`
   search. `lk_pass` is worse than `2opt` on all four core instances (8,086 vs 7,842; 22,924
   vs 21,946; 2,816 vs 2,756; 21,547,200 vs 20,529,572). The win is against a bug, not a
   fair sibling (lesson 18).
3. The cheap B3 `improve-lk` control was not run. Equal-width shipped `lk` is not that
   control: it still uses Regime A, strict positive-gain pruning, and no or-opt. Accepting now
   risks proving only that a new solver beats a known weakness, when fixing that weakness may
   capture the gain without a new `Solvers` variant (lesson 16).
4. The prototyper's decline on `vns` dominance is rejected. `vns` is not in the written bar or
   the candidate-row gate, and it is a stochastic `meta` solver next to a deterministic
   `local` one. Its numbers stay as a ceiling reading only (lessons 21, 24).
5. The evidence has reproducibility gaps: saved logs from an older binary, a distance-metric
   error on `dsj1000`, missing raw logs for the corrected EXPLICIT rows, best-of-depth
   selection, and an unequal-wall comparison. These are fixable, but they block an accept.
6. The teaching value is real, and the academic record is not worthless. But a medium
   educational payoff and a distinct reference structure do not justify a new solver while the
   only positive comparison is against a structurally weak `lk`. The candidate is declined
   with a revisit condition, not because the idea is disproved.
7. The second review found the academic record weaker than the row implies. The independent
   DIMACS evaluation did not show an advantage over basic LK, the 70% claim compares against
   pre-LKH-2/3 LK variants, and no reference C/C++ code was released. This supports decline
   now, with a revisit condition, and keeps the bar on a repaired `lk` rather than on the
   literature.

## Reusable findings

- P-SEC is implementable with flat arrays, dense positions, and a candidate list. The
  two-level tree is an optimisation, not a requirement at `n = 1000`: the prototype reaches
  about 25 s at `L = 25` and 0.95% on `dsj1000`.
- The shipped `lk_pass` is not a fair equal-sibling baseline. `find_lk_chain` uses
  `t_break = next[t_next]` for both `t2 = next[t1]` and `t2 = prev[t1]`; for the `next`
  orientation the depth-1 close creates a disconnected subtour and the chain is discarded.
  Using `prev[t_next]` for that orientation and continuing the DFS is the first thing the
  `improve-lk` control must fix.
- P-SEC makes a poor polish step. Starting from `2opt` is worse than starting from `nn` on
  `a280` and `dsj1000`; the search benefits from a long improvement trajectory.
- Candidate-list tie-breaking differs at the k boundary on CEIL_2D and EXPLICIT instances.
  The production version must use the repo `CandidateList`, not an exact-distance copy.
- The literature's "strictly contains LK" and "beats all LK implementations" claims are
  theoretical or use two-level trees and Delaunay candidates. They do not transfer directly
  to a flat-array Rust solver.

## Second review: educational and academic

A second independent review (Gemini Hydrogen) looked at educational value and academic
quality. It recommended keeping the initial hold and tightening the unblock; the session then
converted the decision to decline under the hold rule. This was the first application of the
new `algorithm-education-reviewer` role.

- **Explainer verdict:** `explainer-later`.
- **Novelty verdict:** `marginal`. The reference structure is distinct, but the candidate
  lists, two-level tree, and outer tabu are borrowed, and independent adoption is near zero.

**Educational value: medium.** The real lesson is the stem-and-cycle reference structure:
a connected unicyclic graph with a degree-3 root and two trial closures at every depth. It is
distinct from the existing `two-opt`, `three-opt`, `or-opt`, `eax`, and `popmusic` explainers,
but the visual payoff is medium because it sits close to the single-tour edge-exchange
family. The best concept is "The Lollipop Walk": leave tour space into a cycle-plus-stem,
walk the tip, and close two trial tours at each level. The explainer is deferred until B3
resolves. If S&C is declined, do not add an `EXPLAINER_SOLVERS` page; the higher priority is
fixing `teeline-web/src/explainers/lk.tsx`, which currently animates plain 2-opt and
double-bridge ILS rather than LK alternating paths.

**Academic quality: 6.0/10 overall, 4.0/10 empirical.** Upvotes: peer-reviewed venues, a
formal containment theorem for unpruned single-alternating-cycle moves, a unified local-search
abstraction, and a deterministic core. Downvotes, ranked:

1. The independent DIMACS Challenge evaluation did not show an advantage over basic LK, and
   single-trial `LKH-1` beat the authors' `SCLK-B` on 66 of 73 shared instances.
2. The 67-TSPLIB and 70% claims compare against pre-LKH-2/3 LK variants, are partly paywalled,
   and have no open-source reference code.
3. The "strictly contains LK" theorem is about unpruned move classes, not about the heuristic
   either implementation actually explores.
4. Adoption outside the inventing group is near zero; practice standardized on LKH-3,
   Concorde, and EAX.
5. Reversal-heavy moves force either `Theta(n)` cost or a complex two-level tree.
6. Quality is sensitive to depth, candidate lists, re-routing limits, and seed choice. The
   prototype is worse from `2opt` than from `nn` on `a280` and `dsj1000`.
7. Rego and Glover (2010) duplicates Glover and Rego (2006, 4OR), and the P-SEC/F-SEC
   terminology obscures a straightforward unicyclic graph rule.

The bottom line is that the literature alone does not justify a solver. Only a win over a
repaired `lk` in the B3 control does.

## Review trail

- **Scout:** recommended `prototype` (B4 then B1, with B3 as the control); final vote `hold`
  because B3 was skipped and the P-SEC win is against a weak `lk`.
- **Prototyper:** `decline`, on `vns` dominance and implementation cost. Dissent recorded.
- **Reviewer:** `hold`, with the `lk` structural weakness, the missing B3 control, the
  saved-log mismatch, and the best-of-depth selection as the decisive findings.
- **Education reviewer (Gemini Hydrogen):** advisory `hold`; explainer `explainer-later`,
  novelty `marginal`; educational value medium, academic 6.0/10 overall and 4.0/10 empirical;
  recommended fixing `lk.tsx` before any S&C explainer.
- **Initial consensus:** `hold` (2 of 3). Converted to `decline` under lesson 32 because the
  only remaining uncertainty was an internal measurement, not an external blocker. No Fable
  adjudication was needed.
- **Issue:** [#897](https://github.com/timgluz/teeline/issues/897).

## Revisit condition

This is a revisit condition, not a hold. Run the B3 `improve-lk` control before re-measuring
P-SEC. All arms use `n_nearest = 10`, start from `nn`, and compare against P-SEC at a
pre-declared `L = 25`:

1. Zero code: `lk --epochs 0 --max_depth 10` and `--max_depth 25`, plus the ILS variants at
   those depths.
2. Fixed `lk_pass`: use `prev[t_next]` when `t2 = next[t1]` and `next[t_next]` for the
   other orientation, continue the DFS after an invalid close, or try both orientations;
   measure at depth 5 and at matched depth.
3. `improve-lk`: add or-opt to `lk`'s local search.

Use five seeds and equal per-seed wall for the ILS arms. On at least 2 of 3 unsaturated
instances (`kroA100`, `a280`, `dsj1000`):

- **Reopen as `accepted`:** P-SEC strictly beats the best B3 arm, `berlin52` still ties, and
  the EXPLICIT checks are clean in a saved raw log. Then accept as a deterministic `local`
  solver with `n_nearest` and `max_depth`, defaulting to `L = 25` and auto-seeding from `nn`.
- **Keep `declined`:** the best B3 arm matches or beats P-SEC. Then the original gate is
  answered by fixing `lk`; keep `stem-and-cycle` declined and promote `improve-lk`.

Regardless of the B3 outcome, rerun `b4` with the final binary and save every raw log, use the
correct distance semantics (`CEIL_2D` for `dsj1000`, EXPLICIT for `gr17` and `gr120`), record
determinism on `a280` and `dsj1000`, and replace the B1 wall-clock stop with an epoch cap.
