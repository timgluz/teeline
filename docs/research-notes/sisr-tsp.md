# SISR-TSP

Status: implemented (2026-12-13). Candidate row: `sisr-tsp`, state `implemented`.
Implementation plan: [plans/sisr-tsp.md](plans/sisr-tsp.md).
No research issue was opened; the software-development workshop opens one from the plan.

## What was proposed

SISR for the one-route TSP case. Remove adjacent strings, reinsert the removed cities with
greedy insertion and a 1% blink rate, and accept with simulated annealing. The TSP case is the
degenerate SISR case: one route, no fleet minimization, no adaptive operator weights.

This session follows the 2026-12 scan, which ranked `stem-and-cycle` first and `sisr-tsp`
second. `stem-and-cycle` was declined on 2026-12-12, so SISR is the strongest remaining
new-mechanism candidate. The ruin-and-recreate family is absent from the catalogue, `meta` is
a live family, and the prototype is pure Rust with no new dependency, sidecar, or ADR.

## Question

Does a standalone one-route SISR solver (adjacent-string removal, greedy insertion with a 1%
blink rate, and simulated annealing acceptance) beat the `or_opt`/`popmusic` floor via its
distinctive ruin-and-blink mechanism, rather than via simulated annealing or a final
uncrossing polish, well enough to earn a Teeline `meta` catalogue slot and an explainer?

## Acceptance bar

Written by the scout on 2026-12-13, before any prototype, and calibrated to the `meta`
category against the Tier A runs (lessons 8, 14, 21, 24).

### Baselines

Published Tier A medians from `nn` auto-seed unless noted. These are context for the floor
and the ceiling; the equal-budget rule below is what the gate uses.

**Floor (pass/fail):**

| solver | berlin52 | kroA100 | a280 | dsj1000 |
| --- | ---: | ---: | ---: | ---: |
| `popmusic` | 8,098 (+7.37%, 0.036 s) | 23,498 (+10.41%, 0.069 s) | 3,064 (+18.81%, 0.151 s) | 23,391,160 (+25.35%, 0.500 s) |
| `or_opt` | 8,098 (+7.37%, 0.037 s) | 23,131 (+8.69%, 0.079 s) | 2,821 (+9.38%, 1.366 s) | 20,754,002 (+11.22%, 95.900 s) |

**Sibling references (context, not primary floor):**

| solver | berlin52 | kroA100 | a280 | dsj1000 |
| --- | ---: | ---: | ---: | ---: |
| `sa` | 8,183 (+8.50%, 0.170 s) | 24,269 (+14.04%, 0.271 s) | 3,444 (+33.54%, 0.695 s) | 50,002,124 (+167.96%, 2.318 s) |
| `2opt` post-#852 | 7,842 (+3.98%, 0.017 s) | 21,946 (+3.12%, 0.020 s) | 2,756 (+6.86%, 0.024 s) | 20,529,572 (+10.02%, 0.211 s) |
| `nn` | 8,980 (+19.07%) | 27,807 (+30.66%) | 3,157 (+22.41%) | 24,631,478 (+32.00%) |

**Ceiling (reporting only, not pass/fail; lesson 24):**

| solver | berlin52 | kroA100 | a280 | dsj1000 |
| --- | ---: | ---: | ---: | ---: |
| `vns` | 7,542 (0.00%, 0.801 s) | 21,282 (0.00%, 1.808 s) | 2,579 (0.00%, 6.182 s) | 18,792,288 (+0.71%, 36.796 s) |
| `eax` | 7,542 (0.00%, 2.973 s) | 21,282 (0.00%, 3.564 s) | 2,579 (0.00%, 6.030 s) | 18,660,188 (0.00%, 30.203 s) |
| `gls` | 7,542 (0.00%, 0.034 s) | 21,320 (+0.18%, 0.133 s) | 2,627 (+1.86%, 1.112 s) | 19,582,412 (+4.94%, 31.438 s) |

### Equal-budget rule

Every arm, including the baselines, runs under the same per-instance wall cap: `1.0 s`
berlin52, `2.0 s` kroA100, `6.0 s` a280, `30.0 s` dsj1000. The published medians above were
measured at each solver's own default budget, so they are context, not the pass/fail arm.
Re-run the baselines under the cap and use those medians for the gate.

`popmusic` converges well inside the cap. `or_opt` needs about `96 s` on dsj1000, so its
`30 s` run is truncated. Report both the truncated and the default median, and use the
truncated equal-cap median for the gate. A `120 s` dsj1000 sensitivity arm reports whether the
candidate is still improving when the cap is relaxed; it is not part of the gate.

