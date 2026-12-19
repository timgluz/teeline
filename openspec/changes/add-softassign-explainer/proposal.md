# Proposal

## Why

Softassign (`softassign`, PR #887, `docs/algorithms/softassign.md`) is Teeline's first
`relaxation` solver and has no explainer. Visitors who know the Hungarian algorithm usually
assume that an optimal assignment, or a rounded doubly stochastic matrix, is already a tour.
It is not. Issue #889 asks for a lesson that shows, on one pinned instance, how a continuous
relaxation becomes a cycle cover and how a weak, order-dependent patcher turns that cover
into one tour.

**Learning objective.** After the last stage the visitor understands the four-step Softassign
pipeline:

- A tour is a binary permutation matrix.
- Softassign relaxes the binary assignment constraints over the Birkhoff polytope. It
  starts from distance-derived weights `exp(-C_ij / tau)` with zero initial potentials, then
  applies annealed Sinkhorn row and column normalization until the matrix is doubly
  stochastic and sharpens as `tau` falls. It never normalizes the tour's matrix `P`: `P` is
  already doubly stochastic, so normalizing it would change nothing. The input tour plays no
  part in the relaxation.
- Exact Hungarian rounding returns a cycle cover, not a tour.
- Greedy successor-swap patching merges the cycles. The patcher keeps each cycle's direction, so when the relaxation leaves a
direction tie, the tie-break alone can decide whether the result is optimal or `+8.1%` worse.

**Misconception corrected.** Rounding a doubly stochastic relaxation does not automatically
produce a tour, and the subtour patcher is not a 2-opt local search. `succ.swap(a, b)` only
exchanges two outgoing successors, so it can never reverse a cycle, and the patched tour
depends on the orientation the rounding happened to choose.

**Planning finding that shaped the scope.** On the pinned 8-city fixture the Cold matrix holds
an exact tie: every 3-city block reads `0.5 / 0.5`, because symmetric distances give the
clockwise and counter-clockwise orientations equal cost. Moving a coordinate cannot break this
tie. Breaking it by the solver's scan order (lowest column first) gives `C2 = 3 -> 4 -> 5` and
the optimum `636.2`. A native CLI run of the shipped solver on these coordinates returns the
same tour. The mockup's `+8.1%` result comes from the other orientation, `C2 = 3 -> 5 -> 4`.
The explainer shows both as pinned tie-break modes rather than presenting `+8.1%` as what
Softassign does.

## What Changes

- Add `/algorithms/softassign/explainer/`, a five-stage storyboard on one pinned 8-city,
  3-cluster instance:
  1. Permutation Matrix: the input tour `[0..7]` (`857.1`) and its binary `8 x 8` matrix `P`
     with a zero diagonal;
  2. Sinkhorn Relaxation: the binary constraints of `P` are replaced by a doubly stochastic
     matrix `M` built from the distances (zero initial potentials, not `P`); at
     `tau_0 = 110.45`, the sweep 1 row pass, the sweep 1 column
     pass, and the matrix after sweep 16, with row and column sums;
  3. Annealing: Hot (step 1 of 20), Warm (step 5), and Cold (step 20) snapshots on the
     20-step geometric cooling curve; Cold is still fractional on the two 3-city blocks;
  4. Hungarian Rounding: the exact tie, the selected tie-break, and the 3-cycle cover
     (`3 + 3 + 2` cities, cost `589.9`, below the `636.2` optimum because it is not a tour);
  5. Subtour Patching: two candidate-then-apply merges and the final tour with its gap, plus
     a comparison of both tie-break modes.
- Add a tie-break selector with two pinned modes. `Solver scan order` is the default:
  `C2 = 3 -> 4 -> 5`, final `636.2`, `0.0%`. `Other orientation of C2` gives
  `C2 = 3 -> 5 -> 4`, final `687.7`, `+8.1%`, and the locked `1 -> 4 -> 3 -> 5` detour.
- Add a pure-TypeScript `softassign-algo.ts` that mirrors the solver's log-sum-exp Sinkhorn
  passes, geometric schedule, diagonal exclusion, shortest-augmenting-path assignment (with
  ties within `1e-9` snapped before rounding), and `cheapest_merge` scan order. It is a
  visualization, not a second solver path.
- Add playback (Back, Step, Run or Pause, Reset), stage pills, a semantic matrix table with
  row and column sums, a cooling curve, candidate-merge rows with a reserved preview panel,
  statistics, and a polite live summary.
- Register the explainer and set `hasExplainer: true` on `docs/algorithms/softassign.md`.

## Non-goals

- No WASM call; the explainer never runs the Rust solver.
- No solver, CLI, API, WASM, or benchmark change, and no second production path. The
  explainer does not change how the solver breaks ties.
- No general Softassign playground, no uploaded or random instances, and no `tau_steps`,
  `sinkhorn_sweeps`, or coordinate controls.
- No runtime search: the exact optimum and the tied-cover count are pinned and verified by
  exhaustive enumeration in Vitest only.
- No 2-opt polish, because the solver ships none. The final stage says so.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `web-explainers`: add Softassign-specific requirements covering discoverability, the
  five-stage storyboard, the pinned fixture and its invariants, the Sinkhorn and rounding
  rules, the tie-break modes, the patcher rule and candidate inspection, honest statistics
  with one computed payoff per mode, and the Softassign controls' accessibility. The shared
  accessibility, responsive, reduced-motion, and determinism requirements apply unchanged.

## Impact

- New: `teeline-web/src/explainers/softassign-algo.ts`, `softassign.tsx`,
  `softassign-algo.test.ts`, and `teeline-web/tests/softassign.spec.ts`.
- Edited: `teeline-web/src/explainers/registry.ts` (entry, header count 25 -> 26),
  `teeline-web/src/nav-data.ts` (`EXPLAINER_SOLVERS`),
  `teeline-web/src/pages/algorithms/[id]/explainer/index.astro`,
  `teeline-web/src/styles/global.css` (`.softassign-root` in the paper-plate root list; `sa` already names Simulated Annealing),
  `teeline-web/tests/algorithms-index.spec.ts` (count 25 -> 26), `docs/web-design.md`
  (count 25 -> 26), and `docs/algorithms/softassign.md` (`hasExplainer: true`).
- Additive only. Inputs: issue #889, the chosen brainstormer concept ("Relax, Round, and
  Patch"), and the mockups and design note on `docs/softassign-explainer-mockups`. This
  change supersedes the note's dark indigo palette, its single `+8.1%` outcome, and the
  open questions it lists.
