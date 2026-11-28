# Tasks

## 1. Solver core

- [ ] 1.1 Create `src/tsp/guided_local_search.rs` with the dense symmetric penalty array, the augmented delta, and the best-improvement penalized 2-opt inner loop; verify a unit test shows a penalized edge can force a move that worsens the true cost.
- [ ] 1.2 Add the outer loop: utility `c/(1+p)`, tie-all maximum-utility penalization, `lambda = alpha * g(s) / n`, best true-cost tracking, and the epoch and stagnation stops; verify tests for the tie-all rule, lambda normalization, stagnation 0, the epoch cap, and the `PathUpdate`, `EpochUpdate`, and single `Done` progress messages.
- [ ] 1.3 Add seeding (`init_tour` or `nearest_neighbor::solve`), the initial `lambda = 0` full-scan local search including the wrap move, the final unpenalized `two_opt::solve` polish, and degenerate handling; verify n=3, `tests/fixtures/gr17.tsp` (EXPLICIT), duplicate points, and that the polished cost is no greater than the best tour's cost.
- [ ] 1.4 Add the determinism, valid-permutation, penalty-follows-edge, and pipeline tests in `tests/guided_local_search_test.rs`; verify two runs on `tests/fixtures/berlin52.tsp` are identical and `pipeline(nn, gls)` is no worse than the NN seed.
- [ ] 1.5 Add the `GLS_MAX_CITIES` guard in `solve_with_context` before the penalty array is allocated; verify a problem above the cap returns an error naming the limit.

## 2. Registration and options

- [ ] 2.1 Add `GlsOptions` with `alpha` (default 0.3, range `(0, 1]`), `epochs = 1000`, and `stagnation_epochs = 200`, plus `from_toml`, `from_cli`, and `validate`; verify tests reject NaN, zero, negative, and greater-than-one alpha, reject `epochs = 0` with `stagnation_epochs = 0`, and accept the defaults.
- [ ] 2.2 Register `Solvers::GuidedLocalSearch` in the variant, `FromStr`, `variants()`, `all_meta()`, `SOLVER_LIST` with the array size bumped from 26 to 27, `solve_with_context`, `auto_expand_with_nn`, and `pub mod`; verify the existing round-trip and auto-expand tests pass.
- [ ] 2.3 Wire `[gls]` in `src/config.rs` (the `TomlTableProvider` arm, the valid-keys error string, the stage-ownership guard, and the `heuristic` exclusion), the CLI `CliArgsProvider` arm, the `--alpha` help text, and the solve about-string; verify the unknown-field hint test and the stage-guard test pass.

## 3. CLI and API

- [ ] 3.1 Add BATS cases for `gls` and `--no-seed` in `tests/e2e/solve.bats`; verify `teeline solve gls -i tests/fixtures/berlin52.tsp` returns a valid tour.
- [ ] 3.2 Add `GlsConfig` to `teeline-api/src/models/request.rs`, `SolverConfigs.gls`, the `make_app_options` mapping, the `AppOptions` literal in `tsp_service.rs`, and the OpenAPI schema; verify a request selecting `gls` returns a valid tour and an omitted `epochs` maps to 1000.

## 4. WASM and web

- [ ] 4.1 Add the GLS arm to `build_opts` using `GlsOptions::default()`, a `params_for_solver` entry with no solver-specific parameters, a `recommendation_for` hint, the algorithm count from 26 to 27, and the `teeline-wasm/Cargo.toml` version bump; verify the WASM algorithm list includes `gls` and a solve returns a valid tour.
- [ ] 4.2 Add `SOLVER_META.gls` and the `SOLVER_GROUPS` entry in `teeline-web/src/nav-data.ts`, and add the `bench/solvers.json` entry with `id: "gls"`, `cli: "guided_local_search"`, `doc: "guided-local-search"`, and `deterministic: false`; verify `solver-index.test.ts` passes and the algorithm index lists it under the metaheuristic group.

## 5. Benchmark and documentation

- [ ] 5.1 Use the `benchmark-solver` skill to run the Tier A `gls` cells from a clean committed tree, recording the new-solver mixed-tree exception in the PR; verify berlin52 exactly 7542, kroA100 at most +1.18%, a280 at most +2.86%, dsj1000 at most +5.95%, every other Tier A gap at most 10%, and no timeouts.
- [ ] 5.2 Write `docs/algorithms/guided-local-search.md` with frontmatter `id: "gls"`, version 1.0.0, options, usage, ignored fields (`plateau_epochs`, and `n_nearest` only for the final polish), benchmark notes, and a changelog row; add the README, `docs/patterns.md` seeding table, and `docs/wasm.md` rows; verify markdownlint passes and the documented commands run.
- [ ] 5.3 Measure five runs on `berlin52`, `kroA100`, and `a280`, then flip `bench/solvers.json` to `deterministic: true` with `deterministic_method: "measured"` and `determinism_evidence` for `berlin52/kroA100/a280`; verify the five tours are identical.

## 6. Integration verification

- [ ] 6.1 Run `cargo fmt --check`, `cargo clippy --workspace -- -D warnings`, `cargo test`, the CLI BATS tests, the web tests, the WASM component tests, and `openspec validate add-guided-local-search --strict`; verify all pass.
- [ ] 6.2 Run the benchmark publish dry-run and verify the algorithm page renders the measured gaps; do not re-run the Tier A measurement.
- [ ] 6.3 Run `graphify update .` and verify the graph update completes without error.

## Workflow follow-up

- Open the implementation PR from a `feat/guided-local-search` branch and ask `ocr` for a review.
- Archive the change after the project's review requirements are satisfied.
- Verify the archived result.
