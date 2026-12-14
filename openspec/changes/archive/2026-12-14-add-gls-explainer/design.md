# Design

## Context

See `proposal.md` (Why) and `specs/web-explainers/spec.md` for the behaviour contract.

The solver this explainer teaches (`src/tsp/guided_local_search.rs`, page version 1.0.0):

- Seed: the warm start or an `nn` tour, improved by the GLS inner loop with `lambda = 0`, so
  the first penalty lands on a true-cost 2-opt local optimum.
- Inner loop (`local_search`): best-improvement 2-opt under
  `h = g + lambda * sum(p_e)`. The move set is every position pair `i` in `0..n`, `j` in
  `i+2..n`, skipping `(0, n-1)`; for `n = 10` that is 35 moves. A move is kept only when
  `Delta g + lambda * Delta p < -1e-9`; the best move is the smallest `Delta h`, ties broken
  by the smallest `(i, j)`. `Delta p` is the penalty of the two added edges minus the two
  removed edges.
- Epoch: utilities `c_e / (1 + p_e)` over the tour's edges; every edge whose utility
  `==` the maximum gets `+1` (tie-all); then `lambda = alpha * g(s) / n` from the current
  tour; then the inner loop; then `best` is replaced only if `g < best_g - 1e-9`.
- Penalties live in a symmetric `n * n` array, so they belong to the city pair and survive
  segment reversals and the edge leaving the tour.
- Finish: `two_opt::solve` on `best` with no penalties. That polish may use a candidate list
  and skips the closing-edge move, so the solver compares rather than assumes the cost.

The explainer architecture is unchanged: a pure `*-algo.ts` simulation plus a Preact
`*.tsx` component inside `ExplainerPlate`, no `teeline-wasm` import, metadata in
`registry.ts`, a literal static import and `id === ...` branch in the Astro route,
`EXPLAINER_SOLVERS` in `nav-data.ts`, and `hasExplainer: true` on the docs page. POPMUSIC and
LK are the closest references for the frame model, the pinned fixture, and the per-surface
final-frame tests.

