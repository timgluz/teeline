# Design

## Context

See `proposal.md` (Why) and `specs/web-explainers/spec.md` for the behavior contract.

The solver this explainer teaches is `src/tsp/lin_kernighan.rs` (docs page
`docs/algorithms/lin-kernighan.md`, version 1.0.1). Its inner search:

- `find_lk_move` scans roots `t1` in the order of `positions` (the tour as it was when the
  `lk_pass` began) and, for each, tries `t2 = next[t1]` then `t2 = prev[t1]`, with
  `g0 = d(t1, t2)` and `t1`, `t2` marked used.
- `find_lk_chain(t1, t_open, gain, depth)`: when `depth >= 1`, test
  `close_gain = gain - d(t_open, t1)`; if `close_gain > EPS` (`EPS = 1e-6`) the chain is
  complete. Otherwise stop at `depth >= max_depth`. Otherwise walk the candidate row of
  `t_open` in ascending distance: `g1 = gain - d(t_open, t_next)`; `g1 <= EPS` **breaks** the
  loop (the row is sorted, so later candidates cannot do better); skip used cities and
  candidates that are already tour neighbours of `t_open`; the next broken edge is forced to
  `t_break = next[t_next]` (Regime A) and skipped if `t_break` is used;
  `g2 = g1 + d(t_next, t_break)`; push both cities, recurse with `depth + 1`, pop on failure.
- The first chain that closes is returned to `find_lk_move`, which runs
  `chain_is_valid_tour` (degree 2 for every city, then a walk from `chain[0]` must visit all
  `n` cities). A valid chain is returned; an invalid one abandons that `(t1, t2)` root (it
  does not resume the DFS).
- `apply_lk_chain` removes `(chain[2i], chain[2i+1])`, adds `(chain[2i+1], chain[2i+2])` and
  the closing `(chain[last], chain[0])`, and traces the new tour from `tour[0]`.
- `lk_pass` repeats `find_lk_move` + `apply_lk_chain` until no move is found, always using
  the root order fixed at the start of the pass. Defaults: `max_depth = 5`, `n_nearest = 5`.
- Candidate rows come from a KD-tree query that excludes the city itself and sorts by
  distance; equal-distance order is not specified. `build_from_distances` breaks ties by
  city ID.

The current explainer (`teeline-web/src/explainers/lk.ts`, `lk.tsx`, `lk.test.ts`) has two
tabs: `Local Search` (a first-improvement 2-opt descent, `computeLocalSearchFrames`, five
frames on the 15-city ring) and `ILS` (`computeILSFrames`, the same 2-opt descent labelled
`LK pass`, double-bridge kicks seeded by `lcgRand(2026)`, 30 epochs, plateau limit 5). On
that fixture the ILS run has 47 frames, reaches best 1094.25 after its first pass, and no
kick ever improves it. Registration already exists (see Decision 9).

The Night atlas redesign changed the explainer shell after this plan was first written
(PRs #901, #902, #903). `teeline-web/src/pages/algorithms/[id]/explainer/index.astro` now
renders a single `PageHeader` H1 and wraps every explainer in `ExplainerPlate`, a paper
field plate with a caption. `docs/web-design.md` section 8 requires explainer CSS to use the
scoped `--plate-*` variables instead of hardcoded light hex values, plain state words
instead of emoji, and checks at 1440px and 390px. The LK component still uses its old light
palette, inline styles, and text glyphs, so this plan migrates them while adding the chain
lesson.

## Goals / Non-Goals

**Goals:**

- Teach the shipped chain search event by event on a fixture where the difference between
  depth 1 and depth 5 is a fact the visitor can check, not an assertion.
- Mirror the solver's rules exactly (root order, candidate order, gain bound, forced break,
  skips, close test, validity check, apply), so every verdict on screen is the verdict the
  solver's rule produces.
- Keep the ILS tab's lesson and statistics, and make its `LK pass` label true.

**Non-Goals:**

- No WASM call, no debug export, no solver/CLI/API/benchmark change, no second production
  path.