### Quality

- **Competitive pass:** five-seed median SISR without a final uncrossing beats both
  `popmusic` and `or_opt` on at least 3 of 4 core instances at the equal per-seed cap, and
  beats both the uniform-random removal control and the greedy-accept control on at least
  2 of 4 core instances.
- **Teaching fallback (lesson 21):** if SISR does not clear `popmusic` on 3/4, it passes only
  if uncrossing-free SISR clearly beats `or_opt` and `sa` on at least 3 of 4 core instances at
  the equal cap, beats the uniform-random removal control on at least 2 of 4, and supports an
  explainer-worthy mechanism not already taught by the shipped explainers.
- **Ceiling:** report the percentage gap to `vns` and `eax`. Do not fail the candidate for
  trailing them.

### Runtime and hard timeout

- Family ceiling from `bench/budgets.json`: `meta` = `300 s`.
- Equal per-seed cap: `1.0 s` berlin52, `2.0 s` kroA100, `6.0 s` a280, `30.0 s` dsj1000.
- Hard shell timeout per single run: `timeout 10s` berlin52 and kroA100, `timeout 20s` a280,
  `timeout 60s` dsj1000. Log the exact command, wall time, and exit status for every run.
  Report an expired run as `timeout`, never as a skip or a slow result (lessons 27, 30).
- The production solver must terminate on a deterministic iteration or epoch cap, not a
  wall-clock stop (lesson 7). The prototype may calibrate a fixed iteration count to the cap,
  then keep it fixed across seeds and report the achieved wall time.

### Determinism and degenerate cases

- Repeated fixed-seed runs must return bit-identical tour sequences and finite costs on all
  four core instances, with no `NaN` and valid Hamiltonian cycles (lesson 7).
- Degenerate cases: `n = 0..7`, duplicate coordinates, collinear points, an all-zero
  `EXPLICIT` matrix, and an invalid `init_tour` (lessons 4 and 7).

### Falsifiers

1. Uncrossing-free SISR fails to clearly beat `or_opt` (or fails to beat `sa`) on at least
   3 of 4 core instances within the cap.
2. Uniform-random removal at equal removed-city count matches or beats adjacent-string
   removal on at least 2 of 4 core instances (the ruin rule is a no-op; lesson 25).
3. Greedy acceptance matches or beats SA acceptance on at least 3 of 4 core instances (the
   SA wrapper does no work).
4. SISR clears the floor only after appending a final uncrossing/2-opt pass, while
   `pipeline(SISR, 2opt)` ties or loses to `pipeline(nn, 2opt)` or
   `pipeline(SISR-rand, 2opt)` (the polish owns the gain; lessons 16 and 23).
5. dsj1000 hits the `60 s` shell timeout, or fixed-seed runs fail bit-identical determinism,
   or degenerate inputs crash or produce invalid tours.

### Mandatory null controls

1. **String-rule control:** adjacent-string removal versus uniform-random city removal at
   equal removed-city count per iteration and equal per-seed wall clock.
2. **Acceptance control:** SA acceptance versus greedy acceptance (`delta <= 0`) at equal
   per-seed wall clock.
3. **Uncrossing control:** SISR alone versus SISR followed by a final uncrossing/2-opt pass
   (`pipeline(SISR, 2opt)`), compared with `pipeline(nn, 2opt)` and
   `pipeline(SISR-rand, 2opt)`.
4. **Fixed-parameter control:** fix the string length cap `L_max`, blink rate `gamma = 0.01`,
   and scale-normalized SA temperatures `(T_0, T_f)` in advance. No best-of-sweep reporting
   (lesson 23).

## Research tree

Root `R0`: can standalone one-route SISR clear the `meta` floor via adjacent-string removal,
1% blinks, and SA acceptance without relying on a final uncrossing polish?

