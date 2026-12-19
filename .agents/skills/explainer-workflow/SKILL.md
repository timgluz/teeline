---
name: explainer-workflow
description: Shared workflow and definition of done for Teeline's interactive algorithm explainers. Use when brainstorming, planning, implementing, reviewing, or closing an explainer. Covers the learning objective, storyboard, pinned fixture and invariants, honest statistics, accessibility, reduced motion, registration, tests, cold learner review, retrospective lessons, and the role/model lifecycle.
allowed-tools: Bash(openspec:*), Bash(npx:*), Bash(task:*), Bash(gh:*)
license: MIT
metadata:
  author: teeline
  version: "1.0"
---

# Explainer Workflow

An explainer is a small interactive lesson, not a second solver and not a blog post. It
pairs a pure-TypeScript simulation (`*-algo.ts`) with a Preact component (`*.tsx`), and it
must teach one algorithm's mechanism through a pinned, legible example.

## Lifecycle

```text
explainer-brainstormer    Gemini Hydrogen concepts
        ↓ pick one
explainer-planner         Opus 5.5        OpenSpec change (proposal, specs, design, tasks)
        ↓
plan PR + Gemini review   Gemini Carbon   plan review; no separate reviewer
        ↓ human approves
explainer-implementor     DeepSeek V4 Pro openspec-apply-change + code
        ↓
explainer-build-reviewer  GPT-6.2 Sol   delivery review
        ↓ build review passes
explainer-learner-reviewer GPT-6.2 Sol   cold learner walkthrough
        ↓ findings closed
merge
        ↓
explainer-retrospective   DeepSeek Flash  lessons PR, checklist, follow-up
```

- **Explore** uses Gemini Hydrogen.
- **Author the plan** uses Opus 5.5.
- **Plan review** is Gemini Carbon on the plan PR; do not duplicate it in another model.
- **Implement** uses DeepSeek V4 Pro.
- **Build review** and **cold learner review** use GPT-6.2 Sol in separate sessions, a
  different family from the brainstormer, planner, and implementor.
- **Retrospective** uses DeepSeek Flash after merge and opens the record PR.

## Phase 1: brainstorm

The brainstormer reads `docs/web-explainers/lessons.md` before proposing concepts and applies
any relevant retrospective lesson. It returns 2–4 concepts. Each must state the one idea the
visitor should leave with, the misconception it corrects, a candidate storyboard, the
interaction model (what the visitor changes and what is pinned), a pinned-fixture idea, the
visual language, and the risks. No generic "what is TSP" concepts and no invented numbers.

## Phase 2: plan (OpenSpec)

The planner reads `docs/web-explainers/lessons.md` and runs the `openspec-propose` workflow for
`add-<id>-explainer`, applying the explainer additions below and any relevant prior lesson.
The change's `proposal.md` must state the learning objective and the non-goals (no WASM call, no
solver change, no second production path).

### `specs/web-explainers/spec.md`

Add only the algorithm-specific requirements. The existing capability already covers the
cross-cutting requirements: discoverability (route, docs CTA, index link), accessibility,
responsive layout, reduced motion, and deterministic simulation. A new explainer adds:

- its storyboard and stage order;
- its fixture and the invariants the fixture must satisfy;
- its interaction model (controls, selections) and the honesty rule for statistics;
- any algorithm-specific teaching requirement.

Each requirement needs a `#### Scenario:` with a WHEN/THEN. Keep the delta testable.

### `design.md` additions

The design must include, beyond the generic sections:

1. **Learning objective.** One sentence: what the visitor should understand after the last
   stage. Name the misconception it corrects.
2. **Storyboard.** The stages, in order, and why that is the shortest path to the aha. State
   what the visitor sees at each stage and what changes between them. State is point-in-time:
   when an epoch is split into penalty, move, and close frames, each effect (penalty map,
   best update, chart point) lands only on the frame that causes it, in-progress frames carry
   the previous epoch's state, and pre/post frames are labelled.