- No `k` or `max_depth` slider, no random or uploaded instances, no runtime fixture search.
- No reproduction of the solver's `f32` arithmetic; the explainer computes in `f64` and the
  fixture is chosen so both agree (Decision 3).

## Decisions

### 1. Learning objective

After the last stage the visitor understands that Lin-Kernighan deliberately runs up edge
debt: each depth adds a candidate edge and breaks the forced next tour edge, a close at depth
1 can lose, and the search keeps extending while the running gain stays positive, pruning
on the sorted candidate list and backtracking until a deeper close wins and leaves one tour.
It corrects the misconception that LK is "2-opt with a candidate list": on the pinned tour
no 2-opt move improves and the depth-1 run stalls, while depth 5 finds a three-edge exchange
worth 67.43.

### 2. Storyboard

Six stages, in solver order. This is the shortest path to the aha because each stage adds
exactly one rule the next one depends on: a broken edge creates the gain budget (1), a
candidate spends part of it and the forced break refills it (2), the sorted list lets a bad
candidate end the scan and the DFS undoes the branch (3), repeating 2 and 3 deeper is the
chain (4), only a positive close that leaves one cycle counts (5), and the comparison proves
depth mattered (6).

Depth-5 mode (default), 20 frames, all from the trace of root `(2, 10)`:

| # | Stage | Event | Chain | Depth | Running gain |
| --- | --- | --- | --- | --- | --- |
| 1 | Break Edge | break `(2,10)`, `g0 = d(2,10)` | `2 10` | 0 | +94.00 |
| 2 | Candidate & Break | from 10: rank 0 `9` skipped (tour edge); rank 1 `13`, `g1 = 94.00 - 80.62 = +13.38`; forced break `(13,1)` +42.54 | `2 10 13 1` | 1 | +55.92 |
| 3 | Candidate & Break | close test `55.92 - d(1,2) 89.19 = -33.26`: loses, keep searching | same | 1 | +55.92 |
| 4 | Prune & Backtrack | from 1: `13` skipped (used); `7`, `g1 = 55.92 - 59.48 = -3.56 <= 0`: stop the row | same | 1 | +55.92 |
| 5 | Prune & Backtrack | `pop` `(13,1)` | `2 10` | 0 | +94.00 |
| 6 | Extend Chain | from 10: rank 2 `1`, `g1 = +2.73`; forced break `(1,11)` +79.38 | `2 10 1 11` | 1 | +82.11 |
| 7 | Extend Chain | close `82.11 - d(11,2) 158.14 = -76.03` | same | 1 | +82.11 |
| 8 | Extend Chain | from 11: rank 0 `3`, `g1 = +23.59`; forced break `(3,7)` +44.94 | `2 10 1 11 3 7` | 2 | +68.53 |
| 9 | Extend Chain | close `68.53 - d(7,2) 147.65 = -79.12` | same | 2 | +68.53 |
| 10 | Extend Chain | from 7: `3` used, `0` tour edge, `1` used, `11` used; `4`, `g1 = -23.86`: stop | same | 2 | +68.53 |
| 11 | Extend Chain | `pop` `(3,7)` | `2 10 1 11` | 1 | +82.11 |
| 12 | Extend Chain | from 11: rank 1 `7`, `g1 = +16.35`; forced break `(7,0)` +54.67 | `2 10 1 11 7 0` | 2 | +71.02 |
| 13 | Extend Chain | close `71.02 - d(0,2) 178.06 = -107.04` | same | 2 | +71.02 |
| 14 | Extend Chain | from 0: `7` used; `3`, `g1 = -4.17`: stop | same | 2 | +71.02 |
| 15 | Extend Chain | `pop` `(7,0)` | `2 10 1 11` | 1 | +82.11 |
| 16 | Extend Chain | from 11: rank 2 `9`, `g1 = +10.77`; forced break `(9,13)` +103.31 | `2 10 1 11 9 13` | 2 | +114.08 |
| 17 | Close & Validate | close `114.08 - d(13,2) 46.65 = +67.43 > 0` | same | 2 | +114.08 |
| 18 | Close & Validate | single-cycle check: 14 cities of degree 2, walk from 2 visits 14 | same | 2 | |
| 19 | Apply & Compare | apply: 924.99 -> 857.56, improvement 67.43, depth 2, 3 edges out and 3 in | | | |
| 20 | Apply & Compare | depth-1 on the same tour: 28 roots, no move; depth-5 rescan of the new tour: no further move | | | |

