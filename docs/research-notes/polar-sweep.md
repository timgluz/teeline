# Sweep / Polar-Angle Heuristic

Issue: [#976](https://github.com/timgluz/teeline/issues/976). Status: declined.

## What was proposed

A constructive `polar-sweep` solver for the constructive family: sort 2D cities by polar angle
`atan2(y - mean_y, x - mean_x)` around the centroid in `O(n log n)`, and emit the sorted IDs as
the tour. The issue framed it as the canonical coordinate-only sibling to `space_filling_curve`
and as an educational baseline showing how angular sorting leaves radial zig-zags that `2opt`
untangles.

The user asked for the session to treat the candidate as explicitly educational and benchmark
it against the constructive family and greedy algorithms. Under lesson 21 that lowers the bar
to the constructive family's measured band, not a metaheuristic bar, but it does not remove
the quality floor.

`docs/research-notes/spectral-fiedler.md` had measured plain angular sweep in raw coordinates
as a retrospective side note (`+298%` on `a280`, `+390%` on `att532`) while declining a
different candidate. No dedicated `polar-sweep` note or candidate row existed, and the Tier A
set, EXPLICIT handling, radial-banded variant, `100k` scaling, and `2opt` untangling claim
had not been measured.

## Acceptance bar

Written by the scout before the prototype, calibrated to the constructive family and greedy
constructors (lessons 8, 14, 21, 23, 24, 30, 33).

- **Baselines:** greedy and distance constructors `savings`, `insertion` (farthest, nearest,
  cheapest), `christofides`, `greedy_edge`, and `nn`; canonical `O(n log n)` sibling `sfc`
  default and single-orientation; educational constructive and relaxation baselines `fourier`,
  `som`, and `softassign`; random floor `shuffle`. Diagnostic only, not pass/fail:
  `pipeline(polar, 2opt)` against `pipeline(nn, 2opt)` and `pipeline(sfc, 2opt)`.
- **Instances:** full Tier A (`burma14`, `gr17`, `ulysses16`, `ulysses22`, `att48`,
  `berlin52`, `eil76`, `kroA100`, `gr120`, `ch150`, `a280`, `dsj1000`), plus `att532` and a
  synthetic `n = 100,000` OnTheFly instance. Degenerates: `n = 2`, `n = 3`, all-identical
  points, collinear points, a centroid-coincident point, equal-angle radial rays, and
  `LayoutPolicy::RequireReal` versus `Derived` on EXPLICIT inputs.
- **Validity, determinism, complexity:** valid Hamiltonian tours with finite costs matching
  `problem.distances.tour_length`; 5/5 bit-identical deterministic runs with no RNG;
  `O(n log n)` time and `O(n)` memory; no distance matrix for coordinate inputs; OnTheFly
  compatible. EXPLICIT inputs use the derived layout when needed and score through the
  explicit matrix; `RequireReal` must fail cleanly.
- **Quality floor (educational constructive envelope):** strictly beat `shuffle` on every
  Tier A instance AND stay at or below `+50%` on `berlin52`, `+150%` on `a280`, and `+260%`
  on `dsj1000`. Those lines anchor to the weakest published educational defaults: `fourier`
  `+103.5%` and `+255.1%` and `som` `+136.1%` and `+219.3%` on `a280` and `dsj1000`.
- **Peer target:** at or below `+60%` gap on 3 of 4 core instances `{berlin52, kroA100, a280,
  dsj1000}`.
- **Runtime and timeouts:** `dsj1000` at or below 0.10 s; `100k` OnTheFly at or below 1.0 s;
  hard `timeout 30s` on every command with command, wall time, and exit status logged.
- **Falsifier:** invalid tours, non-determinism, an `O(n log n)` or OnTheFly failure, or
  exceeding the envelope on any anchored line. Plain polar sweep was expected to fail the
  quality floor; if so, prototype the radial-banded variant and judge it by the same bar.

## Research tree

Root: add `polar-sweep` as an `O(n log n)` educational constructive solver under the
constructive-family bar.

| id | parent | hypothesis | approach | cheapest falsifier | status | evidence |
| --- | --- | --- | --- | --- | --- | --- |
| `B1` | root | Plain centroid polar sweep clears the educational constructive floor and demonstrates radial zig-zags that `2opt` untangles. | Sort by `(atan2(dy, dx), r^2, city_id)`, emit IDs, no options or polish. | Run Tier A, `att532`, `100k`, degenerates, and the `2opt` diagnostic under `timeout 30s`. | `prototype-prune` | Fails the envelope on all anchored lines: `berlin52` +92.22%, `a280` +297.67%, `dsj1000` +542.77%; `att532` +390.26%. Loses to `sfc` on every instance. |
| `B2` | `B1` | Start-angle or tie-break changes rescue angular sorting. | Rotate start angle or vary equal-angle tie-breaks (`radial_asc` versus `input_order`). | Cyclic invariance for start angle; tie-break check on Tier A. | `analytical-prune` | A cyclic shift of a closed tour has the same edge multiset. `radial_asc` and `input_order` tie-breaks were byte-identical on all 13 measured instances. Reference-center variants (bounding-box or median center) were not measured and are not claimed by this prune. |
| `B3` | root | Concentric radial bands with alternating sweep direction restore `O(sqrt(n))` tour length in `O(n log n)`. | Bucket into `B ~ sqrt(n)` radius-quantile rings, sort each ring by angle alternating ascending and descending. | Same probe and bar; kill if gap exceeds +60% on 2 of 4 core or loses to single-orientation `sfc` on 3 of 4. | `prototype-prune` | Better than B1 on `a280`, `dsj1000`, `att532`, but fails `berlin52` +117.38% and `a280` +235.52%, and loses to single-orientation `sfc` on 4/4 core (12/12 Tier A). |
| `B4` | root | Partition into `K` angular sectors and route each sector. | Route each wedge with `nn`, or sort each wedge by radius. | Analytical dominance. | `analytical-prune` | `nn` per sector borrows another solver (lesson 16); radial-per-wedge is dominated by B3 and polar strips. |

## Evidence

### Method

- Throwaway Rust probe under `/tmp/opencode/research/polar-sweep/`, depending on the repo
  `teeline` crate by path for TSPLIB parsing, distance semantics, and in-process baselines.
  Repo HEAD `7f470604`. No production code and no repo edits.
- Evidence bundle: <https://static.tspsolver.com/evidences/polar-sweep/INDEX.md> with source,
  `driver.sh`, raw logs, `results.tsv`, `results_costs.tsv`, `results_diag.tsv`,
  `manifest.json`, and the synthetic `100k` instance.
- The ordering sort is the production algorithm; the prototype lacks only solver registration
  and option plumbing. Every run was wrapped in `timeout 30s` and logged with command, wall
  time, and exit status.
- Baselines were called in-process on the same machine. `softassign` was re-measured and
  matched its published rows (`a280` +19.43%, `dsj1000` +15.73%). `fourier` and `som` envelope
  numbers come from the published shards `bench/v2/algorithms/fourier.json` and
  `bench/v2/algorithms/som.json`.
- The canonical repo optimum for `dsj1000` is 18,660,188 (`bench/v2/index.json`). An initial
  pass used the TSPLIB-published 18,659,688; the bundle's cost rows are unchanged and the
  corrected gaps differ by at most 0.08 points (`B1` +542.77%, `B3` +250.66%, `softassign`
  +15.73%). The raw logs keep the original gap column and `results_costs.tsv` is the
  authoritative cost record.

### Results

Gap to known optimum on the same machine. `sfc def` is the default 8-orientation Hilbert
curve; `sfc single` is `--multi-orientation=0`.

| instance | opt | B1 | B3 | shuffle | nn | sfc def | sfc single | softassign |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `burma14` | 3,323 | +5.99% | +59.52% | +89.65% | +21.82% | +12.64% | +43.24% | - |
| `gr17` | 2,085 | +11.08% | +65.56% | +123.84% | +4.89% | +11.94% | +44.65% | - |
| `ulysses16` | 6,859 | +30.06% | +45.84% | +83.41% | +45.62% | +10.51% | +21.58% | - |
| `ulysses22` | 7,013 | +40.74% | +66.48% | +158.51% | +50.95% | +14.54% | +22.40% | - |
| `att48` | 10,628 | +62.21% | +113.29% | +385.81% | +21.01% | +24.76% | +38.45% | - |
| `berlin52` | 7,542 | +92.22% | +117.38% | +294.27% | +19.07% | +20.59% | +38.68% | +16.35% |
| `eil76` | 538 | +73.42% | +126.58% | +385.32% | +19.33% | +24.91% | +25.84% | - |
| `kroA100` | 21,282 | +137.51% | +220.90% | +649.41% | +30.66% | +39.84% | +58.74% | +12.55% |
| `gr120` | 6,942 | +133.74% | +155.46% | +620.51% | +34.70% | +42.77% | +49.32% | - |
| `ch150` | 6,528 | +181.43% | +188.51% | +725.87% | +25.47% | +33.09% | +43.63% | - |
| `a280` | 2,579 | +297.67% | +235.52% | +1,257.81% | +22.41% | +37.84% | +48.08% | +19.43% |
| `dsj1000` | 18,660,188 | +542.77% | +250.66% | +2,841.39% | +32.00% | +42.07% | +51.23% | +15.73% |
| `att532` | 27,686 | +390.26% | +183.36% | +1,767.76% | +28.28% | +42.66% | +50.00% | - |

`greedy_edge`, `savings`, `christofides`, and all three `insertion` strategies beat both
branches on every instance; see `results.tsv`. B1 beats `shuffle` on all 12 Tier A instances,
but that floor is trivially met by every constructive peer.

### 2opt diagnostic

Informational only, not pass/fail (lessons 10 and 23):

| instance | nn to 2opt | B1 to 2opt | sfc to 2opt | B3 to 2opt |
| --- | ---: | ---: | ---: | ---: |
| `berlin52` | +3.98% | +11.68% | +7.96% | +8.38% |
| `kroA100` | +3.12% | +3.72% | +12.83% | +12.38% |
| `a280` | +6.86% | +13.77% | +14.00% | +11.17% |
| `dsj1000` | +10.02% | +9.40% | +14.81% | +9.99% |

The polar tour is no better than `nn` as a `2opt` seed (worse on 3 of 4) and makes `2opt`
spend 2.3x to 6.1x more wall time unwinding radial spikes.

### Degenerates, determinism, complexity, and EXPLICIT

All degenerate fixtures produced valid finite tours for both branches: `n = 2`, `n = 3`,
identical points (cost 0), collinear points, a centroid-coincident city (`atan2(0,0) = 0`),
equal-angle rays, an outlier, and a near-disconnected EXPLICIT matrix. Five of five runs were
bit-identical on `berlin52`, `kroA100`, `a280`, `dsj1000`, `att532`, and `gr17`. `dsj1000`
ran in 0.00014 s (B1) and 0.00029 s (B3); `100k` OnTheFly ran in 0.0082 s and 0.0125 s. `gr17`
(EXPLICIT, no coordinates) worked with a derived layout and failed cleanly under `RequireReal`;
`gr120` has display coordinates and scored through the explicit matrix.

### Independent verification

The evidence verifier returned `reproduced`. All hashes matched, the decisive `a280` and
`dsj1000` rows reproduced exactly, determinism was bit-identical, degenerates matched, and the
corrected optimum arithmetic and published envelope sources were checked. The repaired bundle
authenticates the bundle files and the 13 TSPLIB inputs and is published at the link above.

## Decision and reasons

**Declined** (3 of 3: scout, prototyper, reviewer; education review advisory `decline`,
`no-explainer`, `derivative`). No adjudication was needed. Candidate row state is `declined`.

1. B1 and B3 fail the educational constructive envelope by wide margins. B1 exceeds the
   `berlin52`, `a280`, and `dsj1000` lines by roughly two times or more; B3 fails `berlin52`
   and `a280` and loses to single-orientation `sfc` on 12 of 12 Tier A instances. Lesson 21
   protects teaching solvers inside the family band; it does not exempt a candidate far
   outside it.
2. The quality failure is the recorded radial-zigzag mechanism. `spectral-fiedler.md` already
   diagnosed that a plain angular sweep grows like `n` rather than `sqrt(n)`, and B1's
   `a280` +297.67% and `att532` +390.26% reproduce its retrospective numbers almost exactly.
3. The `2opt` untangling rationale does not rescue it. `B1 -> 2opt` trails `nn -> 2opt` on
   3 of 4 core instances and costs far more 2opt time. The dramatic drop only reflects how bad
   the starting tour is; as a seed it is not competitive.
4. The reviewer noted one unexplored B3 sub-branch (band-count or equal-area rings). Under
   lesson 32 that is a revisit condition, not a `hold`. Even raw-coordinate strips measured
   earlier sat behind default `sfc`, and the mechanism would be a polar strip heuristic rather
   than plain `polar-sweep` (lesson 34).

## Educational and novelty review

The education reviewer returned advisory `decline`, explainer verdict `no-explainer`, and
novelty verdict `derivative`.

- **Learning objective:** explain why sorting 2D cities by polar angle gives a crossing-free
  star-shaped tour in `O(n log n)` whose length still grows like `Theta(n)` instead of
  `Theta(sqrt(n))`, and why a 1D sort key must preserve locality in both spatial dimensions.
- **Misconception corrected:** a crossing-free polar loop approximates an optimal `O(n log n)`
  tour, and `2opt` immediately turns it into a strong warm start. Similar angles with very
  different radii create radial spokes; `2opt` must collapse them, and the seed still lands in
  a worse local optimum on 3 of 4 core instances.
- **Aha:** a centroid polar sweep is already crossing-free yet scales like `Theta(n)` because
  every radius change costs a radial spoke, while a Hilbert curve folds 1D order across both
  `x` and `y`.
- **Shipped comparison:** `space_filling_curve` (`sfc.tsx`) already teaches "a 1D sort key is
  not the tour path" via Hilbert versus Morton. `two-opt` teaches edge reversal and crossing
  removal. `fourier` and `som` already solve the radial fold that static `atan2` misses.
- **Explainer decision:** no standalone `polar-sweep` page. A low-cost follow-up, if the
  explainer workshop chooses it, is a `Polar angle` contrast mode inside
  `space_filling_curve` (with a radial-disk fixture so `CITIES_SFC` does not hide the spikes),
  or a "zero crossings, huge detours" preset on `two-opt`. Both are teaching follow-ups, not
  a solver.

## Reusable findings

- Plain centroid polar sweep is a crossing-free star-shaped polygon order, not a competitive
  TSP constructor. Its length grows like `Theta(n)` on filled 2D regions and its gap climbs
  from +92% at `n = 52` to +543% at `n = 1,000`.
- Radial bands reduce the gap to a flat +183% to +251% band by restoring the right
  asymptotic order, but the constant is still far behind single-orientation `sfc`.
- Start-angle rotation is a cyclic tour shift, not a different tour. Tie-break tweaks did not
  change the radial zigzag. Reference-center variants were not measured.
- The canonical repo optimum for `dsj1000` is `18,660,188` from `bench/v2/index.json`, not
  the TSPLIB-published `18,659,688`. Derived gaps in a prototype should use the repo optimum.
- The published `fourier` and `som` envelope medians live in the R2 shards
  `bench/v2/algorithms/{fourier,som}.json`, not in the algorithm prose pages.

## Review trail

- **Scout:** recommended `prototype` for B1 and B3 under the constructive-family bar; final
  vote `decline` after both failed the envelope.
- **Prototyper:** B1 and B3 `prototype-fails`, recommended `declined`.
- **Evidence verifier:** `reproduced` after the bundle manifest and optimum attribution were
  repaired.
- **Reviewer:** `decline`; findings on the family-floor failure, repetition of
  `spectral-fiedler`, the unexplored B3 band-count sub-branch, and envelope source
  attribution.
- **Education reviewer (Gemini Hydrogen):** advisory `decline`, `no-explainer`, `derivative`;
  recommended a contrast lesson inside the `space_filling_curve` or `two-opt` explainer.
- **Consensus:** `decline` (3 of 3). No adjudication.
- **Issue:** [#976](https://github.com/timgluz/teeline/issues/976).

## Revisit condition

This is a revisit condition, not a hold.

- Revisit the radial-banded family (under a name such as `polar-strips`) only if a band-count
  or equal-area ring sweep clears `berlin52 <= +50%` and `a280 <= +150%` without adding a
  tuned option knob, and beats `sfc --multi-orientation=0` on at least 2 of the 4 core
  instances. Otherwise fold any useful insight into `sfc` (lesson 16).
- Revisit plain B1 only for a separately justified circular-seriation or annular-instance use
  case, not as a general TSP constructor.
- Reference-center variants (bounding-box or median center) were not measured; test them
  against the same Tier A envelope before reopening.
- Keep the educational contrast in mind for the `space_filling_curve` and `two-opt` explainer
  backlog; a standalone solver and explainer are not justified.
