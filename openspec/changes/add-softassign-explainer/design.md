# Design

## Context

See `proposal.md` (Why) and `specs/web-explainers/spec.md` for the behaviour contract.

The solver this explainer teaches (`src/tsp/softassign.rs`, `src/tsp/assignment.rs`, page
version 1.0.0):

- Dense `f32` cost matrix with a zero diagonal; `cmax` is the largest off-diagonal cost;
  `tau_max = cmax / 2`, `tau_min = cmax / 10000`.
- Schedule: `tau_k = tau_max * (tau_min / tau_max)^(k / (steps - 1))` for `k = 0..steps-1`.
- Per temperature, `sweeps` times: every `u_i = -tau * logsumexp_{j != i}((v_j - C_ij) / tau)`,
  then every `v_j = -tau * logsumexp_{i != j}((u_i - C_ij) / tau)`. Potentials are `f64` and
  persist across temperatures (warm start from the previous step). They start at `u = v = 0`
  (`softassign.rs` lines 144 to 155), so the first row pass normalizes the distance-derived
  weights `exp(-C_ij / tau_0)`. The input tour is never turned into a matrix: the solver
  uses the input order only for city ids and for its first progress snapshot.
- After the last step, `M_ij = exp((u_i + v_j - C_ij) / tau_final)` off the diagonal and `0`
  on it.
- Rounding: negate `M`, set the diagonal to `1e9`, and run the shortest-augmenting-path
  Hungarian. Ties resolve by scan order, lowest column first.
- Patching: `cheapest_merge` orders cycles by their lowest city id, rotates each to start at
  that city, scans cycle pairs, then cities in successor order, and keeps the first strict
  minimum `Delta`; the solver applies `succ.swap(a, b)` until one cycle remains. No 2-opt
  polish follows.

The explainer architecture is unchanged: a pure `*-algo.ts` simulation plus a Preact `*.tsx`
component inside `ExplainerPlate`, no `teeline-wasm` import, metadata in `registry.ts`, a
literal static import and `id === ...` branch in the Astro route, `EXPLAINER_SOLVERS` in
`nav-data.ts`, and `hasExplainer: true` on the docs page. GLS (`gls-algo.ts`, `gls.tsx`,
`gls.spec.ts`) is the closest reference for the frame model, the mode-dependent rebuild,
reserved preview space, and per-surface final-frame tests.

Inputs: issue #889, brainstormer Concept 1 ("Relax, Round, and Patch: The Softassign
Pipeline"), the mockups and design note on `docs/softassign-explainer-mockups`
(`docs/explainers/softassign/DESIGN.md`), and every lesson in
`docs/web-explainers/lessons.md` (see the table in Decision 6).

## Goals / Non-Goals

**Goals:**

- Show the pipeline's three representations (binary `P`, fractional `M`, cycle cover) in one
  matrix table and one map, so the visitor sees what each step changes.
- Make the misconception falsifiable on screen: the rounding returns 3 subtours, and the
  patcher's outcome depends on a direction it cannot change.
- Mirror the solver's Sinkhorn update order, schedule, diagonal exclusion, assignment scan
  order, and merge scan order exactly, so every value on screen is what those rules produce
  on these coordinates.

**Non-Goals:** see Decision 8.

## Decisions

### 1. Learning objective

After the last stage the visitor understands four steps:

1. Softassign replaces the binary constraints of a permutation matrix, where every tour is
   one corner of the Birkhoff polytope, with the polytope itself.
2. It starts from distance-derived weights `exp(-C_ij / tau)` with zero initial potentials
   and applies annealed Sinkhorn row and column normalization. This makes the matrix doubly
   stochastic, and it sharpens as `tau` falls.
3. It rounds the result exactly to a cycle cover that is not yet a tour.
4. It merges the cycles with successor swaps that never reverse a cycle.

The relaxation never normalizes the input tour's matrix `P`. `P` is already doubly
stochastic, so normalizing it would leave it unchanged, and the input tour does not enter
the relaxation at all. On this instance the direction tie
left by the relaxation alone decides between the optimum (`636.2`) and `+8.1%` (`687.7`).

It corrects two misconceptions: that rounding a relaxation produces a tour, and that the
patcher is a 2-opt local search that would repair a bad direction.

### 2. Storyboard

Five stages, 14 frames in each mode. Stages 1 to 3 (frames 1 to 7) are identical in both
modes; Stages 4 and 5 (frames 8 to 14) depend on the tie-break mode. Every derived value is
shown with the arithmetic that produced it (lesson 2026-12-13, "Test the rendered lesson").