Depth-1 mode (`Depth-1 (2-opt baseline)`), 13 frames:

| # | Stage | Event |
| --- | --- | --- |
| 1 | Break Edge | break `(2,10)`, +94.00 |
| 2 | Candidate & Break | `9` skipped (tour edge); `13` accepted, forced break `(13,1)`, +55.92, depth 1 |
| 3 | Candidate & Break | close -33.26: loses |
| 4 | Prune & Backtrack | depth limit 1 reached: no extension |
| 5 | Prune & Backtrack | `pop` `(13,1)` |
| 6 | Extend Chain | `1` accepted, forced break `(1,11)`, +82.11, depth 1 |
| 7 | Extend Chain | close -76.03: loses |
| 8 | Extend Chain | depth limit reached |
| 9 | Extend Chain | `pop` `(1,11)` |
| 10 | Extend Chain | rank 3 `2` is `t1` itself: `g1 = 94.00 - 94.00 = 0 <= 0`, stop; root `(2,10)` exhausted |
| 11 | Close & Validate | root `(9,13)`: close `+104.70`, rejected: the closing edge `(10,9)` is already a tour edge, so `{9,10}` is a 2-city loop beside a 12-city cycle |
| 12 | Close & Validate | root `(1,11)`: close `+6.32`, rejected: `{11,5,3}` is a 3-city cycle beside an 11-city cycle; the root is abandoned |
| 13 | Apply & Compare | no move: 28 roots, 26 prunes, 13 backtracks, 2 rejected closes; length stays 924.99 |

What changes between stages: stage 1 dims every tour edge except the broken one; stage 2
adds the first candidate rays and the first added/broken pair; stage 3 adds the `g <= 0` badge
and the first `pop`; stage 4 grows the chain to depth 2 with two more dead ends; stage 5
draws the accent closing edge and the validity panel; stage 6 restores full tour colour,
snaps to the new cycle, and opens the baseline comparison.

Frame rule (both modes): one frame per non-skip trace event (`root`, accepted candidate with
its forced break, `close`, `prune`, `depth-limit`, `pop`, `validate`, `reject`, `apply`,
`compare`). Skipped candidates (`used`, `tour-edge`, `break-used`) are folded into the next
frame from the same open end and listed there with their reason, so a skip never costs a
Step. Stage boundaries are fixed per mode as in the tables (depth-5: stage 2 is the first
accepted candidate and its close; stage 3 runs through the first `pop`; stage 4 runs to the
winning push; stage 5 is the winning close and validation; stage 6 is apply and compare.
Depth-1: stages 1 to 4 cover root `(2,10)`; stage 5 shows the full scan's rejected closes;
stage 6 is the summary).

Running counters (roots tried, prunes, backtracks) are cumulative over the whole scan in
both modes. Depth-1 frames 11 and 12 skip the roots between `(2,10)` and each rejected
root, but their counters still include those skipped roots: each frame carries the totals of
the scan up to and including its rejected root, and frame 13 carries the full-scan totals
(28, 26, 13). `tasks.md` task 2.7 asserts these counters per frame.

### 3. Pinned fixture and invariants

Coordinates on the 300 x 300 canvas (`CHAIN_CITIES`, index = city id):

```ts
export const CHAIN_CITIES: [number, number][] = [
  [132, 80], [150, 179], [105, 256], [205, 98], [76, 138], [253, 80], [56, 71],
  [167, 122], [56, 188], [232, 224], [199, 256], [225, 153], [30, 233], [129, 216],
]
export const CHAIN_START_TOUR = [2, 10, 9, 13, 1, 11, 5, 3, 7, 0, 6, 4, 8, 12]
export const CHAIN_K = 5
export const LK_MAX_DEPTH = 5
```

