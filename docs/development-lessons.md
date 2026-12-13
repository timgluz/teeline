# Software-development lessons

Durable outcome records and process lessons for the software-development workshop. Every
published change gets an entry, including changes that started from a user request and have no
research note. `sd-planner` reads this file before authoring the next plan.

## When to add one

`sd-publisher` adds an entry after merge for every change. A lesson belongs here when it should
change how the next change is planned, implemented, reviewed, benchmarked, or published. If the
lesson changes the standard, update the relevant agent instruction or checklist in the same
record PR.

## Entry format

```markdown
### YYYY-MM-DD: short title

- **Change:** the OpenSpec change, PR, and merge commit.
- **Predicted:** the acceptance bar, expected quality, or expected delivery outcome.
- **Shipped:** the measured outcome, benchmark shard, and any follow-up.
- **Lesson:** the reusable rule for the next Plan phase.
- **Preventive change:** the checklist, agent, or test that now carries the lesson, or `none`.
- **Escaped findings:** anything found after merge, or `none`.
- **Links:** PRs, issues, benchmark shards, and the research note when one exists.
```

## Lessons

No software-development outcomes recorded yet. The shared closure rules live in
`docs/agents.md`; benchmark publication conventions live in
`.agents/skills/benchmark-solver/SKILL.md`.
