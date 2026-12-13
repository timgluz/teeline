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

No cross-explainer lessons recorded yet. The existing delivery patterns remain in
`.agents/skills/explainer-workflow/SKILL.md` and `docs/dev-notes.md`.