Inputs: the concept chosen from `explainer-brainstormer` (Concept 1, "The Tilted Cost
Landscape", with Concept 3's swap arithmetic folded into Stages 1, 3 and 4), the wireframes
and design note on `docs/gls-explainer-mockups` (`docs/explainers/gls/DESIGN.md`), and
`docs/web-explainers/lessons.md` (both 2026-12-13 lessons apply; see Decision 6).

## Goals / Non-Goals

**Goals:**

- Make the moment GLS accepts a worse tour visible as arithmetic, not as luck: one refund of
  `lambda` turns `Delta g = +20.8` into `Delta h = -3.6`.
- Keep `s` and `best` visibly separate so the visitor never infers that `g` falls on every
  epoch.
- Mirror the solver's move set, tie-break, tie-all rule, `lambda` timing, pair-keyed
  penalties, and strict best update exactly, so every verdict on screen is the verdict the
  solver's rule produces on these coordinates.

**Non-Goals:** see Decision 8.

## Decisions

### 1. Learning objective

After the last stage the visitor understands how an edge-keyed penalty field, scaled by
`lambda = alpha * g / n`, raises the augmented cost `h(s) = g(s) + lambda * sum(p_e)` so
that deterministic 2-opt accepts a true-cost-worsening move (`Delta g > 0`), while `best`
stays protected under `argmin_g` and a final unpenalized polish returns it.

It corrects the misconception that a metaheuristic must accept worse tours at random (as
Simulated Annealing does) to escape a local optimum. GLS has no random choice anywhere; the
worse move wins because removing a penalized edge refunds `lambda`.

### 2. Storyboard

Six stages. Each removes one wrong belief on the way to the aha in Stage 4, and every
derived value is shown with the arithmetic that produced it (lesson 2026-12-13, "Test the
rendered lesson").

| Stage | Visitor sees | What changes from the previous stage |
| --- | --- | --- |
| 1 Local Optimum | `s0` on the map with every edge length, `g = 814.4`, `lambda = 0`, `h = g`, and the swap strip with the four cheapest of the 35 moves (`+14.4`, `+20.8`, `+24.6`, `+24.8`), all `rejected`. Copy: "every 2-opt move raises `g`; plain 2-opt is stuck." | Baseline: the visitor sees the trap. |
| 2 Edge Utilities | Utility table for the 10 edges of `s0`. Frame 2a ranks them; `(0,9)` is the unique maximum at `116.73`. Frame 2b applies `p(0,9): 0 -> 1`, draws the `p=1` badge, and shows `116.73 / (1 + 1) = 58.36`. Copy names the tie-all rule. `lambda` is still `0` (the solver computes it after penalizing), so `h = g`. | The objective moves from edge length to penalty-discounted utility. |
| 3 Penalty Field | `lambda = 0.30 * 814.4 / 10 = 24.43`, `h = 814.4 + 24.43 * 1 = 838.8` drawn above `g` on a two-bar gauge. The swap strip gains `lambda * Delta p` and `Delta h` columns: only the two rows that remove `(0,9)` get `-24.43`; `+20.8` becomes `-3.6` and `+24.8` becomes `+0.3`. | The penalty becomes a cost, and the refund is visibly selective. |
| 4 Escape Move | Frame 4a draws `(0,9)` and `(2,6)` dashed as removed and `(0,2)` and `(6,9)` as added, with the callout `Delta h = +20.8 + 24.43 * (-1) = -3.6`; `h 838.8 -> 835.2`, `g 814.4 -> 835.2`, `best 814.4`. Frame 4b closes Epoch 1: no further move has `Delta h < 0`, and the best verdict reads `835.2 is not below 814.4; best unchanged`. The chart shows its first `g` point above `best`. | The aha: a worse tour is accepted by a deterministic rule, and `best` does not move. |
| 5 Cascade and Best Tracking | Epochs 2 to 6, one event per frame. Epoch 2 penalizes `(0,2)` and runs three moves (`+2.9`, `-54.4`, `-45.6`) to `738.2` (`-9.4%`); `best` drops to `738.2`. The first move's callout notes that undoing Epoch 1 scores only `-20.8` (`Delta p = 0`: removing `(0,2)` refunds `lambda` but re-adding `(0,9)` charges it), so it loses to `-22.2`. Epoch 3 penalizes `(0,1)`, no move. Epoch 4 penalizes `(5,7)` and moves up to `748.2` while `best` stays `738.2`. Epoch 5 penalizes `(1,7)` and moves back to `738.2`; the verdict says "equal to best, not strictly lower". Epoch 6 penalizes `(3,5)`, no move. | `s` wanders under `h`; `best` only steps down. |
| 6 Final Unpenalized Polish | Frame 6a runs 2-opt on `best` with `p = 0`: 0 moves, smallest `Delta g = +10.0`. Frame 6b is the summary: `738.2` against `s0 = 814.4` (`-76.2`, `-9.4%`), the note that `738.2` is the exact optimum of these 10 cities, why production still polishes (a penalty can block a true-cost improvement during the search), and the post-run utility table with on-tour penalized edges `(0,1)` `114.0 -> 57.0`, `(5,7)` `98.2 -> 49.1`, and `(3,5)` `93.9 -> 47.0` (`p = 1` each), plus the three off-tour penalties `(0,9)`, `(0,2)`, `(1,7)`. | Closes the loop: the returned tour is judged by `g` alone. |

Frame rule (all `alpha`): Stage 1 has 1 frame; Stage 2 has 2; Stage 3 has 1; Stage 4 has one
frame per Epoch 1 move (or one "no move" frame) plus a close frame; Stage 5 has, per epoch
2 to 6, one penalty frame, one frame per move, and a close frame; Stage 6 has 2. At `alpha =
0.30` that is 23 frames, at `0.10` it is 19, and at `0.80` it is 25. `no-move` is emitted
only in Stage 4 when Epoch 1 makes zero moves; a zero-move epoch in Stage 5 emits no
`no-move` frame and goes directly from its penalty frame to its close frame. For Epochs 2 to
6 the penalty frame shows the utility winner, the new `lambda`, and `h` together.

Stage 4 comes before the cascade so the first worse-move acceptance is seen alone, with one
move and one penalized edge; the cascade then shows the payoff of that escape.

### 3. Pinned fixture and invariants

Pinned as constants in `gls-algo.ts`, drawn in a `0 0 300 260` viewBox at the raw
coordinates (so rendered endpoints can be asserted). Values below were recomputed for this
plan from these coordinates with a script that mirrors the solver's rules in `f64`; they are
the source of truth.

```ts
export const CITIES: [number, number][] = [
  [260, 195], [150, 225], [215, 90], [105, 35], [115, 165],
  [65, 120], [250, 130], [40, 215], [135, 70], [175, 115],
]
export const S0 = [0, 9, 4, 1, 7, 5, 3, 8, 2, 6]
export const DEFAULT_ALPHA = 0.3
export const ALPHA_MIN = 0.1, ALPHA_MAX = 0.8, ALPHA_STEP = 0.05
export const EPOCHS = 6
```

**`s0`.** `g = 814.3957`. Edges: `(0,9) 116.726`, `(1,7) 110.454`, `(5,7) 98.234`,
`(3,5) 93.941`, `(2,8) 82.462`, `(4,9) 78.102`, `(1,4) 69.462`, `(0,6) 65.765`,
`(2,6) 53.151`, `(3,8) 46.098`.

**Swap strip rows on `s0`** (the four smallest of 35 `Delta g`, all positive):

| Swap (remove -> add) | `Delta g` | removes `(0,9)` | `Delta h` at `alpha = 0.30` |
| --- | --- | --- | --- |
| `(1,7),(4,9) -> (1,9),(4,7)` | +14.388 | no | +14.388 rejected |
| `(0,9),(2,6) -> (0,2),(6,9)` | +20.845 | yes | -3.587 selected |
| `(2,8),(4,9) -> (2,4),(8,9)` | +24.643 | no | +24.643 rejected |
| `(0,9),(2,8) -> (0,8),(2,9)` | +24.758 | yes | +0.326 rejected |

**Default run, `alpha = 0.30`** (`g`, `h`, `best` at epoch end; `h` uses that epoch's
`lambda` and the on-tour penalty sum):

| Epoch | Penalized (utility) | `lambda` | Moves `Delta g / Delta p / Delta h` | `g` | `h` | `best` | on-tour / total `p` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | none | 0 | none | 814.3957 | 814.3957 | 814.3957 | 0 / 0 |
| 1 | `(0,9)` 116.726 | 24.4319 | +20.845 / -1 / -3.587 | 835.2407 | 835.2407 | 814.3957 | 0 / 1 |
| 2 | `(0,2)` 114.237 | 25.0572 | +2.902 / -1 / -22.155; -54.368 / 0; -45.589 / 0 | 738.1855 | 738.1855 | 738.1855 | 0 / 2 |
| 3 | `(0,1)` 114.018 | 22.1456 | none | 738.1855 | 760.3311 | 738.1855 | 1 / 3 |
| 4 | `(5,7)` 98.234 | 22.1456 | +10.025 / -1 / -12.120 | 748.2106 | 770.3562 | 738.1855 | 1 / 4 |
| 5 | `(1,7)` 110.454 | 22.4463 | -10.025 / 0 / -10.025 | 738.1855 | 783.0781 | 738.1855 | 2 / 5 |
| 6 | `(3,5)` 93.941 | 22.1456 | none | 738.1855 | 804.6222 | 738.1855 | 3 / 6 |

Epoch 1 starts with `h(s0) = 838.8276`; Epoch 2 with `h(s1) = 860.2979`. Tours:
`s1 = [0,2,8,3,5,7,1,4,9,6]`, `s2 = s3 = s5 = s6 = [0,1,4,7,5,3,8,9,2,6]`,
`s4 = [0,1,7,4,5,3,8,9,2,6]`. Polish: 0 moves, final `738.1855`, `-76.2102`, `-9.36%`.
Brute force over all `9!/2` tours gives the same `738.1855`.

**`alpha = 0.10`.** `lambda = 8.1440`. Epochs 1 to 5 penalize `(0,9)`, `(1,7)`, `(5,7)`,
`(3,5)`, `(2,8)` and make no move (Epoch 1's best refunded swap is `+20.845 - 8.144 =
+12.701`). Epoch 6 penalizes `(4,9)` and takes `(1,7),(4,9) -> (1,9),(4,7)` with
`+14.388 / -2 / -1.900`, `g = 828.7835`. `best = 814.3957`; polish 0 moves; final `814.4`,
`0.0`, `0.0%`.

**`alpha = 0.80`.** `lambda = 65.1517` in Epoch 1 (`Delta h = -44.307`). Epoch 2 reaches
`738.1855`. Epoch 3 penalizes `(0,1)` and takes `(0,1),(4,7) -> (0,4),(1,7)` with
`+54.368 / -1 / -4.687` to `792.5537`. Epoch 4 penalizes `(0,4)` (utility `148.071`) and
returns to `738.1855`; Epoch 5 goes to `748.2106`; Epoch 6 returns to `738.1855`. Final
`738.2`.

**Slider summary.** Epoch 1 escapes only for `alpha >= 0.30` (it needs `lambda > 20.845`).
`best` stays `814.4` for `alpha` in `0.10..0.20` and reaches `738.2` for `0.25..0.80`. At
every slider value: every utility maximum is unique, every penalty stays at `1`, and the
polish makes 0 moves.

**Invariants `gls-algo.test.ts` asserts:**

1. `S0` is a permutation of `0..9`; all 35 moves have `Delta g > 0`; the four smallest are
   the strip rows above, in that order.
2. At `alpha = 0.30`, Epoch 1 uniquely penalizes `(0,9)` and takes the `+20.845` move with
   `Delta p = -1` and `Delta h < 0`; the `+14.388` move does not remove `(0,9)`.
3. On every frame, `h === g + lambda * onTourPenaltySum` (to `1e-9`) for the frame's
   `lambda`.
4. `best_g` is monotone non-increasing on every frame at every slider value, including
   Epoch 1 (`g = 835.2`) and Epoch 4 (`g = 748.2`) at `0.30`.
5. Penalties are keyed by `(min, max)` city pair: after Epoch 1's reversal, `(0,9)` keeps
   `p = 1` as an off-tour edge and contributes to the total count but not to `h`.
6. The polished tour is a valid permutation, 2-optimal under `g`, equals the brute-force
   optimum `738.1855` at `0.30`, and is strictly below `g(S0)`.
7. Every value in the three trace tables above, to the stated precision (`1e-3`).
8. At every slider value, every accept, reject, and argmin decision has a margin of at least
   `0.01` (the smallest is `0.023`, at `alpha = 0.25`), so the solver's `f32` distances could
   not change a verdict that the explainer's `f64` distances produce.
9. Tie-all: on a 10 x 10 square `[0,0],[10,0],[10,10],[0,10]` with tour `[0,1,2,3]`, all four
   utilities are `10` and one epoch penalizes all four edges.
10. Polish unlock: a synthetic tour whose only true-cost improving move adds a penalized edge
    with `lambda` large enough that `Delta h >= 0`; the inner loop under `h` leaves it, and
    the unpenalized polish applies it.
11. Stage 6 `polish` and `summary` frames use `tour = polishedTour`, `g = polishedG`, and
    `lambda = 0`, so `h = g`, while retaining the post-run penalty map for `total p` and the
    Stage 6 utility table; this holds at `alpha = 0.10`, where Epoch 6 ends on `s`
    (`g = 828.7835`) while `best = s0` (`814.3957`).

### 4. Interaction model

- **Changeable:** stage (pills), playback (Back, Step, Run or Pause, Reset), `alpha`
  (slider `0.10..0.80`, step `0.05`, default `0.30`), and the inspected swap row.
- **Pinned for reproducibility:** coordinates, `s0`, unrounded Euclidean distances, the
  35-move set and `(i, j)` tie-break, the tie-all utility rule, the `-1e-9` acceptance
  threshold, the strict best update, and the 6-epoch horizon. There is no random number
  generator, so there is no seed control; the slider is the only parameter.
- **Rebuilds:** changing `alpha` pauses playback. On Stages 3 to 6 it rebuilds the frames
  and returns to the first Penalty Field frame. On Stages 1 and 2 it keeps the position,
  because those frames use `lambda = 0` and the Epoch 1 winner does not depend on `alpha`.
  The slider shows the Epoch 1 `lambda` next to its value.
- **Swap rows:** the 4-row `s0` swap strip appears only on Stages 1, 3, and 4, with the four
  rows from Decision 3. Hover or focus previews a row and click or Enter pins it: the map
  draws that swap's removed edges dashed and added edges as a labelled "preview" overlay.
  Inspecting never moves playback, the tour, or the statistics. Verdicts are `selected` (the
  argmin with `Delta h < 0`), `improves h, not best` (negative but larger; reachable for
  `alpha >= 0.35` on the `+24.8` row), and `rejected` (`Delta h >= 0`). On Stage 5 move
  frames the strip is replaced by that move's single arithmetic line; Stage 5 close frames,
  Stage 2, and Stage 6 show no swap strip.
- On load: `alpha = 0.30`, Stage 1, paused, no row pinned.

### 5. Visual language

Scoped to the paper plate (`docs/web-design.md` section 8). The component uses only the
`--plate-*` variables from `.plate--paper` and hardcodes no hex values. The mockups' near-black
canvas and indigo `#6366F1` are superseded: `docs/web-design.md` forbids an indigo accent.

- Plate: `--plate-bg` (`#f2ede3`), text `--plate-ink` (`#1e241f`), secondary text and
  unpenalized tour edges `--plate-muted`, rules and gridlines `--plate-rule` (`#d6cdba`).
- Penalized edges: `--plate-accent` rust, thicker, with a `p=1` badge at the midpoint. On
  tour: solid. Off tour: thin dotted with the badge reading `p=1 off tour`.
- Removed edges: `--plate-negative`, dashed, labelled `removed`. Added edges:
  `--plate-positive`, solid with a `+` end tick, labelled `added`.
- `best`: a small inset map labelled `best (true cost)` beside the main map, drawn in
  `--plate-positive` at a thinner weight. It sits beside the main map, not on top of it, so
  it is not confused with added edges.
- Chart (`g` / `h` / `best` over epochs 0 to 6): `g` solid ink with circle markers, `h`
  dashed rust with triangle markers, `best` teal step line with square markers, each with a
  direct end label. A vertical rule marks the current epoch.
- `h` gauge in Stage 3: two stacked bars, `g` and the `lambda * sum(p_e)` slice.
- Statistics: tabular mono numbers in a 2 x 4 grid (`g`, `h`, `best`, `lambda`, on-tour
  `p` sum and count, total `p`, epoch `k of 6`, stage). Deltas carry an explicit sign and a
  word (`worse`, `better`), never colour alone.
- Narrow layout (390 px and 320 px): one column with stage pills, slider, map with inset,
  swap strip (rows wrap to two lines), statistics (2 columns), chart, legend, then controls.
  Stage pills, playback controls, slider, and swap rows keep tap targets of at least
  44 x 44 px.
- Accessibility: the SVG map, inset, and chart are `aria-hidden`; a visually hidden summary
  is the only polite live region; stage pills and swap rows are native buttons with
  `aria-pressed`; the slider is a labelled native range input; a stage jump moves focus to the
  stage heading without announcing the stage twice. With `prefers-reduced-motion`, Run jumps
  to the final frame of the current `alpha`.

### 6. Honesty rule

Every length, utility, `lambda`, penalty count, delta, cost, move count, and verdict comes
from `gls-algo.ts`; no number is typed into copy. Copy strings are templates filled from the
frame. Frame builders derive verdicts (`selected`, `rejected`, `equal to best`,
`no move this epoch`) and move counts from the trace and never set them as literals
(lesson 2026-12-13, "Assert the final-frame payoff in every surface").

Displayed arithmetic is self-consistent: `Delta g` and `Delta h` show one decimal, `lambda`
two, and the shown operands re-add to the shown result within `0.1`. Zero-valued deltas and
percentages normalize `-0.0` to `0.0`. Vitest checks this for every arithmetic line. Copy
strings in `gls.tsx` and the new `registry.ts` entry use no em-dashes.

**Final payoff.** `buildFrames(alpha)` computes one `FinalPayoff` (`s0G`, `bestG`,
`polishedG`, `polishMoves`, `deltaG`, `pct`) and every final-frame surface reads it. Four
surfaces report it: the statistics panel (`g`, `best`), the final comparison line
(`738.2 vs s0 814.4, -76.2, -9.4%`), the chart's last `best` point label, and the live
summary. Playwright asserts each surface on the final frame of each tested mode:

| Mode | Statistics | Comparison line | Chart label | Live summary |
| --- | --- | --- | --- | --- |
| `alpha = 0.30` | `gls final stats @0.30` | `gls final comparison @0.30` | `gls final chart @0.30` | `gls final summary @0.30` |
| `alpha = 0.10` | `gls final stats @0.10` | `gls final comparison @0.10` | `gls final chart @0.10` | `gls final summary @0.10` |
| `alpha = 0.80` | `gls final stats @0.80` | `gls final comparison @0.80` | `gls final chart @0.80` | `gls final summary @0.80` |

At `0.10` the comparison line reads `814.4 vs s0 814.4, 0.0, 0.0%` and the copy says no
improvement on `s0` was found within 6 epochs.

**Unreachable in the UI, covered in Vitest:** tied maximum utilities (invariant 9), a polish
that makes a move (invariant 10), and penalties above `1`, covered by a utility unit test
with `p = 2`, `c / 3`. The Edge Utilities copy names the tie-all rule, and the Stage 6 copy
says why the polish exists. Both statements are backed by these tests.

**Rendered lesson.** At least one teaching detail is asserted in the browser: on frame 4a at
`alpha = 0.30`, the removed edge `(0,9)` is drawn dashed from `(260,195)` to `(175,115)`, the
added edge `(6,9)` from `(250,130)` to `(175,115)`, and the callout contains
`+20.8 + 24.43 * (-1) = -3.6` and names the rule ("removing a penalized edge refunds
`lambda`").

### 7. Registration checklist

- `teeline-web/src/explainers/registry.ts`: add `gls` to `EXPLAINER_META` (title
  `Guided Local Search: Interactive Explainer | Teeline`, a description naming penalties,
  `h`, and best tracking, `backLabel: 'GLS'`); bump the header comment from 24 to 25.
  `EXPLAINER_IDS` derives from it.
- `teeline-web/src/pages/algorithms/[id]/explainer/index.astro`: a literal static import of
  `GlsExplainer` from `../../../../explainers/gls` and
  `{id === 'gls' && <GlsExplainer client:visible />}`.
- `teeline-web/src/nav-data.ts`: add `'gls'` to `EXPLAINER_SOLVERS` (`SOLVER_META.gls`
  already exists).
- `teeline-web/src/styles/global.css`: add `.gls-root` to the `.plate--paper :is(...)` root
  list.
- `docs/algorithms/guided-local-search.md`: `hasExplainer: true`, which renders the docs CTA.
  Page metadata only, so no version bump or changelog row (the POPMUSIC and EAX precedent).
- `teeline-web/tests/algorithms-index.spec.ts`: explainer count 24 -> 25.
  `docs/web-design.md` section 8: "24 Preact explainers" -> 25.
- The algorithms index and sidebar derive from the registry; `nav-data.test.ts` and
  `explainer-plates.spec.ts` (390 px, one H1, contrast) cover them automatically.

### 8. Non-goals

No WASM call, no solver, CLI, API, WASM, or benchmark change, no general playground, no
arbitrary or uploaded instances, no epoch, starting-tour, or rounding controls, no benchmark
tables, and no claim of reproducing a production run (pinned `s0` instead of `nn` + 2-opt,
6 epochs instead of 1,000 with stagnation, and a full-scan polish instead of the candidate-list
`two_opt::solve`). The footer says so.

### 9. Pure simulation and frame model

`gls-algo.ts` owns the fixture, `dist`, `tourCost`, the 35-move enumerator with `Delta g` and
`Delta p`, `localSearchStep` (one best-improvement move under `h`, or none), the epoch loop,
the polish, and `buildFrames(alpha): { frames: Frame[]; payoff: FinalPayoff }`. It never
imports the solver or WASM.

Each `Frame` carries: stage, epoch, kind (`baseline`, `rank`, `penalize`, `lambda`, `move`,
`no-move`, `close`, `polish`, `summary`), tour, penalty map (pair key -> count), `lambda`,
`g`, `h`, `bestG`, `bestTour`, on-tour sum and count, total count, utilities (for rank and
penalize frames), the move (removed, added, `Delta g`, `Delta p`, `Delta h`) when present,
the swap-strip rows when the stage shows them, the chart series up to this epoch, and the
derived verdict. Stage 6 `polish` and `summary` frames set `tour = polishedTour`,
`g = polishedG`, and `lambda = 0`, so `h = g` under invariant 3, while retaining the
post-run penalty map for `total p` and the Stage 6 utility table. This matters at `alpha =
0.10`, where Epoch 6 ends on `s` (`g = 828.7835`) while `best = s0` (`814.3957`). `no-move`
appears only in Stage 4 when Epoch 1 makes zero moves; zero-move epochs in Stage 5 go from
`penalty` to `close`. The component renders one frame at a time; playback, jumps, and tests
read the same deterministic data.

### 10. Corrections to the mockup design note

The design note on `docs/gls-explainer-mockups` is an input, not the source of truth. This
plan changes four things:

- Horizon: 6 epochs, not 5, so `alpha = 0.10` shows penalties accumulating until the
  Epoch 6 escape with `Delta p = -2` (decided with the requester during planning). The
  default run gains one no-move epoch.
- Fourth-decimal values: the recomputation gives `738.1855` (note: `738.1852`), Epoch 4
  `Delta g = +10.025` and `g = 748.2106` (note: `+10.028`, `748.2133`), and small `h`
  differences. All one-decimal values agree. Decision 3 is authoritative.
- Swap strip: four rows, not three. The fourth-cheapest swap, `+24.758`, also removes `(0,9)`
  and drops to `+0.326`, the closest call in Epoch 1. Leaving it out would imply that only
  one swap gets the refund.
- Palette: paper plate tokens instead of the dark canvas and indigo (Decision 5).

## Risks / Trade-offs

- **The lesson depends on the fixture.** -> Every invariant and trace value in Decision 3 is
  asserted in Vitest, so a coordinate edit that breaks the lesson fails CI.
- **`f64` in the explainer, `f32` distances in the solver.** -> Invariant 8 asserts a `0.01`
  decision margin at every slider value; `f32` rounding on these lengths is below `1e-4`.
- **Visitors read `g` rising as a bug.** -> `best` has its own inset, tile, and step line, and
  every close frame states the best verdict in words.
- **A 0-move polish looks pointless.** -> Stage 6 says so plainly, explains why the polish
  exists, and the claim is backed by invariant 10.
- **The `alpha = 0.10` run ends with no improvement.** -> That is the honest outcome, and it
  teaches that `lambda` has to be large enough to beat `Delta g`; the copy names the first
  `alpha` at which Epoch 1 escapes (`0.30`).
- **Four strip rows plus a chart crowd a 320 px screen.** -> Rows wrap to two lines, the chart
  sits below the statistics, and `gls.spec.ts` checks 320 px for horizontal overflow.

## Migration Plan

Additive: a new explainer module, component, tests, registry entry, route branch, nav entry,
plate root class, count bumps, and a docs flag. Rollback is reverting those edits.
