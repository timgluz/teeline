# Proposal

## Why

POPMUSIC is Teeline's newest solver and the clearest example of the "exact core as a
sub-solver" idea, but its mechanism is invisible on the website. The obvious mental model
is wrong: cutting a tour into disjoint windows and solving each window exactly sounds
complete, yet a crossing that straddles a window boundary is invisible to both windows
because their pinned endpoints keep it fixed. The solver's second, half-shifted scan
(offset `R/2`) exists for exactly that reason, and nothing on the site shows it.

**Learning objective.** After the final stage the visitor understands how POPMUSIC turns an
exponential exact DP into a fast local improvement pass by cutting fixed-endpoint windows out
of a cyclic tour, and why a second, half-shifted scan is required to repair tangles that
straddle window boundaries.

**Misconception corrected.** Partitioning the tour into disjoint windows and solving each one
optimally is not enough. Pinned endpoints keep the outside tour intact, but disjoint windows
are blind to crossings on their seams until the `R/2` scan moves the cuts over them.

## What Changes

- Add `/algorithms/popmusic/explainer/`, a five-stage interactive storyboard on one pinned
  16-city cyclic tour:
  1. Seed tour (map, 1D cyclic ring, total length; POPMUSIC improves an existing tour);
  2. Pin and cut (one window of `R = 6`, pinned endpoints `(u, v)`, four interior cities);
  3. Offset-0 scan (one interior tangle is spliced; a seam crossing survives);
  4. Half-shift repair (the `R/2 = 3` scan captures and removes the seam crossing; a window
     wraps across `15 -> 0`);
  5. Tolerance guard and convergence (a pass with zero splices stops before the cap of 4).
- Add a pure-TypeScript `popmusic-algo.ts` simulation that mirrors the solver's window scan
  (`n.div_ceil(R)` starts per offset, offsets `[0, R/2]`, fixed-endpoint Held–Karp path DP
  with first-strict-`<` tie-breaking, the identity check, and the `1e-6` relative tolerance)
  on the pinned fixture. It is a visualization, not a second solver path.
- Add reversible playback (Back, Step, Run/Pause, Reset), stage pills, a **Scan mode**
  teaching toggle (`Offset 0 + R/2` versus `Offset 0 only`), and inspectable window slots on
  the cyclic ring that report the pinned endpoints, interior, `current` and `candidate`
  open-path costs, and the guard verdict.
- Add statistics computed from the fixture: pass, offset, active window, `current`,
  `candidate`, delta, tolerance, splices accepted, total length, and a note that the
  explainer uses a teaching `R = 6` (`4 · 2^4 = 64` DP states) while production uses
  `R = 14` (`12 · 2^12 = 49,152` states).
- Register the explainer (`EXPLAINER_META`, `EXPLAINER_SOLVERS`, the static route import and
  branch) and set `hasExplainer: true` on `docs/algorithms/popmusic.md`.

## Non-goals

- No WASM call and no debug export; the explainer never runs the Rust solver.
- No solver, CLI, API, or benchmark change, and no second production path.
- No general POPMUSIC playground, no uploaded or random instances, and no user-configurable
  `R` (the teaching `R = 6` is pinned; production `R` stays fixed at 14).
- No reproduction of a production run; the explainer states that it is simplified for
  teaching.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `web-explainers`: add POPMUSIC-specific requirements: discoverability (route, docs CTA,
  index link), the five-stage storyboard, the pinned fixture and its invariants,
  pinned-endpoint windows, seam blindness at offset 0, the half-shift repair, the tolerance
  guard and early stop, the scan-mode toggle, window inspection, and the honest-statistics
  rule. The shared accessibility, responsive, reduced-motion, and determinism requirements
  already in the capability apply unchanged.

## Impact

- New: `teeline-web/src/explainers/popmusic-algo.ts`, `popmusic.tsx`,
  `popmusic-algo.test.ts`, and `teeline-web/tests/popmusic.spec.ts`.
- Edited: `teeline-web/src/explainers/registry.ts`, `teeline-web/src/nav-data.ts`,
  `teeline-web/src/pages/algorithms/[id]/explainer/index.astro`,
  `teeline-web/tests/algorithms-index.spec.ts` (explainer count 23 -> 24), and
  `docs/algorithms/popmusic.md` (`hasExplainer: true`).
- Additive only. The solver change `add-popmusic-solver` is still open in `openspec/changes/`
  but its code and docs page are on `master`; this change depends only on that page.
