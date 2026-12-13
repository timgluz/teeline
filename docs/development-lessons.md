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

### 2026-12-13: SISR ships as a teaching-tier `ruin_recreate` solver

- **Change:** `add-ruin-recreate-solver` (OpenSpec), PR [#927](https://github.com/timgluz/teeline/pull/927), merge commit `ff274060`.
- **Predicted:** beat `or_opt` and `popmusic` on 3/4 core instances without a final 2-opt pass, beat the random-removal and greedy-accept null controls, and land as a teaching-tier `meta` solver that `vns`, `gls`, and `eax` dominate.
- **Shipped:** post-merge Tier A 60/60 `ok`, 0 timeouts; berlin52 7,542 (0.00%), kroA100 21,853 (+2.68%), a280 2,700 (+4.69%), dsj1000 20,143,798 (+7.95%); floor cleared 4/4, controls beaten 4/4. Live shard: [ruin_recreate](https://static.tspsolver.com/bench/v2/algorithms/ruin_recreate.json). Blink removal tracked in [#925](https://github.com/timgluz/teeline/issues/925).
- **Lesson:** the dense full-scan prototype at a fixed iteration count was enough to decide the mechanism; the contiguous-string rule, not the 1% blink, carries the result. Do not claim the blink as the mechanism without the `gamma = 0` ablation, and keep a teaching-tier solver labelled as such even when it clears the floor.
- **Preventive change:** none in this PR; the follow-up is to state in `sd-publisher` and `.agents/skills/benchmark-solver/SKILL.md` that publication consumes the approved post-merge artifact via `--runs <path>` with `--solver <id>`, so the reviewed rows are exactly the published rows and the problem leaderboards are left intact.
- **Escaped findings:** none after merge; the preview-to-post-merge deltas were within the run-to-run spread, and the live shard matches the approved rows.
- **Links:** PR [#927](https://github.com/timgluz/teeline/pull/927), merge `ff274060`, issue [#925](https://github.com/timgluz/teeline/issues/925), shard [ruin_recreate](https://static.tspsolver.com/bench/v2/algorithms/ruin_recreate.json), research [sisr-tsp.md](research-notes/sisr-tsp.md), plan [plans/sisr-tsp.md](research-notes/plans/sisr-tsp.md).