| # | Stage | Frame kind | Visitor sees | What changes |
| --- | --- | --- | --- | --- |
| 1 | 1 Permutation Matrix | `permutation` | Map with the input tour `[0..7]` (arrows show direction), cost `857.1`; matrix `P` with `1` at `P[i, (i+1) mod 8]`, `0` elsewhere, the diagonal marked excluded; all row and column sums `1`. Copy: a tour is one permutation matrix with no fixed point. | Baseline representation. |
| 2 | 2 Sinkhorn Relaxation | `row-pass` | `tau_0 = 110.45`, sweep 1 of 16, after the row pass: rows `1.000`, columns `0.810` to `1.209`, max `0.273`. Copy: with `u = v = 0` the starting weights are `exp(-C_ij / tau_0)` from the distance matrix (off-diagonal `0.135` to `0.584`, row sums `1.859` to `2.702`), and the row pass rescales each row of those weights to `1`. It names the `u_i` update and the diagonal exclusion, and says `M` is built from the distances, not from `P`. | The `{0, 1}` constraint of `P` is replaced by distance-derived weights in `[0, 1]`. |
| 3 | 2 | `col-pass` | Sweep 1 after the column pass: columns `1.000`, rows `0.952` to `1.037`, max `0.257`. Copy: fixing columns unbalances rows. | The alternation is visible. |
| 4 | 2 | `sweep-end` | After sweep 16 at `tau_0`: rows and columns `1.000`, max `0.258`. Copy: `M` is now doubly stochastic, a point inside the Birkhoff polytope, still nearly uniform. | Balanced but diffuse. |
| 5 | 3 Annealing | `temp-step` (Hot) | Step 1 of 20 on the cooling curve, `tau = 110.45`, max `0.258`. The matrix is the frame 4 matrix; the copy says so and introduces the curve. | The schedule appears. |
| 6 | 3 | `temp-step` (Warm) | Step 5, `tau = 18.38`, max `0.745`; the three cluster blocks dominate, the largest cross-cluster entry is `0.227`. Steps 1 to 4 drawn as history. | Mass concentrates in the clusters. |
| 7 | 3 | `temp-step` (Cold) | Step 20, `tau = 0.0221`, max `1.000`; `{0,1,2}` and `{3,4,5}` entries `0.500`, `{6,7}` entries `1.000`, everything else `0.000`. Copy: still not a permutation. | Sharp, but fractional on the 3-city blocks. |
| 8 | 4 Hungarian Rounding | `tie` | `M[3][4]` and `M[3][5]` highlighted (both `0.500`, difference below `1e-12`); the block decomposition `M_C2 = 0.5 * P(3->4->5) + 0.5 * P(3->5->4)`; "4 cycle covers tie for the maximum score `5.000`"; the current mode's rule. No cover drawn yet. | The relaxation sits between corners. |
| 9 | 4 | `cover` | The mode's cover on the map with arrows and cycle labels; `succ`; cycle costs `193.15 + 194.83 + 201.95 = 589.94` (rounded-operand note); `589.9 < 636.2` because subtours are not a tour. | Rounding picks one corner. |
| 10 | 5 Subtour Patching | `merge-candidates` | `before merge 1`: candidate table (4 cheapest of all pairs), winner marked, winner arithmetic; cover and cost unchanged from frame 9. | The merge rule. |
| 11 | 5 | `merge-applied` | `after merge 1`: removed edges dashed, added edges solid; cost after the merge; 2 cycles; merges `1`. | First merge lands. |
| 12 | 5 | `merge-candidates` | `before merge 2`: candidate table for the 2-cycle cover. | The rule repeats. |
| 13 | 5 | `merge-applied` | `after merge 2`: one tour, its cost, merges `2`. | One tour. |
| 14 | 5 | `final` | Final tour vs the pinned optimum, gap, mode comparison table, direction rule. Other-orientation mode highlights the locked `1 -> 4 -> 3 -> 5` detour. | The payoff. |

**`P` and `M` are different objects.** Frame 1's `P` shows what one feasible point looks
like: a binary permutation matrix, a corner of the polytope. Frame 2 does not transform
`P`. Its `M` comes from the pinned distance matrix with zero initial potentials, so before
the first update every off-diagonal entry is `exp(-C_ij / tau_0)`. `P` is already doubly
stochastic, so Sinkhorn would leave it unchanged, and the input tour has no effect on any
Stage 2 to 4 value. Frames 1 and 2 never draw an arrow or transition from `P` to `M`. The
frame 2 copy names the relaxation as replacing `P`'s binary constraints, not as
normalizing `P`.

Why this order: the visitor must see a tour as a matrix (1) before a relaxed matrix means
anything (2); the row and column passes come before cooling so that "doubly stochastic" is
seen being enforced, not asserted; cooling (3) shows that sharpening stops at `0.5` on the
symmetric blocks; the tie (frame 8) is shown before the cover so that the rounding's choice
is visible as a choice; patching (5) then shows what that choice costs.

**Point-in-time state.** Each frame carries the state at its event boundary (lesson
2026-12-14, "Frame state is point-in-time"):

- Row-pass frames use the new `u` and the previous `v`; column-pass frames use both new.
- The cooling curve marks the current step; earlier steps are history, later steps are drawn
  as "not yet run". Stage 2 frames mark step 1 as current.
- Frame 8 shows no cover. Frame 9 is the first frame with `succ`, cycles, and cover cost.
- Candidate frames carry the pre-merge cover, cost, cycle count, and merge count, labelled
  `before merge k`. Applied frames carry the post-merge state, labelled `after merge k`.
- The final payoff appears only on frame 14.

**Frame 5 reuses frame 4's matrix.** It is kept because the Hot, Warm, Cold sequence reads as
three snapshots on one curve; the copy says the matrix is unchanged and that this frame only
places it on the schedule.

**The Birkhoff inset in the mockups is replaced** by the exact block decomposition on frame
8. A drawn polytope would be a schematic of an 8 x 8 object in 49 dimensions; the
decomposition is literal arithmetic that a test can check.