Distances are Euclidean (`Math.hypot`) computed from these coordinates; no distance,
length, or gain is stored as a constant. The numbers below are measurements, recorded so the
Vitest assertions and the Playwright copy checks have targets; the code recomputes them.

Candidate rows (k = 5, ascending distance; distances to two decimals):

| City | Candidates |
| --- | --- |
| 0 | 7 (54.67), 3 (75.19), 6 (76.53), 4 (80.62), 1 (100.62) |
| 1 | 13 (42.54), 7 (59.48), 11 (79.38), 4 (84.60), 2 (89.19) |
| 2 | 13 (46.65), 12 (78.45), 8 (83.82), 1 (89.19), 10 (94.00) |
| 3 | 7 (44.94), 5 (51.26), 11 (58.52), 0 (75.19), 1 (97.91) |
| 4 | 8 (53.85), 6 (69.92), 0 (80.62), 1 (84.60), 7 (92.40) |
| 5 | 3 (51.26), 11 (78.19), 7 (95.71), 0 (121.00), 1 (142.86) |
| 6 | 4 (69.92), 0 (76.53), 8 (117.00), 7 (122.16), 1 (143.18) |
| 7 | 3 (44.94), 0 (54.67), 1 (59.48), 11 (65.76), 4 (92.40) |
| 8 | 12 (51.97), 4 (53.85), 13 (78.19), 2 (83.82), 1 (94.43) |
| 9 | 10 (45.97), 11 (71.34), 1 (93.54), 13 (103.31), 7 (120.95) |
| 10 | 9 (45.97), 13 (80.62), 1 (91.27), 2 (94.00), 11 (106.23) |
| 11 | 3 (58.52), 7 (65.76), 9 (71.34), 5 (78.19), 1 (79.38) |
| 12 | 8 (51.97), 2 (78.45), 13 (100.45), 4 (105.55), 1 (131.59) |
| 13 | 1 (42.54), 2 (46.65), 8 (78.19), 10 (80.62), 4 (94.30) |

Measured facts (each becomes a Vitest assertion, Decision 11 and `tasks.md` group 1):

- 14 cities, minimum pairwise separation 42.54, `x` in `[30, 253]` and `y` in `[71, 256]`; no two of the
  first five candidates of any city are at equal distance (tie-free rows).
- Starting tour length **924.99** (924.989). The best full, unrestricted 2-opt move changes
  the length by **+1.37**, so the tour is 2-opt optimal, not only candidate-restricted
  2-opt optimal.
- **Depth 1** (`max_depth = 1`): no move. 28 roots tried, 26 gain-bound prunes, 13
  backtracks, 2 positive closes rejected by the single-cycle check: root `(9,13)` chain
  `[9,13,2,10]` (cycles of 2 and 12) and root `(1,11)` chain `[1,11,3,7]` (cycles of 3 and
  11).
- **Depth 5** (`max_depth = 5`): the first root `(2,10)` succeeds. Winning chain
  `[2, 10, 1, 11, 9, 13]`, depth **2** (3 edges broken: `(2,10)`, `(1,11)`, `(9,13)`; 3 added:
  `(10,1)`, `(11,9)`, closing `(13,2)`), closing gain **+67.43**. In that root: 3 prunes, 3
  backtracks, 5 close tests (4 lose, 1 wins), maximum depth reached 2.
- New tour `[2, 12, 8, 4, 6, 0, 7, 3, 5, 11, 9, 10, 1, 13]`, length **857.56** (857.561);
  `924.989 - 857.561 = 67.428`, equal to the closing gain. A depth-5 rescan of the new tour
  finds no further move, so `lk_pass` ends after one move. (Offline Held-Karp also gives
  857.56 as the optimum; the UI does not claim optimality because it does not compute it.)
- The same depth-1 stall and the same depth-5 chain hold for k = 3, 4, 5, 6, 8, and 13,
  with the solver's `f32` arithmetic, and with TSPLIB `EUC_2D` rounded distances. The
  smallest gap between any gain test and `EPS` (ignoring exact zeros, where a candidate is
  `t1` itself) is 1.34, so `f64` and `f32` cannot disagree.
