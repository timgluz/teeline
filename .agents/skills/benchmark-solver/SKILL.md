---
name: benchmark-solver
description: Re-measure one solver's Tier A benchmark rows and publish them to the live benchmark tree. Use when adding a solver to the published benchmarks or re-measuring a single changed solver. Enforces the shared-code comparability guard before publishing.
allowed-tools: Bash(git:*), Bash(cargo:*), Bash(task:*), Bash(scripts/bench-matrix.sh:*), Bash(scripts/publish-benchmarks.sh:*), Bash(cf:*), Bash(curl:*), Bash(jq:*), Bash(awk:*)
license: MIT
compatibility: Requires the Rust toolchain, jq, GNU time, network access to static.tspsolver.com, and an authenticated cf CLI (or wrangler) plus CF_R2_BUCKET for publishing.
metadata:
  author: teeline
  version: "1.0"
---

# Benchmark one solver and publish it

The benchmark cadence is manual and differential: at a release, re-measure only the solvers
that changed, then publish. `scripts/bench-matrix.sh --solver <id>` appends rows to the
git-ignored `bench/runs/tier-a.jsonl`; `scripts/publish-benchmarks.sh` merges those rows with the
live tree and uploads the result. Each published shard carries its own `measurement` block
(commit, version, date, environment), so a differential publish is visible to consumers.

## Workshop phases: Check and Act

This skill is one capability used at two points in the software-development workshop:

- **Check, `sd-benchmarker`:** run Preconditions, the Comparability guard, Run, and Verify the
  rows. Add the determinism evidence and compare the measured rows with the approved
  acceptance bar. Return `bar-met`, `bar-missed`, `not-comparable`, or `blocked` with the
  evidence table. Do not publish or upload anything.
- **Act, `sd-publisher`:** after merge and after the build reviewer has accepted the evidence,
  run Publish and Verify live. Reconcile the measurement commit with the merged commit first,
  then archive the change and record the predicted-versus-shipped outcome.

The benchmarker produces evidence; `sd-build-reviewer` judges it. Publication is never the
benchmarker's decision, and a failed comparability guard is a Check finding rather than an Act
surprise.

## Preconditions

- A clean working tree. `bench-matrix.sh` records `dirty: true` on every row when it is not, and
  that value is published. Commit or stash first.
- `cargo`, `jq`, and GNU `time` (`/usr/bin/time`).
- For publishing: the `cf` CLI (preferred) or `wrangler`, an authenticated session, and
  `CF_R2_BUCKET` (the bucket behind `static.tspsolver.com`; run `cf r2 buckets list` if unsure).
- Network access to `https://static.tspsolver.com/bench/v2/index.json` (the publisher fetches the
  previous tree to merge with).

## Comparability guard (do not skip)

A single-solver run is only honest when the code shared by every solver has not changed since the
others were measured. Before running or publishing, find the baseline commit of the solvers you
are **not** re-measuring:

```bash
jq -r '.measurement.git_commit' bench/runs/tier-a.jsonl | sort | uniq -c
```

Then check the shared files since that commit:

```bash
git diff --name-only <baseline>..HEAD -- \
  src/tsp/distance_matrix.rs src/tsp/kdtree.rs src/tsp/tsplib.rs \
  src/tsp/comparison.rs src/tsp/mod.rs src/tsp/pipeline.rs src/tsp/graph.rs
```

- **No output** → proceed; the new rows are comparable with the existing tree.
- **Any output** → **refuse to publish** and recommend a full sweep
  (`scripts/bench-matrix.sh bench/matrix/tier-a.toml`) instead. Publishing one solver on newer
  shared code would rank incomparable numbers together under one tier. If a one-off mixed tree is
  genuinely intended (for example, adding a solver that did not exist at the baseline), say so
  explicitly in the PR or issue and record the version mix; do not let the guard pass silently.
- Multiple baseline commits in the count → the tree is already mixed. Reconcile it (a full sweep)
  before adding more, or state the mix explicitly.

## Run

```bash
cargo build -p teeline-cli --release
scripts/bench-matrix.sh bench/matrix/tier-a.toml --solver <id>   # or: task bench:tierA -- --solver <id>
```