### 3. Pinned fixture and invariants

Pinned as constants in `softassign-algo.ts`, drawn in a `0 0 300 260` viewBox at the raw
coordinates so rendered endpoints can be asserted.

```ts
export const CITIES: [number, number][] = [
  [48, 58], [108, 42], [80, 108],     // C1
  [190, 68], [250, 50], [232, 116],   // C2
  [86, 198], [186, 212],              // C3
]
export const INPUT_ORDER = [0, 1, 2, 3, 4, 5, 6, 7]
export const TAU_STEPS = 20
export const SINKHORN_SWEEPS = 16
export const TIE_EPS = 1e-9
export const OPTIMAL_TOUR = [0, 1, 3, 4, 5, 7, 6, 2]   // verified in Vitest only
export const OPTIMUM = 636.1624941520236               // verified in Vitest only
export const SNAPSHOT_STEPS = { hot: 0, warm: 4, cold: 19 } // 0-based k
export const TIED_COVER_COUNT = 4                      // verified in Vitest only
```

Frame 8's "4 cycle covers tie" copy reads `TIED_COVER_COUNT`. The runtime module never
counts the covers. Invariant 8 confirms the constant by enumeration in Vitest.

The values below were recomputed for this plan from these coordinates with a script that
mirrors the solver's rules in `f64`. They are the source of truth for the tests.

**Distances and schedule.** `cmax = 220.9072` (`d(4, 6)`), `tau_0 = 110.4536`,
`tau_min = 0.022091`. Schedule (4 d.p.): `110.4536, 70.5500, 45.0624, 28.7827, 18.3844,
11.7427, 7.5004, 4.7907, 3.0600, 1.9545, 1.2484, 0.7974, 0.5093, 0.3253, 0.2078, 0.1327,
0.0848, 0.0541, 0.0346, 0.0221`. Input tour cost `857.1015` (`+34.73%` over the optimum).

**Sinkhorn snapshots.**

| Frame | `tau` | Max `M` | Row sums | Column sums |
| --- | --- | --- | --- | --- |
| Sweep 1 row pass | 110.4536 | 0.2726 | all 1.0000 | 0.8100 to 1.2087 |
| Sweep 1 column pass | 110.4536 | 0.2569 | 0.9521 to 1.0371 | all 1.0000 |
| Sweep 16 / Hot (k = 0) | 110.4536 | 0.2580 | max error 2.2e-16 | max error 2.2e-16 |
| Warm (k = 4) | 18.3844 | 0.7445 | max error 6.1e-5 | max error 4.4e-16 |
| Cold (k = 19) | 0.022091 | 1.0000 | max error 1.3e-13 | max error 1.3e-13 |

Warm's largest cross-cluster entry is `M[2][6] = 0.2273`. Cold's largest cross-cluster entry
is below `1e-200`; every within-block entry of `C1` and `C2` lies in `0.5 +/- 1e-12`, and
`|M_ij - M_ji| < 1e-12`.

**Why the tie is exact.** `C` is symmetric, so the entropic Sinkhorn solution is symmetric
(`M = M^T`). A symmetric, doubly stochastic 3 x 3 block with a zero diagonal has
`a + b = a + c = b + c = 1`, so every entry is `0.5`. Moving a coordinate changes the costs
but not this algebra, so no 3-city cluster can avoid the tie.

**Rounding.** `roundCover` snaps `M` to the `TIE_EPS` grid (`round(M / TIE_EPS) * TIE_EPS`),
negates it, sets the diagonal to `1e9`, and runs a direct port of `min_cost_assignment`
(1-indexed potentials, lowest-column scan). Snapping makes ties exact, so the port's
lowest-column rule decides them in every JavaScript engine instead of last-ulp noise. The
result is `succ = [1,2,0,4,5,3,7,6]`. `Other orientation of C2` reverses the cycle through
city 3 in that cover: `succ = [1,2,0,5,3,4,7,6]`.