- Legibility: no tour edge (start or new) and no chain edge passes within 34 px of a city
  that is not its endpoint.

How this fixture was found and proved: a throwaway Node script under
`/tmp/opencode/lk-fixture/` (not committed) ported `find_lk_chain`, `find_lk_move`,
`chain_is_valid_tour`, `apply_lk_chain`, and `lk_pass` from `src/tsp/lin_kernighan.rs`,
reproduced the solver's own unit tests (crossed square improves at depth 1, hexagon
perimeter stalls at depth 1, hexagon star improves at depth 2), then searched random
12-14 city layouts and their 2-opt local optima for a tour where depth 1 stalls, depth 5
improves at depth 2-5 on the first root, the winning root prunes and backtracks, the
rows are tie-free, and `f32`/`EUC_2D` agree. The first candidate that also passed the
legibility check had an added edge running through a third city and was rejected; this
fixture was the best of the remaining ones (largest clearance among those with a
non-degenerate subtour rejection). The invariants are re-asserted in Vitest so the fixture
can fail.

### 4. Pure simulation mirrors the solver

`teeline-web/src/explainers/lk-chain-algo.ts` is pure and imports nothing from `lk.ts`,
`teeline-wasm`, or the solver. It exports the fixture constants and:

- `buildCandidates(dist, k)`: rows of the `k` nearest other cities, ascending distance,
  ties broken by city index (the `build_from_distances` rule; the chain fixture has no ties,
  the 15-city ILS ring has 7, so the rule matters only there).
- `findLkMove(tour, dist, cand, maxDepth, positions?)`: returns the chain or `null` plus a
  trace of `RootTrace` records (`t1`, `t2`, events, prunes, pops, validity) and run totals.
  Events: `probe` (candidate, rank, `g1`, verdict `accept | prune | used | tour-edge |
  break-used`), `push`, `close` (`closeGain`, ok), `depth-limit`, `pop`. Control flow is a
  line-for-line port of `find_lk_chain`/`find_lk_move`, including `break` on `g1 <= EPS`,
  the used/tour-edge/`t_break` checks, and abandoning a root after an invalid close.
- `chainIsValidTour(chain, next, positions)`: the solver's verdict (degree check, then walk
  count `== n`), plus the cycle decomposition for display (the extra decomposition never
  changes the verdict). The verdict walk is ported as is (`prev_c = adj[start][0]`,
  `current = adj[start][1]`, `count = 1`, from `src/tsp/lin_kernighan.rs`); it is correct
  for deciding "one cycle of `n`" but undercounts the size of a short cycle, so the display
  decomposition uses its own walker that starts with `prev = start; cur = adj[start][0]` and
  counts every city until it returns to `start`. `{11, 5, 3}` then reports 3 and `{9, 10}`
  reports 2.
- `applyLkChain(chain, tour)` and `lkPass(tour, dist, cand, maxDepth)` (root order fixed at
  the start of the pass, as in `lk_pass`).
- `buildChainFrames(mode: 'lk5' | 'lk1')`: derives the frames of Decision 2 from the trace.

`lk.ts` keeps the ILS fixture, `doubleBridge`, `lcgRand`, and `computeILSFrames`, and
imports `buildCandidates` and `lkPass` from `lk-chain-algo.ts` (one direction only, no import
cycle). `computeLocalSearchFrames` and `LSFrame` are deleted.

Alternatives considered: keeping `computeLocalSearchFrames` as the depth-1 view. Rejected:
it is a full 2-opt descent with its own scan order, so "depth 1 on the same tour" would not
be the same search. The depth-1 view is the chain search with `maxDepth = 1`.

### 5. ILS tab keeps its statistics; its inner pass becomes the chain pass

