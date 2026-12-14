# Proposal

## Why

Guided Local Search (`gls`, issue #817, `docs/algorithms/guided-local-search.md`) shipped
without an explainer, and its mechanism goes against what most visitors expect. People who
have seen Simulated Annealing assume that escaping a local optimum requires accepting worse
tours at random. GLS has no random number generator. It accepts a tour that is worse under
the true cost `g` because the move lowers the augmented cost `h = g + lambda * sum(p_e)`,
and it keeps the best true-cost tour separately, so a penalty step cannot degrade the
answer. Issue #818 asks for a lesson that makes this visible on one pinned instance.

**Learning objective.** After the last stage the visitor understands how an edge-keyed
penalty field, scaled by `lambda = alpha * g / n`, raises the augmented cost
`h(s) = g(s) + lambda * sum(p_e)` so that deterministic 2-opt accepts a true-cost-worsening
move (`Delta g > 0`), while `best` stays protected under `argmin_g` and a final
unpenalized 2-opt polish returns it.

**Misconception corrected.** A metaheuristic does not have to accept worse tours at random
to escape a local optimum. GLS accepts a worse true-cost move deterministically, because
removing a penalized edge refunds `lambda` per penalty and lowers `h`.

## What Changes

- Add `/algorithms/gls/explainer/`, a six-stage interactive storyboard on one pinned 10-city
  instance that starts from a 2-opt local optimum:
  1. Local Optimum (`g = 814.4`; all 35 2-opt moves are worse; the four cheapest swaps);
  2. Edge Utilities (`u_e = c_e / (1 + p_e)`; `(0,9)` wins and gets `p = 1`);
  3. Penalty Field (`lambda = alpha * g / n`, `h = g + lambda * sum(p_e)`, and the selective
     `-lambda` refund on the candidate swaps);
  4. Escape Move (`Delta g = +20.8`, `Delta p = -1`, `Delta h = -3.6`; `best` stays `814.4`);
  5. Cascade and Best Tracking (Epochs 2 to 6; `best` drops to `738.2` while `g` later rises
     again to `748.2`);
  6. Final Unpenalized Polish (`two_opt(best)` at `p = 0` makes 0 moves and returns `738.2`).
- Add a pure-TypeScript `gls-algo.ts` simulation that mirrors the solver's rules on the
  pinned fixture: best-improvement 2-opt over the same 35-move set with the `(i, j)`
  tie-break, the tie-all maximum-utility penalty rule, `lambda` computed after penalizing,
  strict `argmin_g` best tracking, and an unpenalized polish. It is a visualization, not a
  second solver path.
- Add reversible playback (Back, Step, Run or Pause, Reset), stage pills, an `alpha` slider
  (`0.10` to `0.80`, step `0.05`, default `0.30`) that rebuilds the epoch frames, and a
  candidate-swap arithmetic strip (`Swap`, `Delta g`, `lambda * Delta p`, `Delta h`, verdict)
  whose rows can be inspected without moving playback.
- Add statistics computed from the fixture: `g`, `h`, `best`, `lambda`, on-tour penalty sum
  and count, total penalty count, plus a `g` / `h` / `best` chart over the epochs.
- Register the explainer (`EXPLAINER_META`, `EXPLAINER_SOLVERS`, the static route import and
  branch, the paper-plate root class) and set `hasExplainer: true` on
  `docs/algorithms/guided-local-search.md`.

## Non-goals

- No WASM call; the explainer never runs the Rust solver.
- No solver, CLI, API, WASM, or benchmark change, and no second production path.
- No general GLS playground, no uploaded or random instances, and no user-set epoch count,
  starting tour, or distance rounding.
- No claim to reproduce a production run. The explainer starts from a pinned 2-opt local
  optimum (production starts from `nn` and runs 2-opt first), stops after 6 epochs
  (production defaults to 1,000 epochs with a 200-epoch stagnation stop), and polishes with
  a full 2-opt scan (production's polish may use a candidate list). It says so.
- No benchmark tables inside the explainer; the docs page already links the published
  results.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `web-explainers`: add GLS-specific requirements: discoverability (route, docs CTA, index
  link), the six-stage storyboard, the pinned fixture and its invariants, the solver's
  penalty and move rules, the escape-move arithmetic, separate `best` tracking, the final
  unpenalized polish, the `alpha` slider, candidate-swap inspection, honest statistics with
  one computed payoff, and the GLS controls' keyboard and screen-reader behaviour. The shared
  accessibility, responsive, reduced-motion, and determinism requirements already in the
  capability apply unchanged.

## Impact

- New: `teeline-web/src/explainers/gls-algo.ts`, `gls.tsx`, `gls-algo.test.ts`, and
  `teeline-web/tests/gls.spec.ts`.
- Edited: `teeline-web/src/explainers/registry.ts` (entry plus header count 24 -> 25),
  `teeline-web/src/nav-data.ts`, `teeline-web/src/pages/algorithms/[id]/explainer/index.astro`,
  `teeline-web/src/styles/global.css` (add `.gls-root` to the paper-plate root list),
  `teeline-web/tests/algorithms-index.spec.ts` (explainer count 24 -> 25),
  `docs/web-design.md` (explainer count 24 -> 25), and
  `docs/algorithms/guided-local-search.md` (`hasExplainer: true`).
- Additive only. Depends on the merged GLS solver and its docs page; no other open change.
- The wireframes and design note on branch `docs/gls-explainer-mockups`
  (`docs/explainers/gls/DESIGN.md`) are inputs. This change supersedes their palette and the
  fourth-decimal values that the recomputation in `design.md` corrects.