Evidence that the default matches the shipped solver on this instance: at planning time,
`teeline solve softassign --no-seed` on an `EXPLICIT FULL_MATRIX` file of these unrounded
distances (native build) returned `[0,1,3,4,5,7,6,2]` at `636.1625` after 2 merges. Without
snapping, an `f64` simulation lands on `[3,5,4]` and an `f32`-quantized one on `[3,4,5]`.
The solver does not snap, so its choice on this near-tie is last-ulp noise that happens to
agree with scan order here. The copy says so (spec: "The default matches the solver on this
instance").

**Cover.** Both modes: `C1` `193.1538`, `C2` `194.8332`, `C3` `201.9505`, total `589.9375`;
assignment score `sum M[i][succ i] = 5.000` (within `1e-9`). Exactly 4 derangements reach that
score (two orientations of `C1` times two of `C2`); two give `0.0%` and two give `+8.1%`. Only
the two modes that keep `C1 = 0 -> 1 -> 2` are shown.

**Patching trace, `Solver scan order`.**

| Merge | Candidates | Top 4 (`Delta`) | Applied | Removed | Added | Cost after | Cycles after |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 21 | `swap(1,5)` +102.7590, `swap(1,6)` +104.5708, `swap(5,6)` +108.1770, `swap(1,3)` +124.9365 | `swap(1,5)` | `1->2`, `5->3` | `1->3`, `5->2` | 692.6965 | `[0,1,3,4,5,2]`, `[6,7]` |
| 2 | 12 | `swap(5,6)` -56.5340, `swap(5,7)` +62.7650, `swap(1,7)` +114.6007, `swap(2,6)` +133.2261 | `swap(5,6)` | `5->2`, `6->7` | `5->7`, `6->2` | 636.1625 | one tour `[0,1,3,4,5,7,6,2]` |

Final `636.1625`, gap `0.0000` (`0.0%`). Winner margins: `1.812` and `119.299`.

**Patching trace, `Other orientation of C2`.**

| Merge | Candidates | Top 4 (`Delta`) | Applied | Removed | Added | Cost after | Cycles after |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 21 | `swap(1,6)` +104.5708, `swap(3,7)` +108.1770, `swap(1,3)` +125.9745, `swap(1,4)` +131.3094 | `swap(1,6)` | `1->2`, `6->7` | `1->7`, `6->2` | 694.5084 | `[0,1,7,6,2]`, `[3,5,4]` |
| 2 | 15 | `swap(1,5)` -6.7736, `swap(1,4)` +10.5251, `swap(1,3)` +37.6368, `swap(7,3)` +108.1770 | `swap(1,5)` | `1->7`, `5->4` | `1->4`, `5->7` | 687.7348 | one tour `[0,1,4,3,5,7,6,2]` |

Final `687.7348`, gap `+51.5723` (`+8.11%`). Winner margins: `3.606` and `17.299`. The
detour `1 -> 4 -> 3 -> 5` costs `268.6` where the optimum's `1 -> 3 -> 4 -> 5` costs
`217.1`; the difference is the reversed segment `4, 3`.

**Arithmetic lines (exact display strings, 2 d.p.).** Edge lengths: `d(1,2) 71.69`,
`d(6,7) 100.98`, `d(1,7) 187.04`, `d(6,2) 90.20`, `d(5,4) 68.41`, `d(1,4) 142.23`,
`d(5,7) 106.45`, `d(5,3) 63.78`, `d(1,3) 86.02`, `d(5,2) 152.21`.

| Line | Display | Rounded operands re-add to |
| --- | --- | --- |
| Cover | `193.15 + 194.83 + 201.95 = 589.94` | 589.93 (rounded note shown) |
| Scan, merge 1 | `86.02 + 152.21 - 71.69 - 63.78 = +102.76` | +102.76 |
| Scan, merge 2 | `106.45 + 90.20 - 152.21 - 100.98 = -56.53` | -56.54 (rounded note shown) |
| Other, merge 1 | `187.04 + 90.20 - 71.69 - 100.98 = +104.57` | +104.57 |
| Other, merge 2 | `142.23 + 106.45 - 187.04 - 68.41 = -6.77` | -6.77 |

At one decimal the operands drift further (`+104.5` against `+104.6`), which is why
arithmetic lines use two decimals. Headline costs and gaps use one decimal.

**Invariants `softassign-algo.test.ts` asserts:**

1. `CITIES` has 8 entries; `cmax`, `tau_0`, `tau_min`, and all 20 schedule values match
   above (to `1e-4`); the input tour cost is `857.1015` (to `1e-3`).
2. `P` for `INPUT_ORDER` is a 0/1 matrix with one `1` per row and column and a zero
   diagonal.
3. Every `M` on every frame is finite, non-negative, has an exact `0` diagonal, and matches
   the snapshot table (max entry and sum ranges to `1e-4`).
4. Cold row and column sums are within `1e-9` of `1`; Cold `C1`/`C2` entries are within
   `1e-12` of `0.5`; Cold is symmetric within `1e-12`.
5. Frame 8's decomposition: `M_C2 = 0.5 * P(3->4->5) + 0.5 * P(3->5->4)` within `1e-12`.
6. `roundCover` returns `[1,2,0,4,5,3,7,6]` in scan-order mode and `[1,2,0,5,3,4,7,6]` in
   other-orientation mode; both are derangements with exactly 3 cycles (`3 + 3 + 2`) and
   cover cost `589.9375`.
7. The rounded cover is stable under the snapped tie: rounding a copy of Cold `M` with
   `M[3][5]` raised and with `M[3][4]` raised by `1e-13` (below `TIE_EPS`) still returns
   `[1,2,0,4,5,3,7,6]`.
8. The assignment port matches brute force on the snapped `-M`: over all 8! permutations
   with the diagonal penalty, the minimum equals the port's cost, and exactly
   `TIED_COVER_COUNT = 4` derangements reach the maximum score `5` (within `1e-9`).
   Test-only enumeration.
9. Both patching traces match the tables above: candidate counts, the top-4 rows in order
   with their removed and added edges and `Delta` (to `1e-3`), the applied swap, cost after,
   and cycles after; each winner is the first strict minimum in the solver's scan order and
   has a margin of at least `1` (so `f32` rounding could not change it).
10. Final tours and payoffs: scan order `[0,1,3,4,5,7,6,2]`, `636.1625`, gap `0`;
    other orientation `[0,1,4,3,5,7,6,2]`, `687.7348`, gap `+51.5723`, `+8.11%`.
11. `OPTIMUM` and `OPTIMAL_TOUR` match an exhaustive search over the 7!/2 distinct tours
    (test-only), and the cover cost is strictly below `OPTIMUM`.
12. The five arithmetic lines render exactly the strings in the table above, the two
    residue lines carry the rounded-operand note and the other three do not, and nonzero
    deltas keep their sign.
13. `softassign-algo.ts` imports neither `teeline-wasm` nor a solver binding and contains no
    permutation enumeration (a source check for recursive permutation helpers or `8!`/`5040`
    loops).
14. Sinkhorn starts from distance-derived weights, not from `P`:
    - With `u = v = 0`, the pre-update matrix equals `exp(-C_ij / tau_0)` off the diagonal
      to `1e-12`, with entries `0.1353` to `0.5842` and row sums `1.8587` to `2.7025`.
    - The pre-update matrix differs from `P(INPUT_ORDER)`; for example `W[0][1] = 0.5700`
      where `P[0][1] = 1`.
    - The sweep 1 row-pass matrix equals that matrix with each row divided by its sum, to
      `1e-12`.
    - `sinkhornTrace` takes only the cost matrix and the schedule, so its signature
      accepts no tour.
    - Building the frames with frame 1's tour replaced by `[0,2,4,6,1,3,5,7]` (a test-only
      parameter) gives frames 2 to 9 deep-equal to the default, so the input tour does not
      reach the relaxation or the rounding.