The ILS tab keeps its fixture (15-city ring, NN start 1164.81), seed `2026`, 30 epochs,
plateau limit 5, frame kinds, and its five statistics. `runPass` becomes `lkPass(t, DIST,
candidates(k = 5), 5)`, emitting one `move` frame per applied chain that highlights the
chain's added edges (the frame field changes from a two-edge `swapEdges` pair to a list of
added edges). `TourSVGProps.swapEdges` in `lk.tsx` widens with it, from
`[[number, number], [number, number]] | null` to `[number, number][] | null`, so `tsc` stays
green and the ILS canvas draws however many edges the chain added. The status copy changes from "Running 2-opt local search..." to "Running the
LK chain pass...".

Measured with the throwaway port: first pass 1164.81 -> 1047.44; best **1002.88** after 6
epochs, one improving kick, then 5 plateau epochs. The current 2-opt version stops at
1094.25 after 5 epochs with no improving kick, which undersells the ILS lesson.

Alternative: keep the 2-opt pass and relabel it `2-opt pass (depth-1 stand-in)`. Rejected
because the tab would still not show the algorithm the page is about; it remains the
fallback if the reviewer wants the ILS numbers frozen.

### 6. Interaction model

- Tabs: `LK Chain` (default) and `Double-Bridge ILS`, `role="tablist"`/`tab`, both mounted
  so each keeps its position; hidden with the `hidden` attribute, not an inline style.
- Chain tab controls: Back, Step, Run/Pause (fixed 700 ms per frame), Reset; six stage pills
  (`aria-pressed`), which jump to the stage's first frame and pause; the depth toggle
  `Depth-5 LK` / `Depth-1 (2-opt baseline)` (two `aria-pressed` buttons).
- Changing the depth mode pauses and rebuilds from frame 1 of the selected mode: every frame
  after the first differs between modes (depth limit, stage contents, counts), so no
  position is kept.
- Pinned: the fixture, `k = 5`, both depth values, the root order. Nothing is random in the
  chain tab.
- Reduced motion: Run jumps to the last frame of the current mode; Step and Back are
  unchanged. The chain tab has no stroke transitions; the preserved ILS tour-edge
  transition is gated behind `@media (prefers-reduced-motion: no-preference)`.
- ILS tab controls stay `Back`, `Step forward`, `Reset`, with no glyphs.

### 7. Visual language

Night atlas paper plate. The route already wraps the explainer in `ExplainerPlate`, which
sets the scoped tokens on `.plate--paper`: `--plate-bg`, `--plate-ink`, `--plate-muted`,
`--plate-rule`, `--plate-accent`, `--plate-positive`, `--plate-negative`
(`teeline-web/src/styles/global.css`). The LK root stays transparent on the plate, drops its
own background, border, radius and padding, and uses those tokens; the plate owns the outer
frame while the canvas and statistics panels keep their inner surfaces. No hardcoded light
hex value, no second white page. Typography uses `var(--font-sans)` for UI and
`var(--font-mono)` for numbers.

Chain tab visual states, each distinguished by stroke pattern and a text label as well as
hue:

| Element | Style |
| --- | --- |
| Tour edges | `--plate-ink` at 55% opacity, solid 1.8 |
| Best-tour underlay (ILS) | `--plate-muted`, dashed, 50% opacity |
| Best-tour emphasis (ILS) | `--plate-positive`, solid 1.8 |
| City dots | `--plate-accent` fill, `--plate-bg` stroke |
| Inactive tour edges during a chain | `--plate-ink` at 22% opacity |
| Broken tour edge | `--plate-negative`, dashed `5 4`, `x` midpoint mark |
| Added chain edge | `--plate-positive`, solid 3 px, `+` midpoint mark |
| Candidate probe | `--plate-accent`, dotted `2 4`, rank tag; skipped probes `--plate-muted` with reason tag |
| Closing edge | `--plate-accent`, solid 3.2 px, `close` pill |
| Pruned / popped | `--plate-muted`, short dash, `g <= 0` or `pop` badge |
| Second cycle of a rejected close | `--plate-negative`, short dash, cycle-size label |
| `t1` / open end | `--plate-accent` ring around `t1`, `--plate-ink` filled marker on the open end |

