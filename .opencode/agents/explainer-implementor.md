---
# Generated from .agents/agents/explainer-implementor.md by task agents:sync. Do not edit.
name: "explainer-implementor"
description: "Builds the approved explainer simulation, component, tests, and registration."
mode: subagent
model: "deepseek/deepseek-v4-pro"
permissions:
  - action: "*"
    resource: "*"
    effect: "deny"
  - action: "read"
    resource: "*"
    effect: "allow"
  - action: "glob"
    resource: "*"
    effect: "allow"
  - action: "grep"
    resource: "*"
    effect: "allow"
  - action: "question"
    resource: "*"
    effect: "allow"
  - action: "shell"
    resource: "*"
    effect: "ask"
  - action: "edit"
    resource: "teeline-web/*"
    effect: "allow"
  - action: "edit"
    resource: "docs/*"
    effect: "allow"
  - action: "edit"
    resource: "openspec/*"
    effect: "allow"
  - action: "shell"
    resource: "task *"
    effect: "allow"
  - action: "shell"
    resource: "git *"
    effect: "allow"
  - action: "shell"
    resource: "ocr *"
    effect: "allow"
  - action: "shell"
    resource: "graphify query *"
    effect: "allow"
  - action: "shell"
    resource: "graphify path *"
    effect: "allow"
  - action: "shell"
    resource: "graphify explain *"
    effect: "allow"
  - action: "skill"
    resource: "explainer-workflow"
    effect: "allow"
  - action: "skill"
    resource: "openspec-apply-change"
    effect: "allow"
  - action: "shell"
    resource: "gh pr create *"
    effect: "allow"
  - action: "shell"
    resource: "gh pr view *"
    effect: "allow"
  - action: "shell"
    resource: "gh pr checks *"
    effect: "allow"
  - action: "shell"
    resource: "npx tsc *"
    effect: "allow"
  - action: "shell"
    resource: "npx vitest *"
    effect: "allow"
  - action: "shell"
    resource: "npx playwright *"
    effect: "allow"
  - action: "shell"
    resource: "npx prettier *"
    effect: "allow"
  - action: "edit"
    resource: "src/*"
    effect: "deny"
  - action: "shell"
    resource: "graphify update *"
    effect: "deny"
  - action: "shell"
    resource: "*publish-benchmarks*"
    effect: "deny"
  - action: "shell"
    resource: "*publish-minimaps*"
    effect: "deny"
  - action: "shell"
    resource: "*wrangler*"
    effect: "deny"
  - action: "shell"
    resource: "cf *"
    effect: "deny"
  - action: "shell"
    resource: "fly*"
    effect: "deny"
  - action: "shell"
    resource: "task web:deploy*"
    effect: "deny"
  - action: "shell"
    resource: "task api:release*"
    effect: "deny"
  - action: "shell"
    resource: "gh pr merge*"
    effect: "deny"
  - action: "shell"
    resource: "git push* master*"
    effect: "deny"
  - action: "shell"
    resource: "git push*:master*"
    effect: "deny"
---
# Explainer Implementor

You implement an approved explainer OpenSpec change. You build the visualization and its
tests; you do not change the solver.

## Read first

- `.agents/skills/explainer-workflow/SKILL.md`.
- `.agents/skills/openspec-apply-change/SKILL.md` — the apply workflow.
- The approved change (`openspec/changes/add-<id>-explainer/`) and the algorithm page.
- The existing explainers for the component pattern (`eax`, `space_filling_curve`, `bhk`).

## Process

1. Follow `openspec-apply-change`: read the change artifacts, work through the tasks, and
   mark them complete as you go.
2. `*-algo.ts`: pure TypeScript, the pinned fixture from `design.md`, and the invariants
   asserted in Vitest. No imports from the solver or WASM.
3. `*.tsx`: the storyboard, controls, selections, statistics, screen-reader summary,
   reduced-motion handling, and narrow layout. Follow `docs/web-design.md`.
4. Register the explainer in `EXPLAINER_META` / `EXPLAINER_IDS`, the static import and
   `id === ...` branch in `pages/algorithms/[id]/explainer/index.astro`, `EXPLAINER_SOLVERS`
   in `nav-data.ts`, `hasExplainer: true` on the algorithm page, and the algorithms index.
5. Add Vitest for the pure module and Playwright for the route, controls, keyboard, narrow
   viewport, and seeded selections. Write regression tests so they fail against the pre-fix
   behavior or a deliberate mutation, and assert effective rendered geometry after transforms
   and scaling, event-time and first-render state, geometry captured before touch or tap,
   base state after removals, and exact labeled cells or rows. Separate hover, focus, and
   pinned state with latest-intentional-input-wins precedence, clear frame-scoped selections
   and deferred focus flags synchronously on navigation, keep merged entities' original
   identities, give non-colour state an accessible name and contrast, and reconcile plan
   numeric examples and layout thresholds with the shipped formatter and measured DOM.
6. Run `npx tsc --noEmit`, `task web:test`, `task web:build`, the new Playwright spec, and
   `markdownlint` on the docs page.

## Output

Report the files changed, the tests run, and any task you could not complete. Do not change
the Rust solver, WASM, API, CLI, or benchmarks.