3. **Pinned fixture.** Either the exact coordinates/tours as constants, or a deterministic
   generation rule. List the invariants that make the lesson visible (shared-edge ratio,
   cycle count, diff degree, exact costs). The fixture is pinned, not searched at runtime.
   Exhaustive verification (brute-force optimum, tie-all, polish-unlock) lives in Vitest
   against pinned constants; the runtime module performs no search or enumeration.
4. **Interaction model.** What the visitor can change (stage, playback, selections,
   strategy) and what is fixed for reproducibility. State which changes rebuild later
   frames. When a preview conflicts with the current frame's tour, render it in a separately
   labelled context for the tour it describes instead of disabling the interaction. Reserve
   layout space so dynamic previews never move their controls, and gate hover on hover
   capability while keeping focus, click, and tap. Separate hover, focus, and pinned selection
   state, and let the most recent intentional input win: keyboard focus or activation
   supersedes a stationary hover, a later pointer entry may temporarily override focus,
   pointer exit restores focus, and pinned state persists. Clear frame-scoped selections and
   deferred focus flags synchronously on every navigation path so the first render of a new
   frame never shows stale state.
5. **Visual language.** Edges, colours, dashes, badges, legends, and the statistics panel.
   Explainers use their own scoped palette; follow `docs/web-design.md`. Tables use semantic
   headers and complete rows; charts label completed epochs as history, distinct from current
   metrics, and keep endpoint labels from overlapping. Keep an entity's original identity in
   labels, styles, and previews when a later stage merges or reindexes it. Convey selection
   and balance state with an accessible name or text alternative, not colour or outline alone,
   with contrast on every fill band; when that text is added, choose a form that fits the
   layout budget and assert the measured width on the widest frame. Layout thresholds in the
   plan are measured values, not guesses.
6. **Honesty rule.** Every length, delta, and count is computed from the fixture; the
   explainer never fabricates an improvement. If a branch is unreachable in the UI, cover it
   in a unit test and say so. The final frame's payoff is the lesson's proof: compute it once,
   render it from that value in every surface that reports it (statistics, comparison, live
   summary), and derive each frame's depth, gain, and verdict from the trace instead of
   hardcoding them. Name a test for each surface on the final frame of each mode. (The LK
   explainer shipped a false "no move" in two surfaces because the fixes and tests went one
   surface at a time; see `docs/web-explainers/lessons.md`.) Every frame's copy is derived
   from that frame's stage, kind, and trace: do not reuse another epoch's sentence, state the
   algorithm's rule rather than a fixture coincidence, render per-winner arithmetic when a
   rule applies to several winners, and gate trajectory-dependent notes on the premise they
   assume. Read displayed values from the frame or payoff instead of recomputing them in
   the view, and use one shared formatter. Displayed deltas preserve a nonzero value's sign;
   tests assert exact display rounding, not only that operands re-add within a tolerance.
   Numeric examples, formatting round-trips, exact thresholds, and quoted copy in the design
   and spec are test contracts: derive them with the same formatter and rounding rule the
   explainer ships, and update the approved change together with the tests when implementation
   necessarily differs.
7. **Registration checklist.** `EXPLAINER_META` / `EXPLAINER_IDS`, the static import and
   `id === ...` branch in `pages/algorithms/[id]/explainer/index.astro`, `EXPLAINER_SOLVERS`
   in `nav-data.ts`, `hasExplainer: true` on the algorithm page, the docs CTA, and the
   algorithms-index link.
8. **Non-goals.** No WASM call, no solver/CLI/API/benchmark change, no general playground,
   no arbitrary uploaded instances.

### `tasks.md` groups

Use the same shape as the SFC and EAX explainers:

1. fixture and pure simulation (each task lists its Vitest invariant);
2. storyboard component (render, stages, controls, selections, statistics, a11y);
3. registration and docs;
4. Playwright coverage (route, docs CTA, index link, keyboard, narrow viewport, seeded
   selection, the empty/unreachable branches, the final-frame payoff in every surface that
   reports it in each mode, at least one teaching detail's rendered SVG endpoint plus the copy
   that names its rule, point-in-time frame state and pre/post labels, structural and geometry
   assertions such as semantic table headers and row counts, SVG label bounds and
   non-overlapping labels, `toBeInViewport({ ratio: 1 })` for narrow controls rather than
   only `toBeVisible()`, hover/touch stability so a dynamic preview never moves its trigger,
   mutation-checkable regression assertions that fail against the pre-fix behavior or a
   deliberate mutation, effective rendered geometry after marker transforms and scaling,
   event-time and first-render state, geometry captured before touch or tap, base state after
   removals as well as overlays, exact labeled rows and cells instead of whole-container
   substrings, mixed keyboard and pointer input precedence sequences, stable entity identities
   after merges, accessible names and contrast for non-colour state, and width regression on
   the widest wording);
5. integration gate (`npx tsc --noEmit`, `task web:test`, `task web:build`, the new
   Playwright spec, `markdownlint` on the docs page).

Every task states how to verify it. Exhaustive verification enumerations belong in Vitest
against pinned constants, not in the runtime module. Do not leave testing or documentation to
a final catch-all group.

## Phase 3: plan review (Gemini)

The planner opens a PR for the OpenSpec change. The `explainer-plan-reviewer` agent runs on
Gemini Carbon: it confirms `openspec validate --strict` passes, reviews the plan against
this checklist, posts the findings on the PR with `gh pr comment`, and hands the actionable
ones back to the planner. Gemini Carbon is the plan reviewer; there is no separate
plan-review model.

## Phase 4: implement

The implementor follows `openspec-apply-change` and builds the approved plan:

- `*-algo.ts`: pure simulation, pinned fixture, invariants from the design, no imports from
  the solver or WASM, and no runtime search or verification enumeration (exhaustive checks
  live in Vitest against pinned constants).
- `*.tsx`: the storyboard, controls, selections, statistics, screen-reader summary, reduced
  motion, narrow layout.
- registration in every place listed in the design.
- Vitest for the pure module; Playwright for the interaction and accessibility flow.

Do not change the Rust solver, WASM, API, CLI, or benchmarks.

## Phase 5: build review

The build reviewer runs on GPT-6.2 Sol. It checks the implementation against the approved
spec and this checklist, and runs the tests. Report a verdict and prioritized findings; do not
edit files. On the final frame, check that every surface that reports the payoff agrees with
the computed result, and that one drawn endpoint and its callout copy match the trace. Green
frame-data tests are not enough for either check. Re-check every fix against the finding's
original contract and its adjacent contracts. A fix that disables or removes required
behavior (a preview, a control, a reported surface) is itself a finding. A localized fix is
not closed until affected frame kinds, narrow hover/touch layout, accessibility, and runtime
cost are re-tested, not only the line that changed. Check rendered structure and geometry
(semantic table headers and rows, non-overlapping SVG labels, narrow controls fully in the
viewport), not only text presence. Mutation-check each regression test by reverting or
corrupting the fixed value and confirming the test fails; confirm assertions read effective
rendered geometry, event-time and first-render state, pre-interaction geometry, and base state
after removals, not raw attributes, eventual DOM, or whole-container substrings. Exercise
mixed keyboard and pointer sequences and confirm the most recent intentional input wins and
frame-scoped state clears synchronously; check that merged or reindexed entities keep their
original identities and that non-colour state has accessible text and contrast. Confirm plan
numeric examples and layout thresholds match the shipped formatter and measured layout.

## Phase 6: cold learner review

After the build review passes, `explainer-learner-reviewer` runs on GPT-6.2 Sol in a fresh
session. It walks the explainer before reading the design intent, narrates each stage, tries
the interactions, states the takeaway and the misconception corrected, and only then compares
its cold read with the approved learning objective. It returns `objective-legible` or
`needs-rework`.