The right column holds the stage header, a chain token strip (`2 -x- 10 -+- 1 -x- 11 ...`
with signs as text), the one-sentence callout, controls, the statistics grid (stage, depth,
running gain with sign, chain, tour length, prunes, backtracks, roots tried), and in stage 6
the depth-1 vs depth-5 comparison. Gains use `--plate-positive` for positive and
`--plate-negative` for `<= 0`, always with a sign and a state word.

No emoji and no text glyphs as icons. The controls read `Back`, `Step forward`,
`Run`/`Pause`, `Reset`; status lines use words such as `improved`, `accepted`, `rejected`,
`paused`. The SVG marks (`x`, `+`, pills) are shapes with adjacent text, not emoji. The old
gold best-tour colour becomes `--plate-positive`, and the ILS note changes from
`Gold tour = new best found.` to `Highlighted tour = best found so far.` so no copy names a
retired colour.

Number formatting: the existing `StatsPanel` renders non-integer numbers with
`toFixed(1)`, which would show 925.0 instead of 924.99. The chain tab therefore passes
pre-formatted strings: lengths and gains to two decimals (`924.99`, `857.56`), gains always
with an explicit sign (`+67.43`, `-3.56`), and `StatsPanel` renders a string value as is.
The ILS tab keeps passing numbers and keeps its existing one-decimal formatting; its look
does not change.

Accessibility: the chain tab's SVG is `aria-hidden`, and a `role="status"`
`aria-live="polite"` summary carries the frame in words. The preserved ILS tab keeps its
existing `TourSVG` semantics (`role="img"`, `aria-label="TSP tour visualisation"`) and gets
no live summary. At narrow widths: header, tabs, stage pills, depth toggle,
callout, canvas, controls, chain strip, stats, legend in one column. Candidate rays never
exceed the five candidates of one row. At 1440px and 390px the paper plate keeps normal text
at 4.5:1 and large text at 3:1 on the `--plate-*` tokens, with no horizontal overflow and
operable controls; the shared `teeline-web/tests/explainer-plates.spec.ts` covers one H1,
390px overflow, and caption contrast. Follow `docs/web-design.md` section 8 and the
`web-design-language` capability; a deviation updates that document in the same PR. No
gradients, no decorative motion, no inline `style=`.

### 8. Honesty rule

Every length, gain, depth, and count comes from `CHAIN_CITIES`, `CHAIN_START_TOUR`, and the
trace; copy strings interpolate frame values. The depth-1 baseline is the same
`findLkMove` with `maxDepth = 1`; its counts are the run's counts. The tables in Decision 2
and 3 are test targets, not constants. Labels never call depth 1 "Lin-Kernighan" and never
claim the explainer runs WASM.

Two trace branches never occur in the UI on this fixture, and are covered by unit tests
instead:

- `break-used` (the forced `t_break` is already in the chain). Covered with the rejected
  first-search fixture, cities `[[105,252],[58,77],[253,269],[212,109],[77,194],[149,62],
  [89,44],[250,127],[37,143],[156,138],[190,182],[159,262]]`, tour
  `[4,10,9,8,1,6,5,3,7,2,11,0]`, where the depth-5 trace of root `(4,10)` probes `0` from
  `2` at depth 1 and skips it because `next[0] = 4` is `t1`.
- `depth-limit` above depth 1. Covered by running the pinned chain fixture with
  `maxDepth = 2`: the depth-2 dead ends hit the limit instead of pruning, and the same chain
  `[2,10,1,11,9,13]` still wins.

### 9. Registration checklist

All locations already exist for `lk` and were verified in this worktree:

- `teeline-web/src/explainers/registry.ts`: `EXPLAINER_META.lk` (title, description,
  `backLabel: 'LK'`); `EXPLAINER_IDS` derives from it. **Change** the description, which
  says "simplified 2-opt local search", to the chain-search framing without em-dashes.
  Keep the upstream colon title form (`Lin-Kernighan ILS: Interactive Explainer | Teeline`).
- `teeline-web/src/pages/algorithms/[id]/explainer/index.astro`: `PageHeader` owns the
  single H1, `ExplainerPlate` provides the paper surface and caption, and the static
  `import LkExplainer from '../../../../explainers/lk.tsx'` plus
  `{id === 'lk' && <LkExplainer client:visible />}` stay unchanged. The component must stay
  an H2 inside the page, not add a second H1.
