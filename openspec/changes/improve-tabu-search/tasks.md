# Tasks

## 0. Baseline and research prototype

- [x] 0.1 Capture the pre-change baseline before any benchmark run: copy the current `tabu` rows from `bench/runs/tier-a.jsonl` to `bench/baseline/tabu-pre-rewrite.jsonl`; verify it contains 60 `ok` rows and that its per-instance medians match the live shard. If the local log is missing, build a medians-only summary from the live shard with the median gap and median peak RSS per instance and commit that instead; the checker accepts either format, and the 60-row check applies only to the run-row form.
- [x] 0.2 Build a throwaway prototype of the core 2-opt edge-tabu loop under `/tmp/opencode/research/tabu/`, not in `src/`; run it on the Tier A instances and the paper's eil51, eil101, kroC100, kroA150, kroA200 and lin318, measure gaps, wall time, the delta rate on dsj1000 and a 2,000-city synthetic, and whether the 50k plateau, 280 s deadline and surface cache budget fit. Verify every tour is valid and the prototype beats `2opt` on the nine instances where the old solver loses.
- [x] 0.3 Write `docs/research-notes/tabu-search.md` with the diagnosis, the literature mapping, the prototype evidence and any adjusted constants; stop and return to planning if the prototype cannot meet the bar. Verify markdownlint passes.
- [x] 0.4 Update `design.md` with the measured prototype numbers; verify the constants in the design and tasks still agree.

## 1. Core 2-opt tabu loop

- [x] 1.1 Replace the random-swap selection with a full 2-opt scan over dense positions, precomputing the current edge lengths, computing the delta in `f64`, checking tabu status only when a candidate could win, and choosing the best move even when it worsens the current tour; verify a unit test where every improving move is tabu and the selected move is the best worsening one, a valid-permutation test, and an `n <= 3` short-circuit test.
- [x] 1.2 Add edge tabu memory keyed by the unordered pair of dense city indices, with `u64` expiry stamps and a tenure drawn from `[0.2n, 0.3n]`, clamped to at least 4, and redrawn every `2 * tenure_max` iterations; verify tests that re-adding a removed edge is tabu, an expired edge is admissible, and the sampled-path map is pruned to about `4 * tenure_max` live entries.
- [x] 1.3 Add aspiration on a new global best with the fixed relative tolerance and recompute the exact `f64` tour cost whenever a best tour is accepted; verify a test where a tabu move is accepted because it improves the global best, and a test where sub-tolerance noise does not reset the plateau.
- [x] 1.4 Track the best tour, send `PathUpdate` on improvements and a single `Done`, and return the best tour rather than the final current tour; verify the progress and best-tour tests.
- [x] 1.5 Preserve `init_tour` and the identity fallback, reuse `Budget`, and drop the legacy `epochs + 1` admission; verify the warm-start test, the exact epoch-cap test, and a unit test for the stagnation stop.
- [x] 1.6 Update `tests/plateau_stop_test.rs`, `tests/solvers_integration.rs`, and `tests/explicit_embedding_test.rs` for the `TabuOptions` signature and the 50k default; replace the vacuous `EpochUpdate` count for tabu with a direct plateau assertion, and add `tabu: Some(TabuOptions { epochs: 5, .. })` to the explicit-embedding fixture; verify those tests pass.

## 2. Budget, time limit, and mode selection

- [x] 2.1 Add `TabuOptions` with `heuristic: HeuristicOptions` and `max_seconds: f64`, defaulting to `epochs = 0`, `stagnation_epochs = 50_000`, and `max_seconds = 280.0`; verify default, TOML, and validation tests, including rejection of negative, NaN, and infinite `max_seconds` and the all-stops-disabled combination.
- [x] 2.2 Add the deadline check every iteration and the stagnation stop, keeping `epochs > 0` as an optional cap; verify a tiny-`max_seconds` test returns a valid tour quickly, a stagnation test stops early, and an epoch-cap test stops at exactly the cap.
- [x] 2.3 Add the memory-only mode selection: 256 MB for a long budget, 64 MB when `max_seconds <= 30`, and a 256-move sampled path with on-demand distances and pruned hash-based tabu expiry; verify a selector-function test above and below both thresholds, a synthetic 10,000-city count chooses the sampled path without building a problem matrix, and no input-rejection path remains.

