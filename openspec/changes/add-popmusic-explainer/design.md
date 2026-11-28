# Design

## Context

See `proposal.md` (Why) and `specs/web-explainers/spec.md` for the behavior contract.

The solver this explainer teaches (`src/tsp/popmusic.rs`, page version 1.0.1):

- `R = min(DEFAULT_WINDOW = 14, n)`; `MAX_PASSES = 4`; one pass is the offsets `[0, R/2]`,
  each with `n.div_ceil(R)` window starts at `(offset + k·R) mod n`. Windows wrap, so when
  `n` is not a multiple of `R` the last window overlaps the first.
- A window is `R` consecutive tour positions. Its first and last cities are pinned; the
  shared `held_karp_path` DP (`src/tsp/held_karp.rs`) finds the cheapest open path through
  the `R - 2` interior cities, accumulating in `f64` with first-strict-`<` tie-breaking in
  both the forward pass and the reconstruction.
- `current` is the open-path cost of the existing interior order, summed left to right.
  A window is rejected when the DP order equals the current order (identity check) or when
  `candidate >= current - eps` with `eps = 1e-6 · max(|current|, 1)`. Otherwise the interior
  is spliced in place.
- A pass with no splice stops the run.

The explainer architecture is unchanged: a pure `*-algo.ts` simulation plus a Preact
`*.tsx` component, no `teeline-wasm` import, metadata in `registry.ts`, a literal static
import and `id === ...` branch in the Astro route, `EXPLAINER_SOLVERS` in `nav-data.ts`, and
`hasExplainer: true` on the docs page. The EAX and SFC explainers are the reference shape.

## Goals / Non-Goals

**Goals:**

- Make seam blindness visible and then repair it with the half-shift scan, on one pinned
  16-city tour that a visitor can step through in both directions.
- Mirror the solver's scan order, guard, and tie-breaking exactly at a teaching window
  length, so every verdict the explainer shows is the verdict the solver's rule produces.
- Honest statistics: every length, delta, and tolerance comes from the fixture.

**Non-Goals:**

- No WASM call, no debug export, no solver/CLI/API/benchmark change.
- No general playground: no uploaded or random instances and no `R` slider.
- No claim to reproduce a production run. On this 16-city fixture the real solver would use
  `R = min(14, 16) = 14`; the explainer pins `R = 6` so windows are legible and says so.

## Decisions

### 1. Learning objective

After the final stage the visitor understands how POPMUSIC turns an exponential exact DP
into a fast local improvement pass by cutting fixed-endpoint windows out of a cyclic tour,
and why a second, half-shifted scan is required to repair tangles that straddle window
boundaries. It corrects the misconception that partitioning the tour into disjoint windows
and solving each one optimally is enough.

### 2. Storyboard

Five stages; each removes one wrong belief on the way to the aha.

| Stage | Visitor sees | What changes from the previous stage |
| --- | --- | --- |
| 1 Seed Tour | Map, cyclic ring of 16 positions, total length 900.132, two crossings drawn neutrally, note that POPMUSIC improves an existing tour (warm start or `nn`) | Baseline |
| 2 Pin and Cut | Window W0 (positions 0–5): anchor badges on cities 0 and 5, interior `{1, 3, 2, 4}` highlighted, outside tour dimmed; the claim "any interior order keeps a valid cycle"; teaching-`R` note (64 vs 49,152 states) | One window is cut; nothing is evaluated yet |
| 3 Offset-0 Scan | One frame per window: W0 splices (Δ −81.645), W6 unchanged, W12 unchanged and wraps; a summary frame highlights the surviving crossing `10–12 × 11–13` on the W6/W12 boundary | The first splice; then the aha: two adjacent exact windows both say "unchanged" beside a visible crossing |
| 4 Half-Shift Repair | Offset 3: W3 unchanged, W9 straddles the old W6/W12 cut and splices (Δ −77.939), W15 wraps across `15 -> 0` and is unchanged | The cuts move over the seam and the crossing disappears |
| 5 Tolerance and Convergence | Pass 2: six windows, each `unchanged` with its `eps` shown; a final frame "0 splices, stop at pass 2 of 4", final length 740.548, and the counterfactual: without the `R/2` scan the run stops at 818.487 with the crossing intact | The guard, the early stop, and the lesson restated |