| id / parent | hypothesis | approach | expected quality (with source) | cost | cheapest falsifier | status | evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `B1` / `R0` | Single-string adjacent removal, 1% blink greedy insertion, and SA acceptance beat `or_opt` and `popmusic` from an `nn` seed without uncrossing. | Seed from `nn` (or `init_tour`). Each iteration removes one contiguous string of length `l ~ U[1, min(10, n-3)]` at a random start, shuffles the removed cities, and reinserts each at the lowest-delta edge with `gamma = 0.01` blink probability (fall back to the unblinked minimum if every edge blinks). Exponential SA cooling from `T_0 = 0.2 * (init_cost / n)` to `T_f = 0.002 * (init_cost / n)`; return `s_best`. | Uncertain against `or_opt` (8.69% to 11.22%) and `2opt` (3.12% to 10.02%). Christiaens and Vanden Berghe (2020) report about 0.17% median gap on CVRP; da Silva Junior et al. (2024, arXiv:2410.21274) report hybrid TSP gaps of 3.25% (kroA100) and 3.92% (a280) after uncrossing, and 4.17% / 7.95% before it. No standalone TSPLIB run. | Low: about 150 lines of throwaway Rust; `O(L_max * n)` per iteration, no new crate. | Five-seed prototype on the four core instances versus `or_opt`/`popmusic` and the three null controls (`B1-rand`, `B1-greedy`, `B1+2opt`). Kills `B1` if it fails the floor or loses to a null control. | `settled` | Prototype passed: B1 7,542 / 21,573 / 2,670 / 20,040,636, beats `B1-rand` and `B1-greedy` 4/4, and clears the floor without polish 4/4. The verifier reproduced the costs and determinism and recorded a discrepancy on the 30 s cap. The reviewer accepts with plan gates. |
| `B2` / `B1` | Adding a second spatially adjacent string or the Christiaens and Vanden Berghe (2020) split-string opens two separated tour gaps, letting cities cross between distant tour segments. | Only if `B1` clears the bar or fails specifically on single-gap locality while beating random removal. Sample one seed city, remove either a split-string (`alpha = 0.5`) or two strings from spatially close seeds via `CandidateList`, keep total removed count at most 10, and use the same blink and SA schedule. | Expected to improve over `B1` on larger or clustered instances (`a280`, `dsj1000`); still lacks explicit segment reversal, so unlikely to rival `vns` (0.00% to 0.71%). | Low incremental cost: about 50 extra lines on top of `B1`, reusing the repo `CandidateList`. | Head-to-head against `B1` and against uniform-random 2-string removal at equal total removed count and equal wall on `a280` and `dsj1000`. | `unexplored` | Deferred behind `B1` per the one-string scope. |
| `B3` / `R0` | Reproducing arXiv:2410.21274 (VS+SISR or GSA+SISR with 2 to 4 subtour partitions, 1 to n/2 removal, unblinked nearest-neighbour vacancy repair, and a final uncrossing loop) yields a competitive standalone TSP solver. | Wrap SISR feasibility repair and subtour string removal around an outer metaheuristic (SA, GSA, or VS) and apply a final 2-opt segment-uncrossing pass. | da Silva Junior et al. (2024), Table 6: best hybrid runs reach 4.17% before uncrossing and 3.25% after on kroA100, and 7.95% before / 3.92% after on a280, with about 34% average error reduction from uncrossing. | Medium-high: an outer population or vortex metaheuristic, subtour repair, and an uncrossing loop. | Analytical dominance check against shipped `2opt`, `gsa`, and `vns`. | `analytical-prune` | Even the best hybrid after uncrossing (3.25% kroA100, 3.92% a280) trails `vns` (0.00% on both) and barely compares with plain `2opt` (3.12% on kroA100 in 0.020 s, 6.86% on a280 in 0.024 s). The pre-uncrossing a280 gap (7.95%) shows the final pass already does substantial work owned by `2opt` (lessons 16 and 23). |
| `B4` / `R0` | Full ALNS or multi-operator ruin-and-recreate with adaptive operator weights and regret-k insertion beats `vns` or `gls`. | Add multiple destroy/repair operators, roulette-wheel adaptive weights, and regret-2/3 insertion priority queues. | Potentially stronger than single-operator SISR, but unmeasured on TSPLIB without local search. | High: multiple operators, weight schedules, and a large parameter surface. | Scope and lesson 1/10 check against `B1`. | `analytical-prune` | Out of scope per the handover and the 2026-12 scan. Adaptive weights and multi-operator ALNS violate lesson 10 before single-operator SISR proves the family payoff (lesson 1). Revisit only as a separate candidate if `B1` or `B2` establishes the family. |

## First branch to prototype

Prototype `B1` first, in throwaway Rust under `/tmp/opencode/research/sisr-tsp/`, depending on
`teeline` by path, with zero edits to `src/`.

### B1 fixed configuration

- Initial tour: `nn` unless `init_tour` is supplied.
- Ruin: one contiguous string per iteration, length `l` uniform in `1..=min(10, n-3)`, random
  start index. For `n <= 3`, return the tour unchanged.