## 3. Options plumbing

- [x] 3.1 Add `AppOptions::tabu`, update every `AppOptions` literal (including the API and Qt call sites), and add the `solve_with_context` arm that clones, validates, and passes `TabuOptions` to `tabu_search::solve`; verify the dispatch tests and a CLI solve use the tabu defaults.
- [x] 3.2 Add `TabuOptions::from_cli` in `src/tsp/mod.rs`, the `--max-seconds` CLI flag, and the `Solvers::TabuSearch` `CliArgsProvider` arm, building field by field from `TabuOptions::default()` rather than `HeuristicOptions::from_cli`; verify the default is `epochs=0`, `stagnation_epochs=50_000`, `max_seconds=280`, an explicit value is parsed, and an invalid value is rejected.
- [x] 3.3 Add `TabuOptions::from_toml` and the `[tabu]` table (`epochs`, `stagnation_epochs`, `plateau_epochs`, `max_seconds`), add `("tabu", …)` to the config sub-table guard and `TabuSearch` to the heuristic-exclusion list, and update the doc comments and error lists; verify a config round-trip, the wrong-solver guards, and the ignored `plateau_epochs`/`n_nearest` fields.
- [x] 3.4 Extend `TabuConfig` with `max_seconds`, map it in `make_app_options` from `TabuOptions::default()` with an API default of 10 seconds, reject 0 and values above 30 seconds, remove `"tabu"` from the top-level heuristic match, update the alias test and the `HeuristicConfig` doc comment, and add the OpenAPI field; verify the mapping, the rejection cases, a request with no `configs`, and a request whose `configs` has no `tabu` entry; both fallbacks must get the 10-second API default.
- [x] 3.5 Point the WASM `build_opts` tabu arm at `TabuOptions::default()`, override `max_seconds` to 5, map the existing `epochs` control to `heuristic.epochs`, give `params_for_solver` a tabu entry that exposes `epochs` and hides the ignored plateau/n-nearest, bump the WASM version, and verify the component test returns a valid tour within the 5-second budget.
- [x] 3.6 Add a `TabuSearch` arm in `teeline-qt/src/solver_engine.rs::build_app_options` that starts from `TabuOptions::default()` field by field rather than `build_heuristic`, add tabu defaults and a `max_seconds` field to `Main.qml` with `epochs` allowed to be 0, and verify the Qt build and that GUI `epochs` and `max_seconds` reach the solver.

## 4. Algorithm page and metadata

- [x] 4.1 Add `version: "2.0.0"` to `docs/algorithms/tabu-search.md`; the changelog row with the measured numbers is added in 6.5.
- [x] 4.2 Rewrite the description and options to match the 2-opt tabu behaviour, list `--epochs` (0), `--stagnation_epochs` (50,000), and `--max-seconds` (280), document `plateau_epochs` and `n_nearest` as ignored, state the `O(iterations * n^2)` full-scan complexity, the surface cache budget and the sampled fallback's near-NN quality, note that the interactive explainer uses tour-index memory while the solver uses edge memory, note the Qt and WASM budgets, note that the GUI cancel stops updates but the deadline bounds the solve, and update the usage example; verify the documented command runs.
- [x] 4.3 Update the `SolverInfo` entry for tabu (`has_options: true`, the 2-opt edge-tabu description, `O(iterations * n^2)`) and the stale deterministic labels in the CLI help, `docs/patterns.md` seeding table, `README.md`, and the `auto_expand_with_nn` doc comment; verify the solver list, the seeding table, and the docs tests.
- [x] 4.4 Add a `docs/adr/` entry for the first wall-clock budget in the solver library, covering the 280 s default, the 300 s harness limit, the plateau-primary policy, and the API/WASM caps; verify markdownlint and the ADR index.
- [x] 4.5 Update `SOLVER_META.tabu.complexity` in `teeline-web/src/nav-data.ts` from `O(epochs · n)` to `O(iterations * n^2)`; verify the web nav-data test passes.