Stages 1 and 2 are one frame each. Stage 3 has four frames, stage 4 three, and stage 5
seven (six windows plus the stop frame), so the default run is 16 frames. Seeing a splice
before the blind seam matters: the visitor must first believe the exact window works before
the seam shows its limit.

### 3. Pinned fixture and invariants

The fixture is pinned as constants in `popmusic-algo.ts`; the values below were computed
from these coordinates with a script that mirrors `optimize_window` and `held_karp_path`,
and they are the source of truth.

- **Coordinates** (SVG units, viewBox about `320 × 260`; each city id is its index). The
  cities lie on a jittered ellipse in ring order:

  ```text
  0:(160.0, 25.0)   1:(207.8, 36.9)   2:(254.7, 53.5)   3:(277.7, 90.6)
  4:(292.6,130.0)   5:(276.5,169.0)   6:(255.6,207.2)   7:(209.3,226.0)
  8:(160.0,236.1)   9:(112.7,222.2)  10:(65.3,206.5)   11:(42.3,169.4)
  12:(27.4,130.0)  13:(43.5, 91.0)   14:(68.1, 55.8)   15:(108.8, 30.1)
  ```

- **Seed tour:** `[0,1,3,2,4,5,6,7,8,9,10,12,11,13,14,15]`, length 900.132. It has exactly
  two crossings: `1–3 × 2–4` (inside W0) and `10–12 × 11–13` (on the W6/W12 seam).
- **Teaching parameters:** `R = 6`, offsets `[0, 3]`, `ceil(16 / 6) = 3` starts per offset,
  so offset 0 starts at positions `0, 6, 12` and offset 3 at `3, 9, 15`. W12 covers positions
  `12..15, 0, 1` and W15 covers `15, 0..4`; both wrap and overlap W0.
- **Default run (`Offset 0 + R/2`):**

  | Pass | Window | Positions | Cities before | `current` | `candidate` | Δ | Verdict | Length after |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | 1 | W0 | 0–5 | 0,1,3,2,4,5 | 308.622 | 226.977 | −81.645 | splice | 818.487 |
  | 1 | W6 | 6–11 | 6,7,8,9,10,12 | 284.901 | 284.901 | 0 | unchanged | 818.487 |
  | 1 | W12 | 12–1 | 11,13,14,15,0,1 | 270.201 | 270.201 | 0 | unchanged | 818.487 |
  | 1 | W3 | 3–8 | 3,4,5,6,7,8 | 228.155 | 228.155 | 0 | unchanged | 818.487 |
  | 1 | W9 | 9–14 | 9,10,12,11,13,14 | 298.783 | 220.843 | −77.939 | splice | 740.548 |
  | 1 | W15 | 15–4 | 15,0,1,2,3,4 | 236.238 | 236.238 | 0 | unchanged | 740.548 |
  | 2 | all six | | | | | 0 | unchanged | 740.548 |

  Final tour `[0..15]` in ring order, length 740.548, zero crossings, stop after pass 2.
- **`Offset 0 only` run:** pass 1 is W0 splice, W6 and W12 unchanged; pass 2 is three
  unchanged windows and the run stops. Final tour `[0,…,10,12,11,13,14,15]`, length 818.487,
  with the crossing `10–12 × 11–13` still present. The gap to the default final length is
  exactly the W9 delta (77.939).
- **Why the seam is blind:** the fix swaps positions 11 and 12. Position 11 is W6's pinned
  `v` and position 12 is W12's pinned `u`, and the edge between them belongs to no offset-0
  window. W9 (positions 9–14) has both as interior cities.

Vitest asserts, on the pinned fixture:

1. At least one offset-0 window (W0) splices with `candidate < current - eps`.
2. After the offset-0 scan the crossing `10–12 × 11–13` is present, and W6 and W12 (the
   windows on either side of the boundary between positions 11 and 12) both return the
   identity order.
3. The offset-3 window W9, which straddles that boundary, strictly improves and removes the
   crossing.
4. The next full pass (offsets 0 and 3) makes zero splices and the run stops at pass 2,
   before `MAX_PASSES = 4`.

It also asserts the seed and final lengths, every Δ in the table, that each splice keeps
both endpoints in place and the tour a permutation, that the total length after each frame
equals the seed length plus the accepted deltas, and the `Offset 0 only` outcome.

The explainer computes Euclidean distances in `f64` while the solver stores `f32`
distances. The verdicts cannot differ: the splice margins (≈78 and ≈82) dwarf both `eps`
(≈3·10⁻⁴) and `f32` rounding, and every other window returns the identity order.

### 4. Pure simulation mirrors the solver's rule

`popmusic-algo.ts` owns the fixture, the window layout, an `R`-parameterized
fixed-endpoint Held–Karp path DP with the solver's local indexing (interior `0..m-1`, start
`m`, end `m+1`) and first-strict-`<` tie-breaking in the forward pass and reconstruction,
the left-to-right `current` sum, the identity check, the `eps` guard, the splice, and the
pass loop with early stop. It also exposes a segment-crossing helper so the crossing
invariants are computed, not hard-coded. The module accepts the scan mode and returns a flat
`Frame[]`; it never imports the solver or WASM.

### 5. Frame sequence

The component renders one frame at a time from `Frame[]`. Each frame carries the stage,
pass, offset, active window (start, positions, endpoints, interior), the tour before and
after, `current`, `candidate`, `eps`, verdict, removed and added edges, running splice
count, total length, and the copy for that moment. Back and Step move one frame; stage pills
jump to a stage's first frame. Playback, jumps, and tests all read the same deterministic
data, as in EAX.

In `Offset 0 only` mode stage 4 is a single frame saying the half-shift scan is disabled
and the crossing remains, and stage 5 shows the three unchanged offset-0 windows of pass 2
and the stop frame.

### 6. Interaction model

- **Changeable:** stage (pills), playback (Back, Step, Run/Pause, Reset), scan mode, and
  the inspected window slot.
- **Pinned for reproducibility:** coordinates, seed tour, `R = 6`, offsets, the pass cap of
  4, and the tolerance.
- **Rebuilds:** changing the scan mode pauses playback and rebuilds the frames from the first
  Offset-0 Scan frame when the visitor is on stage 4 or 5. Stages 1–3 show the same tour,
  window, and statistics in both modes, with only the pending half-shift slots differing, so a
  position there is kept rather than reset.
- **Window slots:** the ring shows one slot per window of the current pass (six in the
  default mode, three in `Offset 0 only`). Hover or focus previews a slot and click or
  Enter pins it; inspecting never moves the playback position. A slot for a window not yet
  evaluated in the current frame shows its endpoints and interior and says "not yet
  evaluated" instead of showing costs. During stages 1–2 the slots preview pass 1's three
  offset-0 windows, which are the same in both modes.
- Default mode on load: `Offset 0 + R/2`, stage 1, paused.

### 7. Visual language

Scoped explainer palette built from existing site tokens (`docs/web-design.md`); no new
global tokens.

- Outside tour: muted slate (`text-dim`, `#8A8A92`) at reduced opacity.
- Active window path and ring bracket: indigo (`accent`, `#6366F1`).
- Pinned endpoints: a square badge for `u` and a double-ring badge for `v`, so the anchors
  differ by shape, not colour alone.
- Removed edges: dashed coral (`negative`, `#F87171`). New interior path: teal
  (`positive`, `#22D3A5`).
- The seam crossing gets a small static marker on the map and a tick on the ring at the
  boundary between positions 11 and 12 during stages 3–4.