This is a learner proxy, not real user research. It does not repeat the build reviewer's spec
checklist and does not edit files. A `needs-rework` verdict returns to the implementor and the
planner before merge. The build reviewer re-runs the affected delivery gates after any code
change; then the learner reviewer re-checks its findings. Localized fixes get a targeted
re-check in the context where the learner met the issue, including narrow-screen layout and
control proximity; a material storyboard or objective change gets a new cold pass in a fresh
session.
The learner reviewer, not the build reviewer, confirms its own findings are closed.

## Phase 7: retrospective

After merge, `explainer-retrospective` closes the loop. It confirms blocking findings are
closed, records a dated lesson in `docs/web-explainers/lessons.md` when the experience
generalizes, updates this checklist or an agent instruction when the lesson should change
future work, and names any follow-up. It makes those tracked edits on a fresh branch, opens a
PR, and asks `ocr` for a review; it does not push them directly to `master`.

The retrospective does not change the explainer or the solver. Its next-plan input is what the
next brainstormer or planner should do differently.

## Definition of done

- [ ] The learning objective is stated and visible by the final stage.
- [ ] The final payoff is computed once, rendered from that value by every surface, and
      asserted on the final frame of each mode.
- [ ] The storyboard is ordered and each stage earns its place; any derived value it shows
      carries the arithmetic that produced it.
- [ ] Frame state is point-in-time: in-progress frames carry the previous epoch's state until
      the frame that causes the change, and pre/post frames are labelled.
- [ ] The fixture is pinned, legible, and its invariants are asserted in Vitest.
- [ ] The explainer module performs no runtime search or verification enumeration; pinned
      constants and Vitest own exhaustive checks.
- [ ] Every statistic is computed from the fixture; no fabricated numbers, and no hardcoded
      depth, gain, or verdict in a frame.
- [ ] At least one drawn endpoint and the callout that names its rule are asserted in the
      browser test, not only in the frame data.
- [ ] Rendered structure and geometry are asserted: semantic table headers and rows, every
      payoff surface, SVG label bounds and non-overlapping labels, and narrow controls fully in
      the viewport, not only visible or matched by substring.
- [ ] Regression assertions fail against the pre-fix behavior or a deliberate mutation, and
      read effective rendered geometry, event-time state, pre-interaction geometry, and base
      state after removals.
- [ ] Required interactions survive in their correct frame context; dynamic previews do not
      move their trigger, and touch, hover, keyboard, and narrow layouts are covered.
- [ ] The most recent intentional input wins, and frame-scoped selections and deferred focus
      flags clear synchronously on every navigation path.
- [ ] Merged or reindexed entities keep their original identities, and state shown by colour
      or outline has an accessible name and contrast.
- [ ] Numeric examples and layout thresholds in the plan match the shipped formatter and
      measured layout.
- [ ] Fixes are re-checked against the original contract and adjacent contracts; a fix that
      disables required behavior is blocked.
- [ ] The explainer is a visualization, not a second solver.
- [ ] Keyboard, screen-reader summary, reduced motion, and narrow viewport are covered.
- [ ] Registered in `EXPLAINER_META`, `EXPLAINER_IDS`, the explainer route, `nav-data.ts`,
      the algorithm page, and the algorithms index.
- [ ] `npx tsc --noEmit`, `task web:test`, `task web:build`, the Playwright spec, and
      `markdownlint` pass.
- [ ] The cold learner review returns `objective-legible`, or its findings are closed.
- [ ] After merge, the retrospective records any reusable lesson and the next-plan input, and
      opens the record PR.

## References

- `openspec/specs/web-explainers/spec.md` — the cross-cutting behavioral contract.
- `openspec/changes/archive/2026-11-14-add-sfc-explainer/` and
  `2026-11-22-add-eax-explainer/` — two worked examples.
- `docs/web-design.md` — palette, typography, and anti-patterns.
- `docs/web-explainers/lessons.md` — durable cross-explainer lessons from retrospectives.
- The EAX, SFC, BHK, and Christofides explainers under `teeline-web/src/explainers/` are the
  strongest current references for a pinned fixture, a storyboard, and honest statistics.