- `teeline-web/src/nav-data.ts`: `'lk'` in `EXPLAINER_SOLVERS`. Unchanged.
- `docs/algorithms/lin-kernighan.md`: `hasExplainer: true`. Unchanged.
- Docs CTA: rendered by `teeline-web/src/pages/algorithms/[id]/index.astro` from
  `hasExplainer`. Unchanged.
- Algorithms-index link: `teeline-web/src/pages/algorithms/index.astro` from
  `EXPLAINER_META`. Unchanged; the explainer count is unchanged.

### 10. Docs alignment

`docs/algorithms/lin-kernighan.md` still describes "a candidate-list 2-opt move" in its
frontmatter `description` and its first Description paragraph, uses
`two_opt_with_candidate_list(tour)` in the pseudocode, and says "100 ILS epochs of
candidate-restricted 2-opt dominate" in Notes. Rewrite these to describe sequential LK chain
search (candidate list, gain criterion, forced break, `max_depth`, single-tour closure,
backtracking), keep every other section, bump the version to **1.0.2** (a correction with
no solver behavior change), and add a changelog row. Keep the Night atlas frontmatter
changes (`typeBadge` uses the slash form) and leave the markdown H1 for the docs shell. The
explainer's labels use the page's terms: "sequential LK chain", "gain criterion", "candidate
list", "`max_depth`", "double-bridge".

### 11. Tests

Vitest (`lk-chain-algo.test.ts`) asserts every fact in Decision 3, the frame tables in
Decision 2 (counts, stage order, events, chains, gains to two decimals), the chain
invariants over every chain in both traces (alternation, no repeated city, `g1 > EPS` on
accept, depth limit, broken edges are current tour edges, added edges are not), apply
results (permutation, single cycle, length change equals the closing gain), determinism,
parity with the solver's own unit tests, and the hand-built branches from Decision 8.
`lk.test.ts` drops the `computeLocalSearchFrames` block and keeps the ILS block, adding the
measured ILS results. Playwright (`teeline-web/tests/lk.spec.ts`) covers the route, default
tab, depth toggle, stage stepping, docs CTA, index link, keyboard, narrow viewport, reduced
motion, and the ILS statistics. The shared `teeline-web/tests/explainer-plates.spec.ts`
continues to pass unchanged: one H1 per explainer page, no horizontal overflow at 390px,
and caption contrast on the paper plate. The site-wide `teeline-web/tests/design-system.spec.ts`
also stays green.

### 12. Non-goals

No WASM call, no solver/CLI/API/benchmark change, no general playground, no uploaded or
random instances, no `k` or depth slider, no claim of optimality in the UI.

## Risks / Trade-offs

- [Frame 20 and the depth-1 summary pack many numbers into a 300 px column] -> stage 6
  uses a two-row comparison table, not prose; the live summary carries the full sentence.
- [Stage 4 is long (11 frames)] -> stage pills let the visitor skip it; the chain strip and
  depth counter keep orientation; the depth-5 run still shows each dead end once.
- [`f64` in the browser vs `f32` in the solver] -> the fixture's smallest decision margin is
  1.34 and the throwaway check confirmed identical decisions in `f32` and `EUC_2D`.
- [The ILS numbers change] -> the five statistics, seed, and limits are unchanged; the new
  values are asserted in Vitest; Decision 5 records the fallback.
- [Copy drift between the explainer and the docs page] -> one PR updates both and the
  Playwright spec checks that no "2-opt" text appears outside the baseline label.
- [Paper plate contrast and 390px overflow] -> the chain tab uses only the `--plate-*`
  tokens, and the shared `explainer-plates.spec.ts` checks one H1, 390px overflow, and
  caption contrast.
- [Palette migration touches the existing ILS classes] -> keep every class name the tests
  use and change only declarations; the ILS behavior and frame data stay the same.

## Migration Plan

Ship as one PR: the new module and tests, the tab and copy changes, and the docs page
correction. Rollback is a revert; no data, API, or URL changes.