- Cyclic ring: 16 position cells in a circle with city ids, a sliding bracket for the active
  window, and an arc segment where a bracket wraps across `15 -> 0`. Offset-0 and offset-3
  slots sit on two concentric tracks so overlap is visible.
- Statistics panel (monospace numbers): pass, offset, active window, `current`,
  `candidate`, Δ, `eps`, verdict, splices accepted, total length, and the teaching-`R` note.
- Verdict legend: `splice`, `unchanged`, `within eps`, each with a one-line meaning.
  `within eps` uses its own amber-brown (`#b45309`), distinct from the seam marker's amber
  (`#ca8a04`).
- Accessibility: the SVG map and ring are `aria-hidden`; a visually hidden summary carries
  the stage, active window, verdict, lengths, and the inspected slot's details, and it is the
  only live region; window slots are native buttons with `aria-pressed`; a stage jump moves
  focus to the stage heading without announcing the stage twice. With
  `prefers-reduced-motion`, Run jumps straight to the final frame instead of stepping on a
  timer.

### 8. Honesty rule

Every length, delta, `eps`, and count is computed from the fixture by the pure module; no
number is typed into copy. The total length changes only on a `splice`, and Vitest checks
the running total frame by frame against the seed length plus the accepted deltas. The
`within eps` verdict is unreachable on this fixture (every non-splice window returns the
identity order); it is covered by a Vitest case on a mirror-symmetric window (endpoints
`(0,0)` and `(40,0)`, interior in order `(10,5), (10,-5), (30,-5), (30,5)`), where the DP
returns the mirror order `[1,0,3,2]` at a bit-identical cost, so the guard rejects it. The
UI shows the verdict in the legend only, and the design says so here.

### 9. Registration checklist

- `teeline-web/src/explainers/registry.ts`: add `popmusic` to `EXPLAINER_META` (title,
  description, `backLabel: 'POPMUSIC'`) and bump the header comment from 23 to 24
  explainers.
- `teeline-web/src/pages/algorithms/[id]/explainer/index.astro`: a literal static import of
  `PopmusicExplainer` and `{id === 'popmusic' && <PopmusicExplainer client:visible />}`.
- `teeline-web/src/nav-data.ts`: add `'popmusic'` to `EXPLAINER_SOLVERS`.
- `docs/algorithms/popmusic.md`: `hasExplainer: true`, which renders the standard docs CTA.
  This is page metadata, not a solver behaviour change, so the page version and changelog
  stay as they are (the EAX and SFC precedent).
- The algorithms index and sidebar derive from the registry; Playwright checks the index
  link. `nav-data.test.ts` must stay green.

### 10. Non-goals

No WASM call, no solver/CLI/API/benchmark change, no general playground, no arbitrary or
uploaded instances, no user-configurable `R`, and no claim of reproducing a production run.

## Risks / Trade-offs

- **The lesson depends on the fixture.** → Every invariant, delta, and the `Offset 0 only`
  outcome is asserted in Vitest; a coordinate edit that breaks the seam lesson fails CI.
- **A regular ellipse could create DP ties that change verdicts.** → The radial jitter breaks
  symmetry, and Vitest asserts the identity order for every non-splice window.
- **Visitors may think `R = 6` is the production setting.** → The teaching-`R` note appears at
  Pin and Cut and stays in the statistics panel.
- **The offset-0 windows are not perfectly disjoint at `n = 16`.** → The copy says W12 wraps
  and overlaps W0, which is how the solver behaves; the seam lesson does not depend on it.
- **Two tracks of slots on a small ring can crowd a narrow screen.** → On narrow viewports the
  ring stacks under the map and slots are also listed as a button row.
- **`within eps` is never seen live.** → Unit-tested and explained in the legend (Decision 8).

## Migration Plan

Additive: a new explainer module, component, tests, registry entry, route branch, nav entry,
and docs flag. Rollback is reverting those edits.