- Recreate: shuffle the `l` removed cities, insert each greedily into the remaining cycle by
  minimum edge delta with `gamma = 0.01` blink probability. If every edge blinks, fall back to
  the unblinked minimum-delta insertion so feasibility always holds.
- Acceptance: SA acceptance (`delta <= 0` or `rand() < exp(-delta / T)`) with a
  scale-normalized exponential schedule `T_0 = 0.2 * (init_cost / n)` to
  `T_f = 0.002 * (init_cost / n)`, returning `s_best`.
- Budget: calibrate a fixed iteration count per instance to stay inside the equal per-seed
  cap, then keep it fixed across seeds. Wrap every run in the hard shell timeout above.

### Cheapest falsifier

Run five seeds on `{berlin52, kroA100, a280, dsj1000}` for `B1`, `B1-rand` (uniform-random
removal of `l` cities), `B1-greedy` (greedy accept only), and `B1+2opt` versus shipped
`2opt` (`pipeline(nn, 2opt)`).

Kill `B1` if any of the following holds:

1. It fails to beat `or_opt` (or `sa`) on at least 3 of 4 core instances within the cap.
2. `B1-rand` matches or beats `B1` on at least 2 of 4 core instances.
3. `B1-greedy` matches or beats `B1` on at least 3 of 4 core instances.
4. It loses to `or_opt`/`popmusic` on its own and only passes after `2opt`/uncrossing, while
   `B1+2opt` fails to beat `pipeline(nn, 2opt)` or `pipeline(B1-rand, 2opt)`.
5. dsj1000 times out, or fixed-seed runs fail bit-identical determinism, or degenerate checks
   fail.

Try `B2` only if `B1` beats `or_opt` and `popmusic` on at least 3 of 4, or clearly beats
`or_opt` and `sa` and beats `B1-rand`, or beats `B1-rand` cleanly yet stalls specifically on
distant cross-tour tangles. If `B1` loses to `B1-rand` or fails to beat `or_opt` within the
cap, do not tune knobs; prune `B1` and close with a decline.

## Prototype evidence (reported 2026-12-13, verification found a budget discrepancy)

