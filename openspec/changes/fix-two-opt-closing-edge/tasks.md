# Tasks

## 1. Reproduce the bug and audit the move set before any fix

- [x] 1.1 Add a deterministic 4-city fixture in `tests/two_opt_closing_edge.rs` where the only improving move is `(i, j) = (1, 3)`. Run it and confirm it fails on the current code; record the command and the failure in the PR.
- [x] 1.2 Add a 6-city far-closing-edge fixture where the closing-edge move is the only improvement. Assert the returned cost decreases, the last city changes, and the closing edge differs. Confirm it fails on the current code.
- [x] 1.3 Add a candidate-list fixture (for example n = 20, `n_nearest = 5`) whose improving closing-edge endpoint is absent from both candidate lists. Assert the fixture really excludes the endpoint, then confirm the solver misses the move today.
- [x] 1.4 Add a brute-force oracle for n = 5..9: run the full-scan path from a fixed tour on deterministic matrices, enumerate every pair `0 <= i < j < n`, and assert no move has a delta below the `-1e-6` acceptance tolerance, excluding `(0, n - 1)`. Confirm at least one case fails today.
- [x] 1.5 Add regression guards for n = 0..3, a valid permutation, finite cost, and determinism across two runs. Confirm these pass before and after the fix.
- [x] 1.6 Run `cargo test --test two_opt_closing_edge` and capture the failing run in the PR.
- [x] 1.7 Audit every 2-opt-like loop before changing production code: `tabu_search`, `memetic_eax`, `lin_kernighan`, `or_opt`, `simulated_annealing`, `stochastic_hill`, and the `particle_swarm` / `gravitational_search` / `flower_pollination` / `guided_local_search` polish calls. Record an audit table in the PR: each site includes `j = n - 1`, uses a cyclic link, or has a documented different move set.
- [x] 1.8 Add a regression test or an explicit test comment for any checked loop that had no coverage. If the audit finds a new defect, open a separate issue and link it; do not fix it in this change.
- [ ] 1.9 Record the pre-fix gate in the PR: failing tests captured and the audit table complete. Do not start production changes until both are done.

## 2. Fix the 2-opt move set

- [x] 2.1 Change `best_improvement_passes` in `src/tsp/two_opt.rs`: use `n = path.len()`, iterate `i` in `0..n - 2`, allow `j = n - 1`, add the closing-edge sweep for every `i`, and skip `(0, n - 1)`. Verify tasks 1.1, 1.2, and 1.3 now pass.
- [x] 2.2 Change `first_improvement_passes` to iterate `i` in `0..n - 2` and `j` in `(i + 2)..n`, skipping `(0, n - 1)`. Verify the brute-force oracle in task 1.4 passes.
- [x] 2.3 Rename or remove the misleading `n_indices` bound and comment that the closing edge is intentionally included. Verify the two-opt unit tests and `task test` pass.
- [x] 2.4 Reword the stale `guided_local_search` comment that says it cannot call `two_opt::solve` because of the closing edge. The penalized inner loop is still separate; verify the comment states the real reason.

## 3. Rebaseline the affected outputs

- [x] 3.1 Archive the pre-fix `bench/runs/tier-a.jsonl` as the baseline, then run `scripts/bench-matrix.sh bench/matrix/tier-a.toml --solver 2opt --runs 5 --out bench/runs/tier-a-2opt-postfix.jsonl`. The fresh log is required because the planner skips existing cells. Record the old and new medians for every Tier A instance.
- [x] 3.2 Run the direct `pipeline(nn,2opt)`, `fast`, and `classic` configurations on the Tier A instances. Record the old and new numbers; verify no Tier A instance regresses by more than 0.5% and every core instance improves.
- [x] 3.3 Run the affected polish solvers (`particle_swarm`, `gravitational_search`, `flower_pollination`, `guided_local_search`) or record which published rows are now stale. GLS is unchanged; the stochastic polish rebaseline is [#855](https://github.com/timgluz/teeline/issues/855).
- [x] 3.4 Update `bench/solvers.json` with the new 2opt notes and determinism evidence. Validate the fresh log with `scripts/publish-benchmarks.sh --runs bench/runs/tier-a-2opt-postfix.jsonl --solver 2opt --dry-run`; the real R2 upload runs in the release workflow because the bucket is not set in this environment.
- [x] 3.5 Update the current docs that quote old 2opt numbers. Leave `docs/benchmarks.md` as the dated v1.0.1 snapshot; the new numbers live in `bench/solvers.json` and the 2-opt page changelog.

## 4. Update the 2-opt page contract

- [x] 4.1 Bump `version` in `docs/algorithms/two-opt.md` and add a `## Changelog` row for the closing-edge fix and the new benchmark numbers. Verify the frontmatter parses and markdownlint passes.
- [x] 4.2 Clarify the candidate-list guarantee: the closing edge is always evaluated, while other non-candidate moves remain pruned; the full-scan path is a true 2-opt local optimum. Verify the text matches `specs/two-opt/spec.md`.
- [x] 4.3 Check the page's description, complexity, usage, and benchmark notes for stale claims. Verify the rendered page builds.

## 5. Final verification

- [x] 5.1 Run `task check` (fmt, clippy, tests, markdownlint) and `openspec validate fix-two-opt-closing-edge --strict`. Verify both pass.
- [ ] 5.2 Record the pre-fix failing run in the PR body. The candidate-list test and the fix share `src/tsp/two_opt.rs`, so they land in one commit; the failing run is the gate evidence.
- [ ] 5.3 Open the implementation PR with the audit table and the benchmark table, and ask `ocr` for a review.

## Workflow follow-up

- Archive the change after the implementation PR merges and the benchmark shards are published.