### 4. Interaction model

- **Changeable:** stage (pills), playback (Back, Step, Run or Pause, Reset), tie-break mode
  (radio group, default `Solver scan order`), and the inspected candidate row.
- **Pinned for reproducibility:** coordinates, input order, unrounded distances,
  `tau_steps = 20`, `sinkhorn_sweeps = 16`, `TIE_EPS`, the assignment scan order, and the
  merge scan order. There is no random number generator and no seed control.
- **Rebuilds:** changing the mode pauses playback. On Stages 4 and 5 it rebuilds frames 8 to
  14 and returns to frame 8. On Stages 1 to 3 it keeps the frame. The Sinkhorn trace is
  computed once at module load (20 x 16 sweeps on 8 cities); modes share it.
- **Candidate rows:** shown on frames 10 to 13. On candidate frames the rows describe the
  current cover; on applied frames they describe the cover before that merge, and the winner
  reads `applied`. Hover (only under `(hover: hover)`), focus, click, Enter, and tap preview a
  row; click, Enter, or tap pins it. The preview renders in a reserved panel below the table,
  never on the main map, so it never overlays a post-merge map and never moves the rows or
  controls. The panel's structure is the same in every state: a mini-map (fixed `300 x 260`
  viewBox at a fixed aspect ratio and full panel width), a one-line caption naming the cover
  it describes (`Preview on the cover before merge k`, `text-overflow: ellipsis`), and one
  arithmetic line. The mini-map is always rendered. With no row inspected it previews the
  cheapest swap on a `before merge k` frame and the applied swap on an `after merge k` frame;
  inspecting a row replaces only the mini-map's edges and the text. The arithmetic line's
  box reserves two lines (`min-height: 2lh`) because the longest line wraps once at 254 px.
  The panel therefore has the same height for the default state and all four rows, at 320
  px and at 390 px. Task 4.7 asserts this.
- **Reduced motion:** with `prefers-reduced-motion: reduce`, Run jumps to frame 14 of the
  current mode.
- **Narrow layout:** at 390 px and 320 px, a compact playback row (Back, Step, Run or Pause)
  sits directly below the stage copy so advancing stays beside the explanation (lesson
  2026-12-14, "Preserve required interactions"); Reset and the mode selector follow.
- On load: scan-order mode, frame 1, paused, no row inspected.

### 5. Visual language