## 5. Research cross-references

- [x] 5.1 Add a dated addendum to `docs/research-notes/guided-local-search.md` saying its tabu baseline was the old random-swap implementation and its comparative claim must be read against that; verify the original measured numbers stay unchanged.
- [x] 5.2 Add the cross-algorithm lesson "do not set an acceptance bar around an unverified sibling solver" to `docs/research-notes/lessons.md`; verify the numbering and the references to the tabu and GLS notes.

## 6. Benchmark, regression, and acceptance

- [x] 6.1 Add `scripts/check-benchmark-regression.py` with command-line thresholds for gap regression, the seven large instances, wall time, absolute RSS, RSS increase, `ok` status, and five rows per instance, plus committed synthetic fixtures; the checker accepts either run rows or a medians-only baseline summary. Verify it passes baseline-vs-baseline and fails on a 1-point gap regression, a 300-second run, a 513 MB run, a +257 MB run, a non-ok row, and a missing row.
- [x] 6.2 Use the `benchmark-solver` skill to run the Tier A `tabu` cells from a clean committed tree with `./scripts/bench-matrix.sh bench/matrix/tier-a.toml --solver tabu --force`; record the mixed-tree exception for the shared `src/tsp/mod.rs` change and the version mix in the PR, and verify 60 `ok` rows, five per instance, no timeouts, and every wall time inside 300 seconds.
- [x] 6.3 Run `scripts/check-benchmark-regression.py` against `bench/baseline/tabu-pre-rewrite.jsonl` and the fresh rows; record the per-instance gap, wall, and peak-RSS deltas in the PR, and fail the PR on any hard failure.
- [x] 6.4 Check the fresh rows against the acceptance bar: every tabu median gap is at or below the corresponding `2opt` median gap, the seven large instances are below 10%, every tour is valid, and no cost is NaN.
- [x] 6.5 Record whether the stagnation plateau or the 280-second deadline ended each run; if the deadline dominates on small or medium instances, lower the plateau so it fires first. If the plateau or deadline changes, update the spec defaults, task 2.1, and the page options, then re-run 6.2-6.4 before touching the docs.
- [x] 6.6 Finalize the `docs/algorithms/tabu-search.md` changelog row with the measured numbers and update the `bench/solvers.json` tabu notes; keep `deterministic: false`. Verify the JSON parses, the page contract is satisfied, and the solver index still classifies tabu as meta.
- [x] 6.7 Update `docs/research-notes/tabu-search.md` with the post-change Tier A evidence and the per-instance gap, wall, and peak-RSS deltas; note that the OpenSpec design is the implementation plan for this existing-solver rewrite, and record the Opus plan-review verdict and the findings it closed. Verify markdownlint passes.
- [x] 6.8 Dry-run and publish the `tabu` shard with `scripts/publish-benchmarks.sh --tier a --solver tabu --only r2` and `--only criteriondb`; verify the live algorithm page reads the new medians and still shows the non-deterministic spread. The R2 shard is published and verified; the CriterionDB mirror is intentionally skipped because the API/key is unavailable. Do not try to commit `bench/runs/tier-a.jsonl`; it is git-ignored.

## 7. Integration verification

- [x] 7.1 Run `cargo fmt --check`, `cargo clippy --workspace -- -D warnings`, `cargo test --workspace`, the `teeline-wasm` component tests, the Qt build check, and `openspec validate improve-tabu-search --strict`; verify all pass.
- [x] 7.2 Run the degenerate fixtures (n=3, n=4, duplicate points, collinear) and confirm valid tours and finite costs; verify the existing degenerate tests cover them.
- [x] 7.3 Run `graphify update .` and verify the graph update completes.

## Workflow follow-up

- The Opus plan review returned accept; record the verdict and the closed findings in the research note (task 6.7).
- Open the implementation PR from a `fix/tabu-search` branch and ask `ocr` for a review.
- Archive the change after the project's review requirements are satisfied.
- Verify the archived result.
