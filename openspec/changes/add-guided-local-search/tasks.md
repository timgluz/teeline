# Tasks

## 1. Solver core

- [x] 1.1 Create `src/tsp/guided_local_search.rs` with the dense symmetric penalty array, the augmented delta, and the best-improvement penalized 2-opt inner loop; verify a unit test shows a penalized edge can force a move that worsens the true cost.
- [x] 1.2 Add the outer loop: utility `c/(1+p)`, tie-all maximum-utility penalization, `lambda = alpha * g(s) / n`, best true-cost tracking, and the epoch and stagnation stops; verify tests for the tie-all rule, lambda normalization, stagnation 0, a zero-epochs run (`epochs = 0`, `stagnation_epochs > 0`) that stops on stagnation, the epoch cap, and the `PathUpdate`, `EpochUpdate`, and single `Done` progress messages.
- [x] 1.3 Add seeding (`init_tour` or `nearest_neighbor::solve`), the initial `lambda = 0` full-scan local search including the wrap move, the final unpenalized `two_opt::solve` polish, and degenerate handling; verify n=3, `tests/fixtures/gr17.tsp` (EXPLICIT), duplicate points, and that the polished cost is no greater than the best tour's cost.
- [x] 1.4 Add the penalty-follows-edge test inline in the module (the penalty array is private) and the determinism, valid-permutation, and pipeline tests in `tests/guided_local_search_test.rs`; verify two runs on `tests/fixtures/berlin52.tsp` are identical and `pipeline(nn, gls)` is no worse than the NN seed.
- [x] 1.5 Add the default `max_cities` guard (`GLS_DEFAULT_MAX_CITIES = 2_000`) in `solve_with_context` before the penalty array is allocated; verify a problem above the default returns an error naming the limit, using `DistanceBackend::OnTheFly` so the test does not build a 400 MB matrix.

## 2. Registration and options

- [x] 2.1 Add `GlsOptions` with `alpha` (default 0.3, range `(0, 1]`), `epochs = 1000`, and `stagnation_epochs = 200`, plus `from_toml`, `from_cli`, and `validate`; verify tests reject NaN, zero, negative, and greater-than-one alpha, reject `epochs = 0` with `stagnation_epochs = 0`, accept the defaults, and confirm an omitted `--epochs` still yields 1000 (not the generic 10,000).
- [x] 2.2 Register `Solvers::GuidedLocalSearch` in the variant, `FromStr`, `variants()`, `all_meta()`, `SOLVER_LIST` with the array size bumped from 26 to 27, `solve_with_context`, `auto_expand_with_nn`, and `pub mod`; verify the existing round-trip and auto-expand tests pass.
- [x] 2.3 Wire `[gls]` in `src/config.rs` (the `TomlTableProvider` arm, the valid-keys error string, the stage-ownership guard, and the `heuristic` exclusion), the CLI `CliArgsProvider` arm, the `--alpha` help text, and the solve about-string; verify the unknown-field hint test and the stage-guard test pass.
- [x] 2.4 Make the size guard configurable for local runs: `GlsOptions.max_cities` (default 2,000, no upper bound), `--gls_max_cities`, and `[gls] max_cities`; the API and WASM use the default. Verify the default rejection, an accepted CLI override, rejection of 0, and the API default.

## 3. CLI and API

- [x] 3.1 Add BATS cases for `gls` and `--no-seed` in `tests/e2e/solve.bats`; verify `teeline solve gls -i tests/fixtures/berlin52.tsp` returns a valid tour.
- [x] 3.2 Add `GlsConfig` to `teeline-api/src/models/request.rs`, `SolverConfigs.gls`, the `make_app_options` mapping, the `AppOptions` literal in `tsp_service.rs`, and the OpenAPI schema; verify a request selecting `gls` returns a valid tour and an omitted `epochs` maps to 1000.

## 4. WASM and web

- [x] 4.1 Add the GLS arm to `build_opts` using `GlsOptions::default()`, a `params_for_solver` entry with no solver-specific parameters, a `recommendation_for` hint, the algorithm count from 26 to 27, and the `teeline-wasm/Cargo.toml` version bump; verify the WASM algorithm list includes `gls` and a solve returns a valid tour.
- [x] 4.2 Add `SOLVER_META.gls` and the `SOLVER_GROUPS` entry in `teeline-web/src/nav-data.ts`, create `docs/algorithms/guided-local-search.md` with frontmatter `id: "gls"` and the Complexity row so `nav-data.test.ts` can match it, and add the `bench/solvers.json` entry with `id: "gls"`, `cli: "guided_local_search"`, `doc: "guided-local-search"`, and `deterministic: false`; verify `solver-index.test.ts` and `nav-data.test.ts` pass and the algorithm index lists it under the metaheuristic group.

## 5. Benchmark and documentation

- [x] 5.1 Use the `benchmark-solver` skill to run the Tier A `gls` cells from a clean committed tree, recording the new-solver mixed-tree exception in the PR; verify berlin52 at most +1.00%, kroA100 at most +1.18%, a280 at most +2.86%, dsj1000 at most +5.95%, every other Tier A gap at most 10%, and no timeouts.
- [x] 5.2 Complete `docs/algorithms/guided-local-search.md` with version 1.0.0, options, usage, ignored fields (`plateau_epochs`, and `n_nearest` only for the final polish), the Qt GUI default-options note, benchmark notes, and a changelog row; add the README, `docs/patterns.md` seeding table, and `docs/wasm.md` rows; verify markdownlint passes and the documented commands run.
- [x] 5.3 Measure five runs on `berlin52`, `kroA100`, and `a280`, then flip `bench/solvers.json` to `deterministic: true` with `deterministic_method: "measured"` and `determinism_evidence` for `berlin52/kroA100/a280`; verify the five tours are identical.
- [x] 5.4 Publish the `gls` shard with `scripts/publish-benchmarks.sh --tier a --solver gls --only r2` and `--only criteriondb`; verify the live algorithm page reads the published shard and the deterministic flag is final.

## 6. Integration verification

- [x] 6.1 Run `cargo fmt --check`, `cargo clippy --workspace -- -D warnings`, `cargo test`, the CLI BATS tests, the web tests, the WASM component tests, and `openspec validate add-guided-local-search --strict`; verify all pass.
- [x] 6.2 Verify the published `gls` shard and algorithm page on `static.tspsolver.com`; do not re-run the Tier A measurement.
- [x] 6.3 Run `graphify update .` and verify the graph update completes without error.

## Workflow follow-up

- Open the implementation PR from a `feat/guided-local-search` branch and ask `ocr` for a review.
- After the solver ships, move the `guided-local-search` row in `docs/algorithm-candidates.md` from `accepted` to `implemented` with the merged PRs and the docs page.
- Archive the change after the project's review requirements are satisfied.
- Verify the archived result.
