# Explainer lessons

Durable lessons from explainer retrospectives. A lesson belongs here when it should change how
the next explainer is brainstormed, planned, built, or reviewed. `explainer-brainstormer` and
`explainer-planner` read this file before starting. One-off defects stay in their PR; repeated
or expensive failure modes become lessons.

## When to add one

`explainer-retrospective` adds an entry after merge when the work produced a reusable finding
about fixture design, storyboard order, interaction feedback, accessibility, honest
statistics, registration, or test strategy. If the lesson changes the standard, update
`.agents/skills/explainer-workflow/SKILL.md` or the relevant agent instruction in the same PR.

## Entry format

```markdown
### YYYY-MM-DD: short title

- **Context:** the explainer and the stage or task where the issue appeared.
- **Evidence:** the review finding, test, PR, or observed behavior.
- **Lesson:** the reusable rule, stated so a future agent can apply it.
- **Preventive change:** the checklist, agent, or test that now carries the lesson, or `none`.
- **Links:** the explainer, PRs, and follow-up issues.
```

## Lessons

### 2026-12-13: Assert the final-frame payoff in every surface

- **Context:** LK chain explainer (`lk-chain-algo.ts`, `lk.tsx`), Apply & Compare stage.
  The learning objective ends on one number: depth 5 improves the pinned tour by 67.43 where
  depth 1 stalls. That number is rendered in the stats grid and the comparison table, in both
  depth modes.
- **Evidence:** The build review found the comparison table claiming "no further move" on
  depth-5 frame 20 while the data was +67.43
  ([B1](https://github.com/timgluz/teeline/pull/910#issuecomment-7671722060)). The fix
  corrected the table, and the re-check then found the stats panel on the same frame still said
  "no move" ([R1](https://github.com/timgluz/teeline/pull/910#issuecomment-7672011786)). The
  builders had hardcoded `found: false`, `depth 2`, and "Valid" until review, so a rendered
  verdict could disagree with the trace. Both defects sat on the final frame, where the lesson
  has to land, and each test asserted only the surface that had just been fixed.
- **Lesson:** The final frame is the assessment. When a lesson predicts a number, every surface
  that shows it must read one computed result, and the test must assert the value on the final
  frame of each mode in every surface. Testing one surface proves one surface; the panel beside
  it can still contradict the data. Frame builders must derive depth, gain, and verdicts from
  the trace, and a fixture change must fail a test rather than silently change the copy.
- **Preventive change:** `.agents/skills/explainer-workflow/SKILL.md` now carries the rule in
  the design "Honesty rule", the Playwright task group, the build review phase, and the
  definition of done: one computed payoff, a per-surface final-frame assertion, and no literal
  verdicts.
- **Links:** [PR #910](https://github.com/timgluz/teeline/pull/910),
  [build review](https://github.com/timgluz/teeline/pull/910#issuecomment-7671722060),
  [re-check](https://github.com/timgluz/teeline/pull/910#issuecomment-7672011786),
  [final build confirmation](https://github.com/timgluz/teeline/pull/910#issuecomment-7672103270),
  [issue #899](https://github.com/timgluz/teeline/issues/899).

### 2026-12-13: Test the rendered lesson, not only the trace

- **Context:** LK chain explainer, Stage 2 Candidate & Break and the skipped-probe frames. The
  trace carried the open end and the skip reasons; the drawing and the copy did not.
- **Evidence:** Skipped probes were drawn from the root city (`t1`) rather than the open end,
  so frame 2 drew (2, 9) when the real skip was (10, 9), and no callout named the used or
  tour-edge reason
  ([B2](https://github.com/timgluz/teeline/pull/910#issuecomment-7671722060)). The unit tests
  asserted frame counts, chains, and gains, and passed. On Stage 2 the callout showed
  `g1 = +13.38` beside running `GAIN +55.92` with no forced-break arithmetic, so the cold
  learner could copy the move but not predict which edge had to break
  ([learner review](https://github.com/timgluz/teeline/pull/910#issuecomment-7672148081)).
- **Lesson:** The visitor sees the SVG and the callout, not the trace. Assert at least one
  rendered endpoint and the text that names the rule for any visual detail a stage teaches, in
  the browser test, not only in the frame data unit test. When a frame shows a derived value
  that moves, show the arithmetic that connects it to the previous value; two balances side by
  side without the link make the learner infer the mechanism.
- **Preventive change:** `.agents/skills/explainer-workflow/SKILL.md` now requires one rendered
  endpoint plus its naming copy in the Playwright task group, and the arithmetic for any
  derived value in the design storyboard. The definition of done carries both. The LK spec
  asserts the frame 2 skip's `x1`/`y1` and the callout text.
- **Links:** [PR #910](https://github.com/timgluz/teeline/pull/910),
  [build review](https://github.com/timgluz/teeline/pull/910#issuecomment-7671722060),
  [learner review](https://github.com/timgluz/teeline/pull/910#issuecomment-7672148081),
  [learner re-check](https://github.com/timgluz/teeline/pull/910#issuecomment-7672217473),
  [issue #899](https://github.com/timgluz/teeline/issues/899).
