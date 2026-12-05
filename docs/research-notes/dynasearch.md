# Dynasearch (2-opt batch DP)

Issue: [#844](https://github.com/timgluz/teeline/issues/844). Status: declined.

Declined on 2026-12-05. The DP is correct, but the batch adds no quality over a corrected
single-move 2-opt. The apparent win came from a bug in `two_opt`: the closing edge never
changes. Record PR: [#853](https://github.com/timgluz/teeline/pull/853). The `two_opt` fix is
tracked in [#852](https://github.com/timgluz/teeline/issues/852).

## What was proposed

Issue #844 proposes a `dynasearch` solver in the `local` family. It finds and applies the
jointly optimal batch of independent, non-overlapping 2-opt reversals in one O(n^2) pass with
O(n) space. The issue claims an O(phi^n) neighborhood, aliases `dyna` and `dyna2opt`, and a
CLI surface with `max_passes`, `seam_rotation`, `seam_stride`, `stall_passes`, and `eps`.

## Premise check

- **The 1D DP is correct and cheap.** Linearize the tour at a cut. A move `(i,j)` reverses
  `i+1..j`; moves `(i1,j1)` and `(i2,j2)` are independent iff `j1 < i2`. The recurrence
  `dp[k] = min(dp[k-1], min_i (dp[i-1] + delta(i,k)))` is O(n^2) time and O(n) space. It is
  equivalent to a maximum-weight independent set of non-overlapping intervals.
- **The neighborhood is the 1D variant.** Nested moves would need a 2D interval DP with
  O(n^2) space. The issue's "non-overlapping" wording is the 1D variant, not the full nested
  Dynasearch neighborhood.
- **The neighborhood-size claim is loose.** Counting disjoint intervals with `j >= i+2` grows
  as Theta(1.755^n), not Theta(phi^n). The bound is not the decision.
- **One fixed-cut pass tests every cyclic 2-opt move.** Cut rotation changes only which
  independent moves can be batched before convergence. It cannot escape a 2-opt local
  optimum. The issue's `stall_passes` (8 to 64 zero-improvement passes), `seam_rotation=random`
  without a `--seed`, `max_passes`, and `eps` are an over-specified surface (lesson 10).
- **The candidate row was `proposed`; the evidence moves it to `declined`.**

## Research tree

| id | parent | status | evidence |
| --- | --- | --- | --- |
| `controls-local` | root | `settled` | `2opt`, `or_opt`, `3opt`, `lk`, and `gls` cover the local-search frontier. |
| `ds2opt-fixed-cut` | root | `prototype-prune` | Beats the repo's `2opt` on 4/4 core instances, but a corrected single-move 2-opt matches or beats it. The batch adds no quality. |
| `ds2opt-step-cut` | `ds2opt-fixed-cut` | `prototype-prune` | Step rotation is similar to fixed cut on most instances; it does not change the verdict. The combination step rotation with the wrap moves removed was not measured. |
| `ds2opt-random-cut` | `ds2opt-fixed-cut` | `analytical-prune` | Adds a seed and loses determinism; no literature reason to expect a gain. The issue does not list `--seed`. |
| `ds2opt-polish` | `ds2opt-fixed-cut` | `analytical-prune` | A 2-opt polish is a no-op after ds-2-opt; an or-opt polish is `pipeline(dynasearch, or_opt)`. Composition belongs in the pipeline (lesson 10). |
| `iterated-ds2opt` | `ds2opt-fixed-cut` | `analytical-prune` | A double-bridge ILS over ds-2-opt duplicates `lk` (lessons 15 and 16). |
| `two-opt-wrap` | root | separate bug follow-up | The closing-edge omission in `two_opt` is a defect in an existing solver, not a new algorithm. Track it as a bug issue with a rebaseline plan. |

## Evidence

### Prototype

`/tmp/opencode/research/dynasearch/` (throwaway Rust crate, `src/main.rs`, `results.md`).
The crate depends on the repo for TSPLIB parsing and `DistanceSource`, so EUC_2D, ATT,
CEIL_2D, GEO, and EXPLICIT distances match the baselines. It linearizes the tour, computes
every `delta(i,k)`, runs the DP, backtracks the chosen disjoint moves, applies the reversals,
and repeats until no batch improves. The prototype uses a dense distance matrix and a fixed
epsilon of 1e-9. It does not implement the issue's extra flags.

Brute-force check: enumerated all independent 2-opt move sets for n = 3..9 over 50 random
symmetric matrices, both full and no-wrap, and verified the DP's chosen set, its independence,
and the actual tour-cost change. 700/700 pass.

### Results

The published `2opt` medians are stale. The current HEAD produces a better 2-opt, so the table
uses current values and shows the published ones where they differ. Dynasearch is the fixed
cut; step is the rotation ablation.

| instance | n | 2opt current | 2opt published | dynasearch fixed | gap vs current | dynasearch step | passes f/s | wall f/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| berlin52 | 52 | 8,193 | 8,385 | 7,842 | -4.28% | 7,842 | 6/5 | 0.1 ms |
| kroA100 | 100 | 22,800 | 24,200 | 22,121 | -2.98% | 22,121 | 7/7 | 0.2 ms |
| a280 | 280 | 2,798 | 2,838 | 2,764 | -1.22% | 2,764 | 11/11 | 3 ms |
| dsj1000 | 1,000 | 21,246,572 | 21,166,232 | 20,326,380 | -4.33% | 20,249,766 | 16/19 | 92/114 ms |
| att532 | 532 | 30,432 | n/a | 29,031 | -4.60% | 29,115 | 21/25 | 20/23 ms |
| pr1002 | 1,002 | 282,381 | n/a | 275,764 | -2.34% | 275,889 | 23/22 | 79/84 ms |
| gr17 | 17 | 2,085 | 2,085 | 2,085 | 0.00% | 2,085 | 2/2 | 0.0 ms |
| gr120 | 120 | 7,994 | n/a | 7,164 | -10.38% | 7,190 | 16/9 | 0.7 ms |

The prototype's `2opt` baseline is `pipeline(nn, 2opt)` on the current HEAD. `or_opt` on
dsj1000 is the published 20,754,002 / 95.9 s. `3opt` was not rerun because it times out on
dsj1000.

### The decisive ablation

The prototype added a full single-move 2-opt with the wrap moves included, and a dynasearch
variant with the wrap moves removed:

| instance | repo 2opt | full single-move 2-opt (wrap incl.) | dynasearch full | dynasearch no-wrap |
| --- | ---: | ---: | ---: | ---: |
| berlin52 | 8,193 | 7,842 | 7,842 | 8,193 |
| kroA100 | 22,800 | 21,919 | 22,121 | 22,773 |
| a280 | 2,798 | 2,756 | 2,764 | 2,819 |
| dsj1000 | 21,246,572 | 20,327,990 | 20,326,380 | 21,133,676 |
| gr120 | 7,994 | 7,231 | 7,164 | 7,490 |

The corrected single-move 2-opt matches or beats dynasearch on every core instance. The DP
batch adds no quality at the same scan width; the signs are mixed and the mean is close to
zero. The no-wrap dynasearch ties the repo's 2-opt on berlin52 and is close elsewhere.

The reviewer's correction: "the omission is the entire win" is too strong. On coordinate
instances the wrap omission explains almost the whole gap. On gr120, the repo's 2-opt uses
first improvement on EXPLICIT inputs while the control uses best improvement, so part of the
gap is the scan policy, not the wrap move.

### The `two_opt` bug

`src/tsp/two_opt.rs` sets `n_indices = cities.len() - 1`. The candidate loop and the full scan
skip `j >= n_indices`, so the largest `j` is `n - 2`. The reversal `i+1..=j` never moves
`path[0]` or `path[n-1]`, and the closing edge `(path[n-1], path[0])` never changes.

The reviewer checked the endpoints with the repo CLI. `nn` and `2opt` end with the same first
and last city on all four core instances. The frozen edge is usually the NN tour's longest
return edge: berlin52 666 against an average edge of 158; kroA100 1,511 against 228; a280 102
against 10.

This is a defect, not a convention:

- `docs/algorithms/two-opt.md` promises a local optimum with no improving swap. The output is
  not 2-opt optimal.
- The web explainer (`teeline-web/src/explainers/two-opt-algo.ts`) considers `j = n-1`.
- `guided_local_search.rs` already works around the omission on purpose.
- `two_opt_move::delta` uses `% n`, and `swap_2opt` is a plain reversal, so the fix is mostly
  loop bounds.
- No test catches it: the small fixtures pass with the closing edge fixed.

`or_opt` is not affected in the same way. It skips segments that wrap the array end, but the
closing edge remains movable, and `or_opt` changes the endpoints. Its gap to 2-opt is real and
is not evidence for the DP.

### Pipeline controls

`pipeline(sfc, dynasearch)` beats `pipeline(sfc, 2opt)`: berlin52 8,142 vs 8,523; kroA100
23,835 vs 27,130; a280 2,940 vs 3,018; dsj1000 21,174,226 vs 22,373,910. The sfc tour's
closing edge is long, so freezing it costs more. From the `insertion` seed, which already has a
normal closing edge, dynasearch ties 2-opt exactly on all measured instances. That supports the
baseline-bug explanation.

### Degenerate cases and determinism

n = 0..4 are valid; duplicate points, collinear points, and all-zero distances are finite and
valid; EXPLICIT gr17/gr120 work; a globally optimal gr17 tour makes zero improving passes.
Five runs with fixed and step cuts are bit-identical in route and f32 total. There is no RNG.

### What the evidence does not show

- The production gain of a wrap-fixed candidate-list, best-improvement 2-opt. All fix gains
  come from the full-scan control, which is an upper estimate.
- The wall time of the full 2-opt control; dynasearch at 92 ms on dsj1000 has not been compared
  like-for-like with a wrap-fixed candidate-list 2-opt.
- Instances above about 1,000 cities.
- Why the insertion seed ties exactly on all four instances. The route-equality check was not
  recorded.

## Decision and reasons

**Declined.** The scout, the prototyper, and the reviewer all returned `decline`.

- The DP is correct and the prototype implements it faithfully.
- The batch adds no quality over a corrected single-move 2-opt. The apparent win over the repo
  is a baseline bug, not the algorithm (lesson 14).
- Adding a second `Solvers` variant with the same move set as `2opt` is not worth the surface
  (lesson 16). The actionable change is the `two_opt` closing-edge fix.
- The issue's option surface (`stall_passes`, random rotation without a seed, `max_passes`,
  `eps`) should not ship (lesson 10). The fixed-cut and step variants were enough to settle
  the question.

The fix belongs in `two_opt` as a bug issue, with:

- a test that fails today, using a tour with a far-away closing edge;
- a rebaseline of the published `2opt` rows, `tier-a`, the distance tiers, every
  `pipeline(nn,2opt)` and auto-expanded 2-opt run, the `fast` and `classic` presets, and the
  polish steps in `particle_swarm`, `gravitational_search`, `flower_pollination`, and
  `guided_local_search`;
- a 2-opt page version bump and changelog row, per the algorithm-page contract.

Measured upper estimates from the full-scan control: berlin52 4.28%, kroA100 3.86%, a280
1.50%, dsj1000 4.32%, gr120 9.54% (the last includes the EXPLICIT first-to-best change).

## Reusable findings

- **A win over a sibling can be the sibling's bug.** The dynasearch prototype beat `2opt` on
  4/4 core instances. A corrected single-move 2-opt matched it. The existing `two_opt` froze
  the closing edge. Ablate the sibling's missing moves before claiming a new algorithm
  (lesson 14).
- **The 2-opt closing edge is frozen.** `two_opt` never moves `path[0]` or `path[n-1]`; the
  NN return edge usually stays. This is a real bug and a free 1 to 4% on the core instances.
- **The DP batch adds no quality at the same scan width.** Dynasearch and a wrap-fixed full
  2-opt split the core instances; the differences are within noise. The literature case for
  dynasearch is search trajectory and speed, not final quality.
- **Compare at the same scan width and move set.** The repo's 2-opt uses a candidate list and
  first improvement on EXPLICIT; the prototype's control uses a full scan and best
  improvement. The batching question needed the full-scan control, but the production gain
  from a wrap fix still needs a candidate-list measurement.
- **`or_opt` is not affected the same way.** Its wrap gap is a different move set, not the
  frozen closing edge. Do not generalize the 2-opt bug to it without checking.

## Review trail

- **Scout (Gemini 4 Hydrogen).** Recommended `prototype` for `ds2opt-fixed-cut` plus the step
  ablation. Corrected the Dynasearch definition, the complexity, the cyclic-cut claim, and the
  option surface. Cited lessons 1, 5, 6, 7, 8, 9, 10, 12, 14, 15, and 16.
- **Prototyper (DeepSeek V4 Pro).** Built the DP, passed the 700/700 brute-force check, ran
  the fixed and step variants and the pipeline controls, found the wrap-move omission, and
  recommended `decline` as a solver with a `two_opt` fix follow-up. The evidence is in
  `/tmp/opencode/research/dynasearch/`.
- **Reviewer (Opus 5.5).** `decline`. Confirmed the DP and the `two_opt` bug, corrected the
  "entire win" wording, showed that the batching adds no quality at the same scan width,
  checked that `or_opt` is not affected the same way, and recommended a bug issue rather than
  a candidate row. Cited lessons 1, 11, 12, 14, 15, and 16.
- **Consensus.** 3/3 decline. No dissent, no adjudicator.
- **Issue.** Commented with the evidence and closed as not planned on 2026-12-05. The
  `two_opt` fix is tracked as a separate bug issue.

## References

- Potts & van de Velde, *Dynasearch: A new local search method for combinatorial
  optimization*, 1995.
  [University of Twente record](https://research.utwente.nl/en/publications/dynasearch-interative-local-improvement-by-dynamic-programming-pa)
- Congram, Potts & van de Velde, *An iterated dynasearch algorithm for the single-machine total
  weighted tardiness scheduling problem*, INFORMS Journal on Computing 14(1):52-77, 2002.
  [DOI](https://doi.org/10.1287/ijoc.14.1.52.7712). This is a scheduling paper, not a TSP
  application; the issue's citation is misleading.