`<id>` is the doc id or CLI name in `bench/solvers.json` (for example `eax` or `memetic_eax`). The
sweep is resumable: existing `ok` rows for the cell are kept, a truncated final line is repaired,
and `--retry-errors` re-measures cells whose previous attempt errored. Do not `--force` a solver
that is already published unless you intend to replace its whole shard.

## Verify the rows

```bash
jq -r 'select(.solver=="<id>") | .status' bench/runs/tier-a.jsonl | sort | uniq -c
jq -r 'select(.solver=="<id>") | .measurement.git_commit' bench/runs/tier-a.jsonl | sort -u
```

Expect one row per (instance × run) in the solver's family coverage: 60 for
`meta`/`constructive`/`local` (12 instances × 5 runs), 15 for `exact` (3 × 5). Timeouts are facts,
not failures — publish them as measured and do not weaken the budget to hide them.

## Publish (Act)

`sd-publisher` runs this section after merge. A **full-suite release** publishes everything and
refreshes the problem leaderboards. A
**single-solver upload** (`--solver <id>`) publishes one solver's shard + `index.json` between
releases and leaves the leaderboards untouched:

```bash
# full suite (big release)
scripts/publish-benchmarks.sh --tier a --only r2 --dry-run
CF_R2_BUCKET=<bucket> scripts/publish-benchmarks.sh --tier a --only r2

# one solver (algorithm page stays current between releases)
scripts/publish-benchmarks.sh --tier a --solver <id> --only r2 --dry-run
CF_R2_BUCKET=<bucket> scripts/publish-benchmarks.sh --tier a --solver <id> --only r2
```

`--solver` uploads only that solver's shard and `index.json`; the other shards are carried over
and the problem leaderboards are **not** rewritten (add `--merge-leaderboards` if that mix is
deliberate, but `--snapshot` requires it because a snapshot must be complete). Always dry-run
first; it stages and validates the tree without credentials or uploads:

```bash
scripts/publish-benchmarks.sh --tier a --solver <id> --only r2 --dry-run
```

Inspect the staging:

```bash
jq '.solvers | map(.id)' build/bench-json/v2/index.json
jq '.measurement' build/bench-json/v2/algorithms/<id>.json
```

The differential merge must keep every previously published solver and **add** `<id>`. If any
other solver disappears, stop — the publisher's guard means the previous tree was not fetched or
is unreadable.

Then publish (use `--only criteriondb` only when the release flow includes it). Repeat the
command you dry-ran — keep `--solver <id>` for a single-solver upload:

```bash
CF_R2_BUCKET=<bucket> scripts/publish-benchmarks.sh --tier a --only r2
# or, for one solver:
CF_R2_BUCKET=<bucket> scripts/publish-benchmarks.sh --tier a --solver <id> --only r2
```

For a release tag, add `--snapshot <tag>`. Snapshots are immutable; the publisher refuses to
overwrite one without `--force-snapshot`.

## Verify live

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://static.tspsolver.com/bench/v2/algorithms/<id>.json
curl -s https://static.tspsolver.com/bench/v2/index.json | jq -e --arg id <id> '.solvers | any(.id == $id)'
```

`200` and `true` mean the shard and manifest are live. The algorithm page and the benchmark
comparison dropdown read the shard and `bench/solvers.json` at runtime, so no site rebuild is
needed. The algorithm page's `#benchmarks` section and the dropdown should now show `<id>`.

## Guardrails

- `bench/runs/*.jsonl` is git-ignored: never try to commit the run log. The published tree is the
  deliverable; the shard's `measurement` block is its provenance.
- Do not use `--first-publish` to bypass the previous-tree merge; it replaces the live manifest
  with only this run's solvers and drops every other shard and leaderboard.
- Do not present incomparable budgets as one line; the budgets are published alongside the data.
- A solver with `deterministic: false` must stay that way unless `bench/solvers.json` carries
  measured `determinism_evidence` (the website tests enforce this).
- If the publisher reports "rows for solver X carry different provenance", the run log mixes two
  builds for that solver. Re-measure that solver in full; do not hand-edit the rows.