Paper plate inside the Night Atlas shell (resolves the mockup note's Open Question 2). The
component uses only the `--plate-*` variables from `.plate--paper` and hardcodes no hex
values. The mockups' near-black canvas, indigo ramp, and categorical palette are superseded;
`docs/web-design.md` forbids an indigo accent.

- **Matrix table.** A semantic `<table>` with a caption naming the frame
  (`M after the sweep 1 row pass, tau = 110.45`), a header row of city ids, row headers, a
  `row sum` column, and a `col sum` footer row. Diagonal cells show `x` with the visually
  hidden label `excluded`. Sums sit on the plain plate background in `--plate-positive`
  (4.69:1) with the word `balanced` when within `0.0005` of `1`, otherwise in
  `--plate-accent` (4.75:1); colour is never the only signal. One formatter `fmtCell`
  renders three decimals (`0.258`, `1.000`).
- **Heatmap ramp and contrast.** The fill is
  `color-mix(in oklab, var(--plate-ink) p%, var(--plate-bg))`, and the ramp has two bands
  chosen so every cell's text meets WCAG AA (4.5:1). The band is picked from the displayed
  value `w = Number(fmtCell(v))`, so cells that render as `0.500` all fall in the same band
  even when their unrounded values sit either side of `0.5`.
  - Light band, `w <= 0.500`: `p = 80 * w` (0% to 40%), with text in `--plate-ink`.
    Contrast is at least 5.28:1 at 40%.
  - Dark band, `w > 0.500`: `p = 64 + 52 * (w - 0.5)` (64% to 90%), with text in
    `--plate-bg`. Contrast is at least 5.07:1 at 64%.

  The jump from 40% to 64% at `0.5` is deliberate: it marks a majority entry. The ratios
  come from an oklab mix of `#1e241f` and `#f2ede3` computed at planning time. The
  previous continuous `v * 85%` ramp gave about 2.8:1 on the Warm entries `0.514` and
  `0.547` with `--plate-bg` text, which is why it was replaced. Tasks 4.6 and 4.8 measure
  the rendered contrast of every cell.
- **Highlights.** Tied cells on frame 8 get a `--plate-accent` outline and a `tie` badge;
  the cells chosen by `succ` on frame 9 get an ink outline.
- **Which panels each frame shows.** The matrix table renders on frames 1 to 9. On Stage 5
  (frames 10 to 14) `frame.matrix` is `null` and the table is not rendered; the candidate
  table and preview panel take its place. The cooling curve renders on frames 2 to 7 only.
  The map, the stage copy, the statistics, and the playback controls render on every frame.
  On narrow screens the compact playback row sits above the map, so these panels
  appearing and disappearing between frames never moves the advancing controls.
- **Map.** Cities as ink dots (radius 5) with id labels; directed edges with arrowheads,
  because direction is the lesson. Each edge is a `<line>` whose `x1,y1,x2,y2` are the raw
  city coordinates. The arrowhead is a `<marker>` on `marker-end` with `refX` set so its
  tip sits just outside the target city's dot (offset by the dot radius plus 1 in marker
  units, with `markerUnits="userSpaceOnUse"`). The geometry is never shortened, so the
  coordinate assertions in task 4.3 hold literally. The locked detour is a `<path>` whose
  `d` vertices are the raw coordinates of its cities. `C1` ink solid, `C2` `--plate-accent` solid, `C3` ink long-dash;
  each cycle has a `C1`/`C2`/`C3` label at its centroid. Removed edges `--plate-negative`
  dashed, labelled `removed`; added edges `--plate-positive` solid with a `+` tick,
  labelled `added`. The final tour is ink; the other-orientation detour `1 -> 4 -> 3 -> 5` is
  `--plate-accent`, thicker, labelled `locked detour`.
- **Cooling curve.** Log-scale `tau` against step 1 to 20; history steps filled, the current
  step a larger ring with a vertical rule, later steps hollow and labelled `not yet run`.
  Endpoint labels `tau_0 110.45` and `tau_min 0.0221` sit on opposite sides and must not
  overlap each other or the current-step label.
- **Candidate table.** Semantic table, columns `Swap`, `Removed`, `Added`, `Delta`,
  `Verdict` (`cheapest`, `not cheapest`, `applied`), 4 rows, caption
  `4 of N candidates, cheapest first; the solver applies the first strict minimum in scan
  order`.
- **Mode comparison table (frame 14).** Columns `Tie-break`, `C2`, `Cover`, `Merges`,
  `Final`, `Gap`; 2 rows; the current mode row marked `current`.
- **Statistics.** Tabular mono numbers in a 2 x 4 grid: stage, `tau` (step k of 20),
  max `M`, row-sum range, column-sum range, cycles, cost (tour, cover, or merged cover,
  labelled), merges. Fields not yet defined on a frame read `not yet` rather than a number.
  Gap appears on frame 14 only. Deltas carry an explicit sign and a word (`longer`,
  `shorter`).
- **Narrow layout.** One column, in this order: stage pills (wrapping), stage copy, the
  compact playback row, map, matrix table, curve, candidate table, preview panel,
  statistics (2 columns), legend, then Reset and the mode selector. Tap targets are at least
  44 x 44 px.
- **Available width.** At a 320 px viewport the explainer gets 254 px:
  - 320 px, less 48 px for `<main class="px-6">`, is 272 px;
  - less 2 px for the plate's 1 px borders is 270 px;
  - less 16 px for `ExplainerPlate`'s inner `p-2` is 254 px.

  At 390 px the same arithmetic gives 324 px. `.plate--paper` is `overflow-hidden`, so
  anything wider than this is clipped silently rather than scrolling the page.
- **Matrix table fit.** The 10-column table (row header, 8 cities, `row sum`) at 11 px mono
  with `0.258`-style cells and the inline `balanced` sum word needs about 435 px, which fits
  neither width. So the table sits
  in a scroll container: `<div class="sa-matrix-scroll" role="region" tabindex="0"
  aria-label="Matrix M, scrolls horizontally">` with `overflow-x: auto` and
  `max-width: 100%`. The container's own box stays inside the plate's content box, and the
  row-header column is `position: sticky; left: 0`, so the city id stays visible while
  scrolling. Above 435 px of content width the table fits and the container does not
  scroll. The container is keyboard focusable, so the hidden columns are reachable without
  a pointer. Tasks 4.6 and 4.8 check three things at 320 px and 390 px:
  - the container's right edge is at or inside the plate content box's right edge;
  - after scrolling the container to its end, the last column's right edge is at or inside
    the container's right edge;
  - no element inside `.plate--paper` extends past the plate content box, except content
    inside the scroll container.
- **Accessibility.** SVG map, curve, and preview mini-map are `aria-hidden`; tables carry the
  data; a visually hidden summary is the only polite live region; stage pills and candidate
  rows are native buttons with `aria-pressed`; the mode selector is a `fieldset` with a
  `legend`; a stage jump moves focus to the stage heading without announcing the stage twice.

