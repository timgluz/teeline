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

This skill is one capability used at three points in the software-development workshop:

- **Pre-merge Check, `sd-benchmarker`:** run Preconditions, the Comparability guard, Run, and
  Verify the rows on the committed PR branch. Compare the preview with the acceptance bar and
  finalize the determinism fields in `bench/solvers.json`. Return `bar-met`, `bar-missed`,
  `not-comparable`, or `blocked`. The preview informs the merge gate; it is not publishable
  because squash-merge orphans its commit.
- **Post-merge Check, `sd-benchmarker`:** from clean `master`, measure the publish candidate
  with a fresh run log, or `--force` for this solver when replacing its shard is intended. A
  plain resumable rerun keeps the old cells and measures nothing. Every row must carry the
  merge commit. Hand the table and the preview diff to `sd-build-reviewer`.
- **Act, `sd-publisher`:** after `sd-build-reviewer` returns `publish-approved` and the user
  confirms the upload, run Publish and Verify live on the exact reviewed row set, then archive
  the change and record the outcome in a PR.

The benchmarker produces evidence; `sd-build-reviewer` judges it at both gates. Publication is
never the benchmarker's decision, and a failed comparability guard is a Check finding rather
than an Act surprise.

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

`bench/runs/tier-a.jsonl` is git-ignored, so a fresh checkout has no baseline. In that case,
read the published `measurement.git_commit` values from the live `index.json` or the shard
files under `https://static.tspsolver.com/bench/v2/` and use those as the baseline:

```bash
curl -s https://static.tspsolver.com/bench/v2/index.json | jq '.solvers'
curl -s https://static.tspsolver.com/bench/v2/algorithms/<id>.json | jq '.measurement'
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
  shared code would rank incomparable numbers together under one tier.
- **The new-solver or deliberate-mix exception** requires an explicit request from
  `sd-benchmarker` and approval from `sd-build-reviewer` on the PR, naming the version mix and
  the reason. `sd-publisher` refuses to upload without that recorded approval; the benchmarker
  cannot grant its own exception.
- Multiple baseline commits in the count → the tree is already mixed. Reconcile it (a full sweep)
  before adding more, or obtain the same explicit exception.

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

`sd-publisher` runs this section only after the post-merge `publish-approved` verdict. It first
shows the user the exact non-dry-run command and waits for confirmation. A **full-suite release**
publishes everything and refreshes the problem leaderboards. A
**single-solver upload** (`--solver <id>`) publishes one solver's shard + `index.json` between
releases and leaves the leaderboards untouched:

```bash
# full suite (big release)
scripts/publish-benchmarks.sh --tier a --only r2 --dry-run
CF_R2_BUCKET=<bucket> scripts/publish-benchmarks.sh --tier a --only r2

# one solver from the approved post-merge artifact
scripts/publish-benchmarks.sh --tier a \
  --runs <approved-post-merge.jsonl> --solver <id> --only r2 --dry-run
CF_R2_BUCKET=<bucket> scripts/publish-benchmarks.sh --tier a \
  --runs <approved-post-merge.jsonl> --solver <id> --only r2
```

`--runs <path>` makes the reviewed candidate the published row set. Never publish
`bench/runs/tier-a.jsonl` when a separate post-merge artifact was approved; that log may still
contain preview rows.

`--solver` uploads only that solver's shard and `index.json`; the other shards are carried over
and the problem leaderboards are **not** rewritten (add `--merge-leaderboards` if that mix is
deliberate, but `--snapshot` requires it because a snapshot must be complete). Always dry-run
first; it stages and validates the tree without credentials or uploads:

```bash
scripts/publish-benchmarks.sh --tier a \
  --runs <approved-post-merge.jsonl> --solver <id> --only r2 --dry-run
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
command you dry-ran — keep `--runs <path>` and `--solver <id>` for a single-solver upload:

```bash
CF_R2_BUCKET=<bucket> scripts/publish-benchmarks.sh --tier a --only r2
# or, for one solver from the approved post-merge artifact:
CF_R2_BUCKET=<bucket> scripts/publish-benchmarks.sh --tier a \
  --runs <approved-post-merge.jsonl> --solver <id> --only r2
```

For a release tag, add `--snapshot <tag>`. Snapshots are immutable; the publisher refuses to
overwrite one without `--force-snapshot`.

## Verify live

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://static.tspsolver.com/bench/v2/algorithms/<id>.json
curl -s https://static.tspsolver.com/bench/v2/index.json \
  | jq -e --arg id <id> '.solvers | any(.id == $id)'
curl -s https://static.tspsolver.com/bench/v2/algorithms/<id>.json \
  | jq -e --arg commit <merge-commit> \
      '.measurement.git_commit == $commit and .measurement.dirty == false'
```

`200` and `true` mean the shard and manifest are live, and the shard carries the merged
commit. The algorithm page and comparison dropdown read the shard and `bench/solvers.json` at
runtime, so no site rebuild is needed. The page's `#benchmarks` section and the dropdown should
now show `<id>`.

Before closing the record, also verify:

- the shard has the expected instance and run counts, and its medians match the approved
  candidate;
- the index still lists every previously published solver;
- a sample of existing shards still returns HTTP 200.

A failed check is a publication failure. Stop and report it; do not archive the change or
update the candidate and research records.

## Guardrails

- `sd-benchmarker` stops after measurement and verification. It never invokes the publisher.
  `sd-publisher` never runs `bench-matrix.sh`; it uploads only the post-merge rows accepted at
  the publish gate.
- `bench/runs/*.jsonl` is git-ignored: never try to commit the run log. The published tree is the
  deliverable; the shard's `measurement` block is its provenance.
- Do not use `--first-publish` to bypass the previous-tree merge; it replaces the live manifest
  with only this run's solvers and drops every other shard and leaderboard.
- Do not present incomparable budgets as one line; the budgets are published alongside the data.
- A solver with `deterministic: false` must stay that way unless `bench/solvers.json` carries
  measured `determinism_evidence` (the website tests enforce this).
- If the publisher reports "rows for solver X carry different provenance", the run log mixes two
  builds for that solver. Re-measure that solver in full; do not hand-edit the rows.
