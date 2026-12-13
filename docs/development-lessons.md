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
- **Preventive change:** `sd-publisher` and `.agents/skills/benchmark-solver/SKILL.md` now require
  `--runs <approved-artifact> --solver <id>` for a single-solver publish, plus a live
  provenance check before the record is closed. A failed live check is a publication failure,
  not a reason to archive or update the records.
- **Escaped findings:** none after merge; the preview-to-post-merge deltas were within the run-to-run spread, and the live shard matches the approved rows.
- **Links:** PR [#927](https://github.com/timgluz/teeline/pull/927), merge `ff274060`, issue [#925](https://github.com/timgluz/teeline/issues/925), shard [ruin_recreate](https://static.tspsolver.com/bench/v2/algorithms/ruin_recreate.json), research [sisr-tsp.md](research-notes/sisr-tsp.md), plan [plans/sisr-tsp.md](research-notes/plans/sisr-tsp.md).

### 2026-12-13: `or_opt` Tier A rebaseline to the candidate-list default

- **Change:** `or_opt` Tier A rebaseline, issue [#935](https://github.com/timgluz/teeline/issues/935), measured from clean master `823688ed`.
- **Predicted:** replace the stale full-scan `or_opt` shard (measured at `fe89b6a9`) with the current candidate-list default, accepting a small cost increase for a large wall-time reduction while preserving the other 27 shards and the leaderboards.
- **Shipped:** live `or_opt` shard at `823688ed` (`dirty=false`), 60/60 `ok`, 0 timeouts; dsj1000 median 20,754,002 in 95.9 s becomes 20,921,296 in 1.25 s, a deliberate +0.806% cost increase and a 76.9x median wall-time improvement. ch150 +11 and a280 +22 were disclosed. Live shard: [or_opt](https://static.tspsolver.com/bench/v2/algorithms/or_opt.json).
- **Lesson:** a benchmark shard must be remeasured when the shipped default search strategy changes; the old full-scan row is not comparable with the candidate-list default, even when the tour costs look close.
- **Preventive change:** the publish gate for a deliberate single-solver/mixed-tree replacement requires an explicit `sd-build-reviewer` exception that names the changed default and the preserved shards; the two residual gaps are tracked as [#936](https://github.com/timgluz/teeline/issues/936) and [#937](https://github.com/timgluz/teeline/issues/937).
- **Escaped findings:** the stale a280 note in `bench/solvers.json` ([#936](https://github.com/timgluz/teeline/issues/936)) and the candidate-list docs gap in `docs/algorithms/or-opt.md` ([#937](https://github.com/timgluz/teeline/issues/937)); both are nonblocking and assigned to `sd-implementor`.
- **Links:** issue [#935](https://github.com/timgluz/teeline/issues/935), shard [or_opt](https://static.tspsolver.com/bench/v2/algorithms/or_opt.json), follow-ups [#936](https://github.com/timgluz/teeline/issues/936), [#937](https://github.com/timgluz/teeline/issues/937).

### 2026-12-13: A crash finding must be visible and tracked

- **Change:** `ruin_recreate` adversarial review and the uppercase CLI fix [#932](https://github.com/timgluz/teeline/pull/932).
- **Predicted:** a public-surface crash would be surfaced and tracked before the review closed.
- **Shipped:** the review found that `teeline solve RR` panicked in shared solver dispatch, but reported it as a low, not-a-merge-blocker finding. It was nearly left as an untracked note; the fix became PR #932 only after the user asked for it.
- **Lesson:** a panic, abort, data-loss, or memory-safety bug is not a low-severity style note. It must be prominent in the review verdict. If it is pre-existing or outside the current change, it still needs a GitHub issue with the exact reproduction; a silent `accepted-risk` or `out-of-scope` label is how bugs get ignored.
- **Preventive change:** `sd-adversarial-reviewer` and `sd-build-reviewer` now require a visible crash section and an issue request; the shared PDCA rule is in [docs/agents.md](agents.md).
- **Escaped findings:** the crash was found but not tracked; no issue existed until the fix. The fix is PR [#932](https://github.com/timgluz/teeline/pull/932).
- **Links:** PR [#932](https://github.com/timgluz/teeline/pull/932), shared rule in [docs/agents.md](agents.md).
