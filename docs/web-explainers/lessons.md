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

### 2026-12-14: Frame state is point-in-time, not the completed epoch

- **Context:** Guided Local Search explainer (`gls-algo.ts`, `gls.tsx`), split events in
  Stages 2, 4, and 5 where one epoch has penalty, move, and close frames.
- **Evidence:** Build review B1 found Stage 5 in-progress penalty and move frames showing the
  completed epoch's future `best` before the close frame discovered it
  ([PR #970](https://github.com/timgluz/teeline/pull/970)). B9 found the Stage 2 penalize
  frame table showing pre-penalty state unmarked. OCR found the Stage 4 swap strip staying
  stale after the first move, and B12 found the `S0` preview appearing on Stage 5 move frames
  that have no strip.
- **Lesson:** Each frame carries the state at its event boundary. Epoch effects land only on
  the frame that causes them: in-progress frames keep the previous epoch's `best` and penalty
  state, pre-penalty frames are marked as new, and only the close frame applies the best
  update and chart point. A strip or preview tied to an earlier tour appears only on frames
  where that tour is current and the strip exists; never key it on a broad `move` kind.
- **Preventive change:** `.agents/skills/explainer-workflow/SKILL.md` now requires
  point-in-time frame state in the design storyboard, context-scoped previews in the
  interaction model, chronology and pre/post tests in Playwright coverage, and the
  definition-of-done bullet.
- **Links:** [PR #970](https://github.com/timgluz/teeline/pull/970),
  [plan PR #963](https://github.com/timgluz/teeline/pull/963),
  [plan fixes PR #966](https://github.com/timgluz/teeline/pull/966),
  [issue #818](https://github.com/timgluz/teeline/issues/818).

### 2026-12-14: Keep verification searches in tests, never in the explainer runtime

- **Context:** GLS pinned fixture and Stage 6 exact-optimum claim (`gls-algo.ts`,
  `gls-algo.test.ts`).
- **Evidence:** B7 asked for a literal optimum assertion. The first fix added
  `bruteForceOptimum()` and called it at module init, putting a `9!/2` factorial search in
  browser code (B8 in the re-check). The fix pinned `OPTIMAL_TOUR` and `OPTIMUM`, moved the
  enumeration into Vitest, and added a test that the pinned tour matches the enumerated
  `738.1854911001964` and that the module does no factorial search.
- **Lesson:** The explainer module is a pinned trace, not a search. Exhaustive verification
  (brute-force optimum, alternative branches) belongs in Vitest against pinned constants and
  explicit expected values. When a review asks for an assertion, satisfy it in the test unless
  the shipped UI actually computes the value. Assert both that the pinned constant matches the
  enumerated result and that the runtime module contains no search.
- **Preventive change:** `.agents/skills/explainer-workflow/SKILL.md` now states the
  test-only verification rule in the design pinned-fixture item, the task instructions, the
  implement phase, and the definition of done.
- **Links:** [PR #970](https://github.com/timgluz/teeline/pull/970),
  [issue #818](https://github.com/timgluz/teeline/issues/818).

### 2026-12-14: Derive each frame's copy and tie arithmetic from that frame

- **Context:** GLS explainer Stage 2 utility copy, Stage 3 lambda readout, Stage 4 and 5
  callouts, and `Delta h` formatting.
- **Evidence:** B2 found the Stage 5 penalty callout claiming `lambda = 0, h = g` and reusing
  Epoch 1 wording, and the intro copy generalizing "longest edge" when the rule is maximum
  utility. B6 at `alpha = 0.25` showed an accepted move's negative `Delta h` as `0.0` because
  the sign vanished at one decimal. OCR found a tie-all callout naming one winner instead of
  per-winner arithmetic, a hardcoded Epoch 2 undo note that did not hold for every `alpha`,
  lambda readout recomputation drift, and duplicate alpha formatters.
- **Lesson:** Build every sentence from the current frame's stage, kind, and trace values.
  Never reuse another epoch's or stage's template. State the algorithm's actual rule, not a
  fixture coincidence. When a rule applies to multiple winners, render each winner's
  arithmetic. Gate trajectory-dependent notes on the premise they assume, read displayed
  values from the trace instead of recomputing them in the view, and use one formatter that
  preserves a nonzero delta's sign and enough precision that a nonzero value cannot render as
  `0.0`. Tests must assert sign and display rounding, not only that operands re-add within a
  tolerance.
- **Preventive change:** `.agents/skills/explainer-workflow/SKILL.md` now requires
  frame-derived copy and exact-sign rounding in the honesty rule, one formatter and per-winner
  arithmetic in the design checklist, and matching Vitest and Playwright coverage tasks.
- **Links:** [PR #970](https://github.com/timgluz/teeline/pull/970),
  [issue #818](https://github.com/timgluz/teeline/issues/818).

### 2026-12-14: Assert rendered structure and geometry, not only substrings and visibility

- **Context:** GLS Stage 6 utility table, payoff surfaces, chart labels, narrow metric labels,
  and Playwright assertions.
- **Evidence:** B3 found the Stage 6 utility grid with 3 cells in a 4-column grid and no `p`;
  B4 found only the comparison line receiving `payoff`, stats/chart/live summary omitting the
  change, the chart clipping its final label, and weak-alpha comparison text lacking
  separators; B5 found selection identity/rule and narrow metric labels implicit; B7 found
  weak substring assertions. OCR found utility table structure, chart label/domain, and
  exact-sign issues. Learner F2 found historical chart values mistakable for current metrics
  and coincident endpoint labels overlapping. The build reviewer also noted the narrow control
  regression still used `toBeVisible()` instead of full viewport intersection.
- **Lesson:** Render repeated figures through one payoff presenter and tabular data through
  semantic tables with headers and complete rows. Assert structure and geometry in the
  browser: headers, row and column counts, every surface that reports a payoff in every mode,
  SVG label bounds inside the viewBox and non-overlapping label boxes, and narrow controls
  fully in the viewport with `toBeInViewport({ ratio: 1 })`. `toBeVisible()` and substring
  checks pass for clipped or incomplete output. Label charts as completed-epoch history,
  separate from current metrics.
- **Preventive change:** `.agents/skills/explainer-workflow/SKILL.md` now requires semantic
  tables, non-overlapping chart history labels, structural and geometry assertions, and full
  viewport checks in the design visual language, Playwright tasks, build review, and
  definition of done. [Issue #972](https://github.com/timgluz/teeline/issues/972) tracks
  strengthening the current GLS narrow-viewport assertions.
- **Links:** [PR #970](https://github.com/timgluz/teeline/pull/970),
  [issue #818](https://github.com/timgluz/teeline/issues/818),
  [follow-up issue #972](https://github.com/timgluz/teeline/issues/972).

### 2026-12-14: Preserve required interactions in context and keep previews from moving controls

- **Context:** GLS Stage 4 candidate-swap preview on `s0` move frames, narrow hover/touch
  layout, and learner narrow-screen controls.
- **Evidence:** B10 fixed an `S0` preview overlay conflict on post-move tours by disabling the
  preview on move frames, which removed the required preview contract; the re-fix added a
  separately labelled "candidate preview on s0" map. B11 showed inserting that map above
  candidate rows shifted the rows, causing narrow mouse hover flicker and failed touch
  activation; fixed with a stable reserved preview area and `(hover: hover)` gating. B12 then
  showed a broad `frame.kind === 'move'` condition placing the preview on Stage 5 move frames
  with no strip; fixed by scoping to Stage 4 move frames with `frame.strip`. Learner F1 found
  the narrow-screen explanation separated from advancing controls; fixed with a responsive
  top playback set.
- **Lesson:** Do not resolve an overlay conflict by disabling a required interaction. Render
  the preview in an explicitly labelled separate context for the tour it describes, scope it
  to the exact frame kind, stage, and strip condition, and reserve its layout space so showing
  or hiding it never shifts the triggering control. Gate hover-only behavior on hover
  capability while keeping focus, click, and tap; keep advancing controls beside the
  explanation on narrow screens. Add touch, hover-stability, and no-shift regression tests at
  320 px and 390 px widths.
- **Preventive change:** `.agents/skills/explainer-workflow/SKILL.md` now covers preview
  context, reserved layout, hover capability, and narrow control proximity in the interaction
  model, Playwright tasks, learner re-check, and definition of done.
- **Links:** [PR #970](https://github.com/timgluz/teeline/pull/970),
  [issue #818](https://github.com/timgluz/teeline/issues/818).

### 2026-12-14: Re-check adjacent contracts after every localized fix

- **Context:** GLS build and OCR re-check rounds on
  [PR #970](https://github.com/timgluz/teeline/pull/970).
- **Evidence:** Four fixes introduced a new blocking finding in an adjacent contract: the B7
  test fix added the runtime brute-force search (B8); the overlay conflict fix disabled the
  required Stage 4 preview (B10); the separate preview fix moved candidate rows and broke
  narrow hover/touch activation (B11); the layout stability fix then rendered the preview on
  Stage 5 frames without a strip (B12). Each targeted check passed before the adjacent
  contract failed. OCR rounds also moved through 8, 8, 5, and 7 findings as fixes touched
  shared helpers and copy.
- **Lesson:** A fix is not closed by checking only the reported line. Re-check the original
  contract plus its blast radius: frame kinds and stage scope, runtime cost, required
  interactions, narrow hover/touch layout, accessibility, and every same-value surface. A fix
  that disables or hides required behavior is itself a finding until proven otherwise.
  Reviewer re-checks should read the changed diff and exercise adjacent frame states rather
  than only the previously failing case.
- **Preventive change:** `.agents/skills/explainer-workflow/SKILL.md` now requires adjacent
  contract re-checks in the build review phase, localized learner re-checks in context, and a
  definition-of-done blocking rule for fixes that disable required behavior.
- **Links:** [PR #970](https://github.com/timgluz/teeline/pull/970),
  [issue #818](https://github.com/timgluz/teeline/issues/818).

### 2026-12-19: Regression tests must fail on the pre-fix behavior

- **Context:** Softassign explainer (`softassign.tsx`, `softassign.spec.ts`,
  `softassign-algo.test.ts`), Phase 5 build-review rework rounds at `0469346d`, `53351cf0`,
  `2a162586`, and `b97f0c0b`.
- **Evidence:** The re-check found the B7 regression test passed against the original
  `0b3df8c5` because it checked eventual DOM state rather than the heading text at the
  `focusin` event ([re-check](https://github.com/timgluz/teeline/pull/987#issuecomment-7869839583)).
  The touch test used `.click()` and measured geometry after the tap, so it never tested
  pre-interaction stability. The marker test asserted raw path coordinates instead of the
  effective tip displacement after `refX`, `viewBox`, `markerUnits`, and `markerWidth`; the
  final pass still had to reject a `markerWidth` mutation
  ([pass](https://github.com/timgluz/teeline/pull/987#issuecomment-7870407344)). The
  applied-frame preview test checked the overlay edges but not the ordinary pre-merge cover
  edges minus the removed ones, so a corrupted base edge passed. The mode-table and statistic
  tests searched whole containers or substrings (`2` matched `692.7`)
  ([Copilot mode table](https://github.com/timgluz/teeline/pull/987#discussion_r4988338996),
  [Copilot stats](https://github.com/timgluz/teeline/pull/987#discussion_r4988339004)).
- **Lesson:** A regression test is evidence only if it fails against the pre-fix behavior.
  Assert the contract in the coordinate space and moment where the defect occurs: effective
  rendered marker displacement after all SVG marker transforms and scaling, text and state at
  the event rather than only after settling, geometry captured before touch or tap and
  normalized for scroll, and base state after removals as well as the overlay. Revert or
  mutate the fixed value to confirm the test catches it, and target exact labeled cells or
  rows instead of whole-container substrings that another value can satisfy.
- **Preventive change:** `.agents/skills/explainer-workflow/SKILL.md` now requires
  mutation-checkable regression assertions, effective rendered geometry, event-time and
  first-render state, pre-interaction geometry, base state after removals, and exact labeled
  assertions in the Playwright tasks, build review, and definition of done. The build reviewer
  and implementor instructions repeat the mutation check and effective-geometry checks.
- **Links:** [issue #889](https://github.com/timgluz/teeline/issues/889),
  [PR #987](https://github.com/timgluz/teeline/pull/987),
  [plan PR #986](https://github.com/timgluz/teeline/pull/986),
  [build review](https://github.com/timgluz/teeline/pull/987#issuecomment-7868986933),
  [re-check](https://github.com/timgluz/teeline/pull/987#issuecomment-7869839583),
  [build pass](https://github.com/timgluz/teeline/pull/987#issuecomment-7870407344).

### 2026-12-19: Make the latest intentional input win and reset frame state atomically

- **Context:** Softassign candidate preview, stage focus, and frame navigation across Stages 4
  and 5.
- **Evidence:** The B7 re-check showed that clicking `swap(1,5)`, tabbing to `swap(1,6)`, and
  pressing Enter still rendered the `swap(1,5)` arithmetic (`+102.76` instead of `+104.57`)
  because the view used `hovered ?? focused ?? inspected` and keyboard activation did not
  invalidate a stationary pointer hover
  ([re-check](https://github.com/timgluz/teeline/pull/987#issuecomment-7869839583)). N5 found
  a frame-index-keyed selection leaked the previous candidate for one render after navigation;
  the fix cleared hover, focus, and pinned state synchronously on every navigation path with a
  MutationObserver regression test. `ocr` then found a stale stage-focus flag left after
  clicking the current stage stole focus on the next Step, Back, or Run (`0773cf47`).
- **Lesson:** Separate hover, focus, and pinned state, and let the most recent intentional
  input win. Keyboard focus or activation supersedes a stale stationary hover; a later genuine
  pointer entry may temporarily override focus; pointer exit restores focus; pinned state
  persists. Clear frame-scoped selections and deferred focus flags synchronously in every
  navigation path so the first render of a new frame never shows stale state. Test mixed
  sequences (click A with the pointer stationary, Tab to B, Enter; focus B, hover C, leave C;
  pin A, focus B, hover C, leave C; change frame after any) and assert the focused button,
  pressed button, preview edges, arithmetic, and live summary together.
- **Preventive change:** `.agents/skills/explainer-workflow/SKILL.md` now requires input
  precedence, synchronous clearing, first-render checks, and mixed keyboard and pointer
  sequence tests in the interaction model, Playwright tasks, build review, and definition of
  done. The implementor instruction repeats the state separation and latest-input-wins rule.
- **Links:** [issue #889](https://github.com/timgluz/teeline/issues/889),
  [PR #987](https://github.com/timgluz/teeline/pull/987),
  [build re-check](https://github.com/timgluz/teeline/pull/987#issuecomment-7869839583),
  [fix commit `53351cf0`](https://github.com/timgluz/teeline/commit/53351cf0).

### 2026-12-19: Keep entity identity and accessible state through merges and layout changes

- **Context:** Softassign scan-order merges, matrix selection state, column-sum balance, and
  the narrow matrix layout.
- **Evidence:** Copilot found that merging C1 and C2 in scan-order mode shifted the original C3
  pair `{6,7}` to index 1, so frames 11 and 12 labeled and colored it C2 and contradicted the
  tie-break selector
  ([cycle identity](https://github.com/timgluz/teeline/pull/987#discussion_r4988338891)).
  Tie and chosen matrix cells were conveyed by outline only, column sums used color only, and
  the chosen-cell outline had low contrast on the dark `1.000` bands
  ([a11y text](https://github.com/timgluz/teeline/pull/987#discussion_r4988338906),
  [column sums](https://github.com/timgluz/teeline/pull/987#discussion_r4988338914),
  [contrast](https://github.com/timgluz/teeline/pull/987#discussion_r4988338940)). Adding the
  accessible `balanced` word inline with `white-space: nowrap` widened the matrix from about
  435 px to 701 px (N2 in the re-check), and the plan fit threshold (`~340 px` or above 360)
  contradicted the measured 441 px (N2 in the first build review). The Phase 6 cold learner
  review returned `objective-legible` with the narrow candidate-table Verdict column among
  three low findings tracked in [issue #989](https://github.com/timgluz/teeline/issues/989).
- **Lesson:** Preserve an entity's original identity when a later stage merges or reindexes
  structures, and map labels, styles, and previews through that identity. Any state shown by
  color, fill, or outline must also carry an accessible name or text alternative and enough
  contrast on every fill band. Treat text added for accessibility as a layout change: stack it
  on its own line or revise the measured width, assert width on the widest frame, and keep
  layout thresholds in the plan as measured values.
- **Preventive change:** `.agents/skills/explainer-workflow/SKILL.md` now requires stable
  entity identities, non-color state with accessible text and contrast, and width regression
  checks in the visual language, Playwright tasks, build review, and definition of done. The
  planner instruction marks layout thresholds as measured values.
- **Links:** [issue #889](https://github.com/timgluz/teeline/issues/889),
  [PR #987](https://github.com/timgluz/teeline/pull/987),
  [build review](https://github.com/timgluz/teeline/pull/987#issuecomment-7868986933),
  [build re-check](https://github.com/timgluz/teeline/pull/987#issuecomment-7869839583),
  [follow-up issue #989](https://github.com/timgluz/teeline/issues/989).

### 2026-12-19: Reconcile plan examples and exact thresholds with the shipped trace

- **Context:** Softassign approved design and spec examples for the pre-update row sum, the tie
  difference, and the matrix fit threshold.
- **Evidence:** N3 found the design and spec rounding example `2.703` did not match the
  unrounded maximum `2.702496973018019`, which the shipped direct display rounds to `2.702`;
  the fix corrected the approved change and asserted `2.702` without double-rounding. N4 found
  the approved spec scenario required "differ by less than `1e-12`" while the implementation
  rendered the computed `tieDiff` and its test asserted that the literal `1e-12` was absent;
  the fix aligned the approved scenario with the computed difference. N2 revised the fit
  threshold after the rendered matrix measured 441 px instead of the planned target.
- **Lesson:** Numeric examples, formatting round-trips, exact thresholds, and quoted copy in
  design, spec, and tasks are test contracts. Derive them with the same formatter and rounding
  rule the explainer ships (no double-rounding), and treat layout thresholds as measured values
  verified in the browser. If implementation necessarily differs, update the approved
  OpenSpec change and the tests together in the same PR instead of shipping tests that enforce
  wording or numbers the implementation does not produce.
- **Preventive change:** `.agents/skills/explainer-workflow/SKILL.md` now makes plan numeric
  examples and thresholds test contracts in the honesty rule and build review, and the planner
  instruction requires deriving examples with the shipped rule and marking layout thresholds
  unverified until measured.
- **Links:** [issue #889](https://github.com/timgluz/teeline/issues/889),
  [PR #987](https://github.com/timgluz/teeline/pull/987),
  [plan PR #986](https://github.com/timgluz/teeline/pull/986),
  [build review](https://github.com/timgluz/teeline/pull/987#issuecomment-7868986933),
  [build re-check](https://github.com/timgluz/teeline/pull/987#issuecomment-7869839583).
