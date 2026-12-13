# Proposal

## Why

The Lin-Kernighan explainer at `/algorithms/lk/explainer/` teaches the wrong algorithm. Its
default `Local Search` tab animates `computeLocalSearchFrames` in
`teeline-web/src/explainers/lk.ts`, a first-improvement 2-opt descent, and the ILS tab runs
the same 2-opt descent under the label `LK pass`. The shipped `lk` solver
(`src/tsp/lin_kernighan.rs`) runs sequential LK chain search: it breaks a tour edge, adds a
candidate edge, breaks the forced next tour edge, keeps going while the cumulative gain stays
positive, backtracks when a branch runs dry, and only commits a chain whose closing edge
leaves one valid tour. The stem-and-cycle explainer is deferred until this lesson exists
(issue #897, PR #898), so this fix is now on the critical path.

**Learning objective.** After the last stage the visitor understands that Lin-Kernighan runs
up an edge debt on purpose: a sequential chain may close at a loss at depth 1 and still find
an improving tour at a deeper depth, as long as the running gain stays positive, and the
search prunes and backtracks on the distance-sorted candidate list to keep that affordable.

**Misconception corrected.** "Lin-Kernighan is 2-opt with a better candidate list." On the
pinned tour no 2-opt move improves, and the depth-1 search (the 2-opt baseline) stalls, yet
the depth-5 chain search finds a three-edge exchange that shortens the tour by 67.43.

## What Changes

- Replace the `Local Search` tab with an **`LK Chain`** tab, the new default, that steps
  through one sequential chain search on a new pinned 14-city fixture in six stages:
  1. Break Edge;
  2. Candidate & Break;
  3. Prune & Backtrack;
  4. Extend Chain;
  5. Close & Validate;
  6. Apply & Compare.
- Add a **`Depth-5 LK` / `Depth-1 (2-opt baseline)`** toggle in the chain tab. Both modes run
  the same chain search on the same pinned tour; depth 1 is a real run that stalls, not a
  fabricated "0 moves".
- Add a pure-TypeScript module `teeline-web/src/explainers/lk-chain-algo.ts` that mirrors
  `find_lk_chain`, `find_lk_move`, `chain_is_valid_tour`, `apply_lk_chain`, and `lk_pass`
  (Regime A, candidate-list order, `EPS = 1e-6` gain bound, `max_depth`, no repeated
  cities), records a trace of every probe, push, pop, close test, and validity check, and
  builds the storyboard frames from that trace. It is a visualization, not a second solver
  path.
- Keep the ILS tab, renamed **`Double-Bridge ILS`**, as the second tab with its five
  statistics (current distance, best distance, epoch, plateau with limit 5, step), its seed,
  and its 15-city fixture. Its inner pass becomes the same depth-5 chain pass so the
  `LK pass` label is true; the measured run changes from zero improving kicks to one.
- Remove `computeLocalSearchFrames` and its tests; nothing else uses it.
- Render the chain lesson on the Night atlas paper field plate. Keep the shared
  `ExplainerPlate` wrapper and the page's single H1, use the scoped `--plate-*` tokens and
  the `--font-*` families instead of hardcoded light hex values, replace emoji and text
  glyphs with state words, and check contrast and overflow at 1440px and 390px.
- Update the copy that still says "simplified 2-opt": the `lk` entry in `EXPLAINER_META`,
  the explainer header and footer, and `docs/algorithms/lin-kernighan.md` (description,
  opening paragraph, pseudocode, and the `Notes` timing sentence). The page gets a version
  bump and a changelog row.
- Add Vitest invariants for the chain module and a new Playwright spec
  `teeline-web/tests/lk.spec.ts`.

## Non-goals

- No WASM call, no debug export, and no import from the Rust solver; the explainer never
  runs the production `lk`.
- No solver, CLI, API, WASM, or benchmark change, and no second production path.
- No general playground: no uploaded or random instances, no `k` or `max_depth` slider (the
  depth toggle has two pinned values), and no runtime fixture search.
- No Or-opt or non-sequential move lesson; the double-bridge kick stays in the ILS tab.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `web-explainers`: add LK-specific requirements: discoverability under the new framing, the
  two-tab layout with `LK Chain` as default, the six-stage chain storyboard, the pinned chain
  fixture and its invariants, the solver-faithful chain rules (gain bound, forced break, no
  repeated cities, depth limit, single-cycle validation), the depth toggle with a real
  depth-1 baseline, the subtour rejection callout, the preserved ILS statistics, and the
  honest-statistics rule. The shared accessibility, responsive, reduced-motion, and
  determinism expectations follow the pattern of the existing explainer requirements and are
  restated for LK so they are testable.

## Impact

- New: `teeline-web/src/explainers/lk-chain-algo.ts`, `lk-chain-algo.test.ts`, and
  `teeline-web/tests/lk.spec.ts`.
- Edited: `teeline-web/src/explainers/lk.tsx` (tabs, chain tab, ILS labels, paper-plate
  tokens, removal of the inline styles and text glyphs),
  `teeline-web/src/explainers/lk.ts` (ILS inner pass, removal of
  `computeLocalSearchFrames`), `teeline-web/src/explainers/lk.test.ts`,
  `teeline-web/src/explainers/registry.ts` (`lk` description), and
  `docs/algorithms/lin-kernighan.md` (copy, version, changelog).
- Unchanged but verified: the `PageHeader` H1 and `ExplainerPlate` paper wrapper, the static
  import and `id === 'lk'` branch in
  `teeline-web/src/pages/algorithms/[id]/explainer/index.astro`, `'lk'` in
  `EXPLAINER_SOLVERS` (`teeline-web/src/nav-data.ts`), `hasExplainer: true` on the docs page,
  the docs CTA, and the algorithms-index link. The explainer count stays the same, and
  `teeline-web/tests/explainer-plates.spec.ts` must keep passing.
- No file under `src/`, `teeline-cli/`, `teeline-api/`, `teeline-wasm/`, or the benchmark
  tree changes.
