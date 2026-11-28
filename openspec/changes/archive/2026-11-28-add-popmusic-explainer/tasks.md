# Tasks

## 1. Fixture and pure simulation

- [x] 1.1 Pin the fixture from `design.md` Decision 3 in `teeline-web/src/explainers/popmusic-algo.ts` (16 coordinates, seed tour `[0,1,3,2,4,5,6,7,8,9,10,12,11,13,14,15]`, `R = 6`, offsets `[0, 3]`, pass cap 4, `eps` factor `1e-6`); no search or random layout. Verify in `popmusic-algo.test.ts` that the seed is a permutation of 16 cities, its length is 900.132 (to 3 decimals), and it has exactly the two crossings `1–3 × 2–4` and `10–12 × 11–13`.
- [x] 1.2 Implement the window layout (`ceil(n / R)` starts per offset at `(offset + k·R) mod n`, wrapping positions, endpoints and interior). Verify the test asserts starts `0, 6, 12` and `3, 9, 15`, that W12 and W15 wrap across `15 -> 0`, and that both overlap W0.
- [x] 1.3 Implement the fixed-endpoint Held–Karp path DP with the solver's local indexing and first-strict-`<` tie-breaking in the forward pass and reconstruction. Verify against brute force over every interior permutation on several 4-interior windows, and assert the mirror-symmetric window from Decision 8 returns order `[1,0,3,2]` at a cost bit-identical to `current`.
- [x] 1.4 Implement `optimizeWindow`: left-to-right `current`, identity check, `eps = 1e-6 · max(|current|, 1)`, `within eps` rejection, and in-place splice of interior positions only. Verify each verdict branch (`splice` on W0, `unchanged` on W6, `within eps` on the mirror window), that a splice keeps both endpoint positions and the permutation, and that the splice changes the tour length by exactly `candidate - current`.
- [x] 1.5 Implement the pass loop with early stop and the scan-mode parameter. Verify the four fixture invariants from Decision 3 (W0 strict improvement; crossing `10–12 × 11–13` present after offset 0 with W6 and W12 both identity; W9 strict improvement that removes the crossing; pass 2 has zero splices and the run stops before pass 4), every Δ and length in the default-run table, and the `Offset 0 only` result (final length 818.487 with the crossing present, a gap of exactly the W9 delta).
- [x] 1.6 Build the flat `Frame[]` for both scan modes (16 frames in the default mode; the `Offset 0 only` sequence from Decision 5). Verify frame counts and stage order, that stages 1–2 are identical in both modes, that the running total frame by frame equals the seed length plus the accepted deltas, that totals change only on `splice` frames, and that two builds of the same mode are deep-equal.

## 2. Storyboard component

- [x] 2.1 Create `teeline-web/src/explainers/popmusic.tsx` rendering the SVG map and the cyclic ring from the current frame (dimmed outside tour, indigo active window, square `u` and double-ring `v` badges, dashed coral removed edges, teal new path, seam marker, wrap arc, two slot tracks). Verify `npx tsc --noEmit` passes, and a Vitest or rendered check that the SVGs are `aria-hidden` and a text summary is present.
- [x] 2.2 Add the five stage pills and Back/Step/Run-Pause/Reset over `Frame[]`, with reduced-motion handling and focus moving to the stage heading on a jump. Verify Step then Back restores the identical frame and a stage pill pauses playback.
- [x] 2.3 Add the Scan mode toggle (`Offset 0 + R/2` default, `Offset 0 only`) that pauses and rebuilds from the first Offset-0 Scan frame on stages 4–5, or keeps the position on stages 1–3 (those frames show the same tour, window, and statistics; only the pending half-shift slots differ). Verify the toggle exposes its state and the rebuilt frames match the pure module's sequence for that mode.
- [x] 2.4 Add window slots as native buttons with `aria-pressed`: hover/focus preview, click/Enter pin, pending slots without costs, and no change to the playback position. Verify a pinned slot shows endpoints, interior, `current`, `candidate`, Δ, and verdict from the frame data.
- [x] 2.5 Add the statistics panel, the verdict legend (including `within eps`), the teaching-`R` note (`R = 6`, 64 states, versus `R = 14`, 49,152 states), the `aria-live="polite"` summary, and the narrow layout (ring under the map, slots also as a button row). Verify the panel values match the frame and no number is hard-coded in copy.

## 3. Registration and docs

- [x] 3.1 Register `popmusic` in `EXPLAINER_META` (`backLabel: 'POPMUSIC'`) and bump the `registry.ts` header comment from 23 to 24 explainers; add `'popmusic'` to `EXPLAINER_SOLVERS` in `nav-data.ts`; add the literal static import and `{id === 'popmusic' && <PopmusicExplainer client:visible />}` branch in `pages/algorithms/[id]/explainer/index.astro`. Verify `nav-data.test.ts` and `task web:test` pass.
- [x] 3.2 Set `hasExplainer: true` in `docs/algorithms/popmusic.md` without a version bump (page metadata only). Verify `markdownlint docs/algorithms/popmusic.md` passes and `task web:build` emits `/algorithms/popmusic/explainer/` with the docs CTA on `/algorithms/popmusic/`.

## 4. Playwright coverage

- [x] 4.1 Add `teeline-web/tests/popmusic.spec.ts` covering the route's initial state (seed length and note), the docs CTA, the algorithms-index link, and all five stage pills. Verify the spec passes.
- [x] 4.2 Cover the storyboard flow: Step/Back through the offset-0 scan (W0 splice, W6 and W12 unchanged, seam summary), the W9 repair, the W15 wrap frame, and the pass-2 stop frame with final length 740.548. Verify the spec passes.
- [x] 4.3 Cover the Scan mode toggle: `Offset 0 only` ends at 818.487 with the seam marker present and the counterfactual copy, switching back restores 740.548, switching on stage 4–5 pauses and returns to the first Offset-0 Scan frame, and switching on stage 1–3 pauses and keeps the position. Verify the spec passes.
- [x] 4.4 Cover window slots (pinned details, a pending slot without costs, playback position unchanged, inspected details in the summary), keyboard-only operation of every control, the summary live region and stage-heading focus, `prefers-reduced-motion`, and a narrow viewport without horizontal scrolling. Note in the spec that `within eps` is unreachable in the UI and covered by task 1.4. Verify the spec passes.

## 5. Integration gate

- [x] 5.1 Run `npx tsc --noEmit`, `task web:test`, `task web:build`, `npx playwright test tests/popmusic.spec.ts`, and `markdownlint docs/algorithms/popmusic.md`; verify every command exits 0 and the built explainer route renders.
- [x] 5.2 Confirm `git diff --stat master` touches no file under `src/`, `teeline-wasm/`, `teeline-api/`, `teeline-cli/`, or the benchmark tree; verify the diff is limited to the files listed in `proposal.md` Impact.