Branch `B1` was prototyped in a throwaway crate at `/tmp/opencode/research/sisr-tsp/`
(public bundle: [INDEX.md](https://static.tspsolver.com/evidences/sisr-tsp/INDEX.md)),
built against repo HEAD `3d86b560`. The prototype is dense and full-scan, not the production
candidate-list implementation. Five seeds, one fixed iteration count per instance, target caps
of 1/2/6/30 s, hard shell timeouts of 10/10/20/60 s. No run hit the hard timeout. The
calibrated counts were berlin52 282,611; kroA100 310,577; a280 323,456; dsj1000 295,651, each
targeting about 88% of its cap.

The 30 s dsj1000 cap was a calibration target, not an enforced limit. The recorded B1 and
B1-rand gate runs took 27.30 s and 27.05 s; the independent rerun took 32.66 s and 33.29 s
under load. Some control rows also exceeded their target caps. The equal-cap claim is
therefore approximate, and the verifier recorded it as a discrepancy.

### Five-seed medians (gap to optimum)

| arm | berlin52 | kroA100 | a280 | dsj1000 |
| --- | ---: | ---: | ---: | ---: |
| `B1` | **7,542 (0.00%)** | **21,573 (+1.37%)** | **2,670 (+3.53%)** | **20,040,636 (+7.40%)** |
| `B1-rand` | 7,909 (+4.87%) | 22,534 (+5.88%) | 2,780 (+7.79%) | 21,283,976 (+14.06%) |
| `B1-greedy` | 7,909 (+4.87%) | 22,109 (+3.89%) | 2,692 (+4.38%) | 20,415,952 (+9.41%) |
| `B1+2opt` | 7,542 (0.00%) | 21,282 (0.00%) | 2,643 (+2.48%) | 19,394,440 (+3.93%) |
| `B1-rand+2opt` | 7,892 (+4.64%) | 21,460 (+0.84%) | 2,716 (+5.31%) | 19,990,184 (+7.13%) |
| `nn` | 8,980 (+19.07%) | 27,807 (+30.66%) | 3,157 (+22.41%) | 24,631,468 (+32.00%) |
| `2opt` | 7,842 (+3.98%) | 21,946 (+3.12%) | 2,756 (+6.86%) | 20,529,572 (+10.02%) |
| `or_opt` (floor) | 8,098 (+7.37%) | 23,131 (+8.69%) | 2,843 (+10.24%) | 20,921,296 (+12.12%) |
| `popmusic` (floor) | 8,098 (+7.37%) | 23,498 (+10.41%) | 3,064 (+18.81%) | 23,391,160 (+25.35%) |
| `sa` | 8,325 (+10.38%) | 23,824 (+11.94%) | 3,393 (+31.56%) | 48,189,860 (+158.25%) |
| `vns` (ceiling) | 7,542 (0.00%) | 21,282 (0.00%) | 2,583 (+0.16%) | 18,773,212 (+0.61%) |
| `eax` (ceiling) | 7,542 (0.00%) | 21,282 (0.00%) | 2,579 (0.00%) | 18,666,852 (+0.04%) |

### Null controls

- **String rule:** `B1` beats `B1-rand` 4/4: 7,542 vs 7,909; 21,573 vs 22,534; 2,670 vs
  2,780; 20,040,636 vs 21,283,976.
- **Acceptance:** `B1` beats `B1-greedy` 4/4: 7,542 vs 7,909; 21,573 vs 22,109; 2,670 vs
  2,692; 20,040,636 vs 20,415,952.
- **Uncrossing:** `B1` without polish already beats both floor solvers 4/4. `B1+2opt` beats
  `pipeline(nn, 2opt)` 4/4 (7,542 vs 7,842; 21,282 vs 21,946; 2,643 vs 2,756; 19,394,440 vs
  20,529,572) and `pipeline(B1-rand, 2opt)` 4/4 (dsj1000 19,394,440 vs 19,990,184).
- **Fixed parameters:** all parameters were fixed in advance, with one iteration count per
  instance held across seeds.

### Determinism, degenerate cases, and the sensitivity arm

The fixed-seed B1 runs are bit-identical on all four core instances. The degenerate harness
passes `n = 0..7`, duplicate coordinates, collinear points, an all-zero `EXPLICIT` matrix, and
an invalid `init_tour`, with finite costs, no NaN, and valid Hamiltonian cycles.

The 120 s dsj1000 sensitivity arm (not part of the gate) gives a B1 median of 19,924,864
(+6.78%), improved from 20,040,636 (+7.40%) at the 30 s cap. B1 is still improving when the
cap relaxes, so the production iteration cap is a budget, not a convergence point.

### Baseline discrepancy: `or_opt`

The current shipped `or_opt` uses candidate-list pruning (`k = max(n_nearest, 16)`) and
finishes dsj1000 in about 1.0 s at 20,921,296 (+12.12%). The published Tier A row
(20,754,002 in 95.9 s, source `fe89b6a9`) reflects the full-scan implementation before commit
`cd2f2075` (#670) added candidate-list pruning. The current solver is 167,294 worse in cost
and roughly 90 times faster. B1 beats both values, so the decision is unaffected, but the
`or_opt` benchmark row needs a separate rebaseline.

### Independent verification (2026-12-13)

The verifier rebuilt the baseline CLI offline from a clean export of `3d86b560` and got a
byte-identical binary. All seven `manifest.json` hashes matched. The decisive costs and the
fixed-seed routes reproduced exactly:

| row | claimed | reproduced | delta | wall (recorded to reproduced) |
| --- | ---: | ---: | ---: | ---: |
| `B1` kroA100 seed 1 | 21,573 | 21,573 | 0 | 1.80 s to 1.81 s |
| `B1` kroA100 seed 2 | 21,282 | 21,282 | 0 | 1.80 s to 1.88 s |
| `B1` dsj1000 seed 1 | 20,040,636 | 20,040,636 | 0 | 27.30 s to 32.66 s |
| `B1-rand` dsj1000 seed 1 | 21,283,976 | 21,283,976 | 0 | 27.05 s to 33.29 s |
| `or_opt` dsj1000 | 20,921,296 | 20,921,296 | 0 | 1.04 s to 1.04 s |

The verifier's verdict is `discrepancy`, on the wall cap only. Two independent B1 runs on
kroA100 with seed 7 produced identical full 100-city routes, matching the logged routes, at
cost 21,742. A near-time-matched diagnostic, not a gate row, ran B1 on dsj1000 seed 1 with
9,700 iterations: 20,337,032 in 1.08 s, beating `or_opt` by 584,264 (2.79%). Exact route
rescoring with the repo metric differs from the reported costs by one unit, so the dense
`f32` matrix is not material. The public bundle is live at
[INDEX.md](https://static.tspsolver.com/evidences/sisr-tsp/INDEX.md), and the manifest does not
hash the executables, input fixtures, or `Cargo.lock`; the verifier rebuilt the binary
byte-identically to compensate.

### Prototyper verdict

`prototype-passes`. The prototyper recommends `accepted`, which is not the workshop verdict.
The evidence verifier must reproduce the decisive rows, then the reviewer and education
reviewer vote.

### Reviewer verdict (2026-12-13)

`accept`. The reviewer checked `src/main.rs` against the `B1` spec and found no extra
machinery, agreed the decisive rows reproduce, and judged the 9,700-iteration time-matched run
(20,337,032 in 1.08 s, 2.79% better than `or_opt`) enough to clear the fairness objection. All
three null controls favour B1 4/4, and the reviewer found no ruin-and-recreate family in
`src/tsp`.

Ranked findings:

1. **High, plan gate:** the 30 s dsj1000 cap was a calibration target, not an enforced limit.
   Plan gate 1: five seeds at a fixed iteration count on all four instances, plus a five-seed
   dsj1000 row at about 1 s. B1 must beat `or_opt` and `popmusic` on at least 3 of 4 at the
   production default budget. If the about-1 s row loses to `or_opt` on the median, return to
   research.
2. **High, docs:** B1 is a teaching-tier `meta` member, not a competitive one. `gls` and `vns`
   beat it on every instance where they differ. The algorithm page must say so plainly.
3. **Medium, plan gate:** the production candidate-list insertion must stay within about 0.5%
   of the dense medians at equal iterations; otherwise ship the full scan for n <= 1000.
4. **Medium, optional:** add an SA over plain Or-opt control to separate scattering from segment
   relocation. Not required for the decision.
5. **Low:** open a separate `or_opt` rebaseline issue.
6. **Low, partially fixed:** the R2 bundle is uploaded; extend the manifest with the binaries,
   fixtures, and `Cargo.lock`.

The reviewer could read only `src/main.rs` and `run.sh` from the bundle; the provenance check
rests on the verifier's report.

## Risks / what would make this weak

1. **Single-route collapse of spatial slack.** In SISR, adjacent string removal induces spatial
   and capacity slack across multiple VRP routes so customers migrate between neighbouring
   tours. On a single TSP cycle, removing one contiguous string of length at most 10 leaves
   the remaining `n - l` tour untouched and only relocates those cities individually. It
   cannot reverse an inverted segment, so crossings in the `nn` seed outside the active window
   may persist.
2. **The 2024 TSP evidence depends on uncrossing.** The study is a hybrid of external
   metaheuristics with a simplified subtour-repair SISR and an explicit 2-opt uncrossing pass
   that cuts errors by about 34% (up to more than 60%). Without uncrossing, a280 reached
   7.95% and kroA100 4.17%, which is already weaker than the shipped `2opt` (6.86% and
   3.12%).
3. **SA temperature scale.** Christiaens and Vanden Berghe used fixed `T_0 = 100, T_f = 1` on
   CVRP instances with moderate coordinates. A fixed `T_0 = 100` would freeze dsj1000 into
   greedy descent. Scaling by `init_cost / n` removes the scale dependence, but if `B1-greedy`
   still ties `B1`, SA is not helping.
4. **Full-tour insertion cost.** Evaluating all `n` insertion edges for `l <= 10` cities is
   cheap enough for the prototype, but if dsj1000 needs many iterations to match
   `popmusic` at 0.50 s, the full scans could lag unless candidate-pruned.
5. **Reinventing `or_opt` or `sa`.** If `B1` only rearranges short local sequences like
   `or_opt`, or relies on a `2opt` polish, it adds an `O(n)`-per-step variant that overlaps
   `or_opt` and `sa` without clearing `2opt` or justifying an explainer (lessons 16, 25, 31).

## Decision and reasons

**Accepted.** The prototyper reports `prototype-passes` and the reviewer votes `accept`; the
scout's bar is met, and the education reviewer advises `proceed` with a `marginal` novelty
verdict and `explainer-now`. The majority is accept: the prototyper and reviewer vote accept,
and the scout's bar is met. The education review is advisory and positive on teaching value.

The decision rests on:

- B1 clears the floor 4/4 without a final 2-opt pass: 7,542 / 21,573 / 2,670 / 20,040,636.
- It beats the random-removal and greedy-accept controls 4/4, so the string rule and the SA
  layer both do work.
- The verifier reproduced the costs, routes, and determinism. The only discrepancy is the
  30 s cap, and the 9,700-iteration time-matched run still beats `or_opt` by 2.79%.
- The family is absent from the catalogue: no shipped solver removes a string and scatters
  its cities. The move is not Or-opt, `sa`, `vns`, `gls`, `popmusic`, or `lk`.

The implementation plan carries these gates and requirements:

1. **Five-seed equal-budget and time-matched gate.** Five seeds at a fixed iteration count on
   all four instances, plus a five-seed dsj1000 row at about 1 s. B1 must beat `or_opt` and
   `popmusic` on at least 3 of 4 at the production default budget. If the about-1 s row loses
   to `or_opt` on the median, return to research.
2. **Candidate-list quality gate.** The production candidate-list insertion must stay within
   about 0.5% of the dense medians at equal iterations; otherwise ship the full scan for
   n <= 1000.
3. **Honest positioning.** The algorithm page must state that one-route SISR collapses the
   multi-route spatial slack into classical sequential string ruin plus blinked greedy
   insertion, and that `vns`, `gls`, and `eax` dominate it on symmetric TSP. It is a
   teaching-tier `meta` solver, not a competitive one.
4. **Blink treatment.** The 1% blink is unablated and is not the distinctive mechanism. Treat
   it as insertion noise, or add a `gamma = 0` ablation before claiming it. The optional
   Or-opt-SA control is a plan follow-up, not a blocker.
5. **Separate follow-ups.** Open an `or_opt` rebaseline issue and extend the manifest with the
   binaries, fixtures, and `Cargo.lock`; the evidence bundle is uploaded.

## Educational and novelty review

**Explainer verdict: `explainer-now`**, conditional on the solver shipping. **Novelty:
`marginal`.** Recommendation: `proceed` as a teaching-tier `meta` solver.

- **Learning objective:** removing one contiguous string opens a single localized gap and
  scatters its cities individually to their cheapest edges anywhere in the cycle, escaping
  local optima that block `or_opt` and `popmusic`.
- **Misconception:** that random city removal is as effective as string removal, or that
  string removal is just a larger `or_opt` block move or a `popmusic` window reorder.
- **Aha:** plucking `l` random cities leaves `l` one-city holes whose cheapest reinsertion is
  usually the hole the city just left. Removing one contiguous string collapses a misplaced
  arc into a single bridge edge and lets its cities scatter independently.
- **Concepts:** (1) one big gap versus many pinhole gaps, contiguous ruin versus random ruin;
  (2) block move versus window DP versus scatter repair, comparing `or_opt`, `popmusic`, and
  SISR; (3) order, blink, and SA acceptance, why a deterministic rebuild stalls. The closest
  shipped explainers are `or_opt`, `popmusic`, `sa`, and `lk`; none teaches ruin-and-recreate.

**What is new and what is borrowed.** Inside Teeline the move grammar is new: no shipped
solver removes a contiguous string and scatters its cities, and a grep of `src/tsp` finds no
ruin/recreate family. In the literature, one-route SISR collapses the multi-route spatial
slack into classical sequential string ruin plus blinked greedy insertion (Schrimpf et al.
2000; Ruiz and Stützle 2007), with Christiaens and Vanden Berghe's 1% blink as insertion
noise. VRP adoption is strong (OR-Tools, `vrp-core`, an independent C++ replication);
standalone TSP adoption is near zero, and the 2024 TSP study is a hybrid with a final
uncrossing pass, not standalone SISR.

**Value over the shipped solvers.** A solid middle-of-the-pack `meta` solver: clearly above
the weak and nature-inspired tier, below `gls`, `vns`, and `eax`. It fills a curriculum gap,
because the catalogue has no ruin-and-recreate representative. The 1% blink is not the
driver; the contiguous-string rule and the SA acceptance are. A `gamma = 0` ablation is needed
before claiming the blink as a mechanism.

**Requirements for the plan.** State the lineage and the dominance plainly. Do not present
single-string removal as full multi-route SISR. Do not claim the 1% blink as the mechanism
without the ablation.

## Reusable findings

- A dense, full-scan prototype with one fixed iteration count per instance is enough to
  establish the mechanism before building the candidate-list production path.
- The contiguous-string rule, not the 1% blink, is the active ingredient: `B1-rand` loses 4/4
  and `B1-greedy` loses 4/4.
- The current `or_opt` defaults are about 90 times faster and 167,294 worse in cost than the
  published full-scan row. The Tier A row needs a rebaseline.
- When a baseline converges well inside the candidate's cap, a single-seed time-matched run is
  the cheapest fairness check; it should become a five-seed plan gate.

## Review trail

- 2026-12-13, `algorithm-scout` (Gemini Hydrogen): framed the question, wrote the bar, built
  the tree, recommended `prototype` for `B1`. The `B3` full-hybrid branch was analytically
  pruned because its published after-uncrossing gaps trail `vns` and barely compare with
  `2opt`. The `B4` ALNS branch was pruned by scope and lesson 10.
- 2026-12-13, `algorithm-prototyper` (DeepSeek V4 Pro): built `B1` and the null controls,
  measured five seeds under the equal caps, and reported `prototype-passes`. The evidence pack
  is at `/tmp/opencode/research/sisr-tsp/`. The run surfaced the stale `or_opt` Tier A row.
- 2026-12-13, `algorithm-evidence-verifier` (GPT-6.2 Sol, after two GPT-6.3 Astra provider
  credit failures): reproduced all decisive costs and the determinism claim; verdict
  `discrepancy` on the 30 s cap; the near-time-matched B1 run at 9,700 iterations beat
  `or_opt` by 2.79% at about 1.1 s; confirmed the stale `or_opt` row and the one-unit `f32`
  difference.
- 2026-12-13, `algorithm-reviewer` (Opus 5.5): vote `accept`. Checked `src/main.rs` against
  the `B1` spec, agreed the costs and routes reproduce, and judged the time-matched run enough
  to clear the fairness objection. Plan gates: a five-seed equal-budget/time-matched rerun and
  a candidate-list quality check within 0.5%; docs must call B1 teaching-tier. The reviewer
  could read only `src/main.rs` and `run.sh` from the bundle, so provenance rests on the
  verifier's report.
- 2026-12-13, `algorithm-education-reviewer` (Gemini Carbon): `explainer-now` and `marginal`
  novelty. One-route SISR collapses to sequential string ruin plus blinked greedy insertion;
  the 1% blink is unablated insertion noise, and standalone TSP adoption is near zero. The
  algorithm page must state the lineage and the `vns`/`gls`/`eax` dominance.
- Consensus: **accept**. The prototyper and reviewer vote accept, the scout's bar is met, and
  the education reviewer advises proceed. No dissent, so no adjudicator.

## Shipped outcome

Merged as [#927](https://github.com/timgluz/teeline/pull/927) at `ff274060` and published to the
live Tier A tree on 2026-12-13.

**Live shard:** [ruin_recreate](https://static.tspsolver.com/bench/v2/algorithms/ruin_recreate.json)
(measurement `git_commit: ff274060`, `git_commit_source: jsonl`, `dirty: false`,
teeline 1.0.17, rustc 1.100.1).

Post-merge run: 60/60 rows `ok`, 0 timeouts, 0 errors, 12 instances x 5 runs under the 300 s
`meta` budget. The medians match the preview apart from the run-to-run spread.

| instance | preview median | post-merge median | delta | gap to opt |
| --- | ---: | ---: | ---: | ---: |
| berlin52 | 7,542 | 7,542 | 0 | +0.00% |
| kroA100 | 21,609 | 21,853 | +244 (+1.13%) | +2.68% |
| a280 | 2,696 | 2,700 | +4 (+0.15%) | +4.69% |
| dsj1000 | 19,883,792 | 20,143,798 | +260,006 (+1.31%) | +7.95% |

The same-session floor check beat `or_opt` and `popmusic` on all four core instances (4/4),
and both null controls lost 4/4. The largest preview-to-post-merge move is +1.31% on dsj1000,
inside the observed spread and still 3.7% below the `or_opt` floor. The blink-removal follow-up
stays open as [#925](https://github.com/timgluz/teeline/issues/925).

## Session requirements

- A per-algorithm note at this path with the question, tree, evidence, decision, education and
  novelty review, reusable findings, and review trail.
- The candidate row updated to `accepted`, `hold`, or `declined` in the same session.
- A public evidence bundle at
  `https://static.tspsolver.com/evidences/sisr-tsp/INDEX.md` with `INDEX.md`,
  `manifest.json`, the prototype source, the run script, and the raw log. The upload is
  complete; the manifest still does not hash the binaries, fixtures, or `Cargo.lock`.
- A cross-algorithm lesson in `lessons.md` if one emerges.
- On accept, `docs/research-notes/plans/sisr-tsp.md` for the software-development workshop.

## Out of scope

- `improve-lk` (the B3 control and the `lk` bug fixes). It is a separate candidate and the
  cheaper follow-up, but it is not part of the SISR session.
- Fleet minimization, adaptive operator weights, ALNS, and iterated greedy.
- A production `Solvers` variant; no production code in this session.