### 6. Honesty rule

Every matrix entry, sum, temperature, cost, `Delta`, count, verdict, and gap comes from
`softassign-algo.ts`; no number is typed into copy. Copy strings are templates filled from
the current frame's stage, kind, and trace. Frame builders derive verdicts (`cheapest`,
`applied`, `balanced`), counts, and cycle lists from the trace and never set them as
literals. The view reads displayed values from the frame or the payoff and never recomputes
them. One module of formatters serves every surface:

- `fmtCell`: three decimals.
- `fmtTau`: two decimals at `tau >= 1` and three significant figures below, so `110.45`,
  `18.38`, `0.797`, `0.0221`.
- `fmtCost`: one decimal.
- `fmtDelta` and `fmtPct`: keep a nonzero value's sign and render an exact zero as `0.0` /
  `0.0%`.

The matrix caption, statistics, cooling-curve labels, and live summary all use `fmtTau`,
so a temperature never renders two ways.

Copy states rules, not coincidences. The direction rule ("a successor swap keeps every
cycle's direction") is the algorithm's rule and appears in both modes. The outcome note is
gated on the trace: scan-order mode says the merges reached the optimum here without
reversing a cycle because `C1` and `C2` already turn the same way on screen (signed areas
`+1756` and `+1818`, computed); other-orientation mode says `C2` turns the other way and the
patcher cannot flip it. Neither note claims the outcome generalizes.

**Final payoff.** `buildFrames(mode)` returns `{ frames, payoff }`, where `payoff` is
`{ mode, inputCost, coverCost, finalCost, optimum, gapAbs, gapPct, merges, finalTour, c2 }`,
computed once. The mode comparison table reads both modes' payoffs. Four surfaces report it
on frame 14, and Playwright asserts each in each mode:

| Mode | Statistics | Comparison line | Mode table | Live summary |
| --- | --- | --- | --- | --- |
| `Solver scan order` | `softassign final stats @scan` | `softassign final comparison @scan` | `softassign final mode-table @scan` | `softassign final summary @scan` |
| `Other orientation of C2` | `softassign final stats @other` | `softassign final comparison @other` | `softassign final mode-table @other` | `softassign final summary @other` |

Expected: scan `636.2 vs optimum 636.2, 0.0, 0.0%`; other
`687.7 vs optimum 636.2, +51.6, +8.1%`.

**Unreachable in the UI, covered in Vitest:** the two other tied covers (`C1` reversed),
the f32-versus-f64 sensitivity of the unsnapped tie (invariant 7 checks stability under
sub-`TIE_EPS` perturbation), a merge tie (a uniform-matrix case mirroring the solver's
`patching_breaks_ties_on_the_lowest_ids` test), and an all-zero Cold row (diagonal still
forbidden, mirroring `rounding_forbids_self_loops_when_scores_are_all_zero`).

**Lessons applied.**

| Lesson | Where |
| --- | --- |
| 2026-12-13 Assert the final-frame payoff in every surface | Decision 6 payoff table; task 4.4 |
| 2026-12-13 Test the rendered lesson | Rendered detail below; task 4.3 |
| 2026-12-14 Frame state is point-in-time | Decision 2 point-in-time list; tasks 1.6, 4.5 |
| 2026-12-14 Verification searches only in tests | Invariants 8, 11, 13; task 1.7 |
| 2026-12-14 Frame-derived copy and arithmetic | Arithmetic table; gated outcome note; tasks 1.8, 2.5 |
| 2026-12-14 Rendered structure and geometry | Semantic tables; curve labels; task 4.6 |
| 2026-12-14 Preserve interactions, reserved preview | Decision 4 candidate rows; task 4.7 |
| 2026-12-14 Re-check adjacent contracts | Task 5.3 |

**Rendered lesson.** Asserted in the browser on frame 11 in other-orientation mode: the
removed edge `6 -> 7` is drawn dashed from `(86,198)` to `(186,212)`, the added edge
`1 -> 7` from `(108,42)` to `(186,212)`, and the callout contains
`187.04 + 90.20 - 71.69 - 100.98 = +104.57` and names the rule ("swap the successors of 1
and 6"). On frame 14 in the same mode, the locked detour path passes `(108,42)`, `(250,50)`,
`(190,68)`, `(232,116)` in that order, and the copy names the direction rule. These are the
literal `x1,y1,x2,y2` and `d` values, because arrowheads are offset by the marker's `refX`
and the line geometry is never shortened (Decision 5, Map).

### 7. Registration checklist

- `teeline-web/src/explainers/registry.ts`: add `softassign` to `EXPLAINER_META` (title
  `Softassign: Interactive Explainer | Teeline`, a description naming Sinkhorn, rounding,
  and patching, `backLabel: 'Softassign'`); header comment 25 -> 26. `EXPLAINER_IDS`
  derives from it.
- `teeline-web/src/pages/algorithms/[id]/explainer/index.astro`: a literal static import of
  `SoftassignExplainer` from `../../../../explainers/softassign` and
  `{id === 'softassign' && <SoftassignExplainer client:visible />}`.
- `teeline-web/src/nav-data.ts`: add `'softassign'` to `EXPLAINER_SOLVERS`
  (`SOLVER_META.softassign` already exists).
- `teeline-web/src/styles/global.css`: add `.softassign-root` to the
  `.plate--paper :is(...)` root list.
- `docs/algorithms/softassign.md`: `hasExplainer: true`, which renders the docs CTA. Page
  metadata only, so no version bump or changelog row (the GLS and POPMUSIC precedent).
- `teeline-web/tests/algorithms-index.spec.ts`: explainer count 25 -> 26;
  `docs/web-design.md` section 8: "25 Preact explainers" -> 26.
- The algorithms index and sidebar derive from the registry; `nav-data.test.ts` and
  `explainer-plates.spec.ts` cover them.

### 8. Non-goals

No WASM call; no solver, CLI, API, WASM, or benchmark change; no change to how the solver
breaks ties; no general playground; no arbitrary or uploaded instances; no schedule,
sweep, or coordinate controls; no 2-opt polish; no runtime search or enumeration. The footer
states the teaching simplifications: `f64` distances where the solver uses `f32`, ties
snapped at `1e-9`, and the second mode as a pinned alternative rounding, not a solver option.

### 9. Pure simulation and frame model

`softassign-algo.ts` owns the fixture, `dist`, `tourCost`, `permutationMatrix`,
`geometricSchedule`, `sinkhornTrace` (records the sweep 1 row and column passes, the end of
sweep 16 at each snapshot step, and the final `u`, `v`), `scoresFrom(u, v, tau)`,
`roundCover(M, mode)` (snap, negate, diagonal `1e9`, assignment port, optional `C2`
reversal), `cyclesOf` (lowest-id rotation and order), `cheapestMergeCandidates` (all pairs in
solver scan order with `Delta`, removed, added), `applyMerge`, the formatters, and
`buildFrames(mode): { frames: Frame[]; payoff: FinalPayoff }`.

Each `Frame` carries:

- `index`, `stage`, `kind`, and `label` (`before merge 1`, `Warm, step 5 of 20`);
- `tau` and `step`;
- the matrix to display (frames 1 to 9; `null` on frames 10 to 14), with row and column
  sums, the max entry, and highlighted cells;
- the current tour or cover (`succ`, cycles, cost) and the merge count;
- candidate rows (top 4 plus the total count) on frames 10 to 13, and the preview panel's
  default swap (cheapest on `before`, applied on `after`);
- the applied merge with its arithmetic;
- the cooling-curve state (frames 2 to 7; `null` otherwise);
- the copy-template inputs;
- the payoff, on frame 14 only.

### 10. Corrections to the mockup design note

- Outcome: the note presents `+8.1%` as Softassign's result. It is one of two pinned tie-break
  modes; the default (scan order, matching the native solver run) reaches the optimum.
- Open Question 1 (tie-break): resolved by `TIE_EPS` snapping plus the scan-order port, and
  a second explicit mode. A coordinate perturbation cannot break the tie (Decision 3).
- Open Question 2 (surface): resolved to the paper plate with `--plate-*` tokens.
- Open Question 3 (sweep granularity): three Stage 2 frames (sweep 1 row, sweep 1 column,
  sweep 16) and three Stage 3 snapshots (steps 1, 5, 20); 14 frames in total.
- Stage 2 row-sum range: the note's `0.95 to 1.04` is the column-pass frame; the row pass
  shows rows at `1.000` and columns `0.810 to 1.209`.
- The Birkhoff polytope inset becomes the exact block decomposition on frame 8.

## Risks / Trade-offs

- **The default outcome is the optimum, which might read as "the patcher is fine".** -> The
  mode selector is on screen from frame 1, frame 8 names the tie before any cover is drawn,
  and frame 14's comparison table shows both outcomes side by side with the direction rule.
- **"Matches the solver" could stop being true** if the solver's float path changes. ->
  The copy claims only the scan-order rule and qualifies the near-tie as float-sensitive; no
  test asserts what the Rust solver returns. Follow-up suggestion, not part of this change: a
  solver-side note or test on symmetric orientation ties.
- **`f64` here, `f32` in the solver.** -> All non-tie decisions have margins of at least
  `1.8` (invariant 9); `f32` rounding on these lengths is below `1e-4`. The only
  precision-sensitive decision is the tie, which `TIE_EPS` makes explicit.
- **The 10-column table does not fit the 254 px or 324 px plate content box.** The plate's
  `overflow-hidden` would clip it silently. -> An explicit, focusable `overflow-x: auto`
  region with a sticky row-header column. Geometry tests check that the region sits inside
  the plate content box and that the table's last column can be scrolled into view. A
  check that only looks at the viewport would miss clipping inside `.plate--paper`.
- **Heatmap text contrast.** -> A two-band ramp with a measured minimum of 5.07:1, banded
  on the displayed value, plus a rendered-contrast test over every matrix cell.
- **Frame 5 repeats frame 4's matrix.** -> The copy says so; it frames the schedule.
- **Rounded operands that do not re-add.** -> Two decimals, a frame-derived rounded-operand
  note on the two residue lines, and exact-string tests.

## Migration Plan

Additive: a new explainer module, component, tests, registry entry, route branch, nav entry,
plate root class, count bumps, and a docs flag. Rollback is reverting those edits.
