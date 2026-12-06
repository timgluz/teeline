# Tasks

## 1. Solver core

- [ ] 1.1 Create `src/tsp/vns.rs` with the dense-position conversion (`city_id2pos`/`pos2city_id`), the inverse `pos` array kept consistent through `two_opt_move::reverse_segment_with_pos`, and an in-place 2-opt kernel whose move set includes the closing edge `(tour[n-1], tour[0])`; verify `two_opt_kernel_cuts_the_closing_edge` and `pos_array_stays_consistent` pass.
- [ ] 1.2 Add the in-place or-opt kernel for segments of 1, 2, and 3 cities, forward and reversed, indexed modulo `n`, scored in f64; verify `or_opt_kernel_moves_a_wrapping_segment` for segment lengths 2 and 3, `or_opt_delta_matches_recomputed_cost`, and `two_opt_delta_matches_recomputed_cost` pass.
- [ ] 1.3 Add the VND: candidate-list 2-opt to convergence, then or-opt to convergence, repeated until neither improves, first-improvement, on candidates built once per solve with a reused position scratch buffer; verify `vnd_reaches_a_two_opt_and_or_opt_local_optimum` passes with `k >= n - 1` against a brute-force move scan.
- [ ] 1.4 Add the shakes (k = 1..3 pairwise disjoint reversals with a bounded rejection attempt count, k = 4 `lin_kernighan::double_bridge`), strict acceptance against `EPS = 1e-9`, the k reset on improvement, and saturation at `K_MAX`; verify `reversal_shake_segments_are_disjoint`, `reversal_shake_returns_a_permutation`, `double_bridge_shake_is_noop_below_eight`, and `k_resets_on_improvement_and_saturates_at_k_max` pass.
- [ ] 1.5 Add the outer loop stops (`epochs`, `stagnation_epochs`, and the n = 4..7 early stop once the saturating shake is a no-op), `PathUpdate` on every new best plus a single `Done`, and an iteration-only stop with no wall-clock `break`; verify the epoch cap, plateau stop, and `small_n_terminates` tests pass.
- [ ] 1.6 Add seeding (`init_tour`, otherwise a `nearest_neighbor::solve` tour converted to dense positions, matching the `lk` pattern), the invalid-warm-start passthrough, and degenerate handling (n = 2 and 3, duplicate points, collinear points, all-zero EXPLICIT, candidate-list build failure); verify `respects_init_tour`, `tiny_n_returns_seed`, `duplicate_points_no_nan`, `collinear_points_valid`, `all_zero_explicit_returns_seed`, and `optimal_input_keeps_its_cost` pass.
- [ ] 1.7 Seed one `StdRng` from `VnsOptions.seed` or system entropy and consume it only in the shakes; verify `same_seed_same_tour` and `different_seeds_can_differ` pass and that two seeded runs on `tests/fixtures/kroA100.tsp` return identical tours.

## 2. Options, registration, and CLI

- [ ] 2.1 Add `VnsOptions { heuristic: HeuristicOptions, seed: Option<u64> }` with `Default` (`epochs = 2000`, `stagnation_epochs = 0`, `n_nearest = MIN_CANDIDATE_K`, `seed = None`), `validate` (reject `n_nearest = 0` and both stops zero), `from_toml`, and a field-by-field `from_cli`; verify `validate_rejects_zero_n_nearest`, `validate_rejects_both_stops_zero`, and a CLI parse test showing an omitted `--n_nearest` yields 16.
- [ ] 2.2 Register `Solvers::VariableNeighborhoodSearch`: the variant, `pub mod vns`, `FromStr` arms for all three names, `variants()`, `all_meta()` with `SolverKind::Heuristic` and `alias: Some("vns")`, the `SOLVER_LIST` entry with the array size bumped from 27 to 28, `solve_with_context` (validate then `vns::solve`), `auto_expand_with_nn` true, and `auto_expand_with_shuffle` false; verify the existing `FromStr`/`SOLVER_LIST` round-trip tests and `vns_catalogue_entry` pass.
- [ ] 2.3 Wire `[vns]` in `src/config.rs` (the `TomlTableProvider` arm, the valid-keys error strings at top level and stage, the stage-ownership guard, and the `heuristic` exclusion so `[stage.heuristic]` on a `vns` stage errors); verify `[vns]` parses, `[stage.vns]` on an `nn` stage errors, and `plateau_epochs` in `[vns]` errors.
- [ ] 2.4 Add the `CliArgsProvider` arm and add `vns` to the solve about-string list of warm-started solvers; verify BATS cases in `tests/e2e/solve.bats`: `solve vns` exits 0, `--no-seed` exits 0, `--seed 7` twice gives identical output on `tests/fixtures/berlin52.tsp`, and `--n_nearest 0` fails validation.

## 3. API, WASM, and web surfaces

- [ ] 3.1 Add `VnsConfig` (`epochs`, `stagnation_epochs`, `n_nearest`, `seed`) to `teeline-api/src/models/request.rs`, `SolverConfigs.vns`, the `make_app_options` mapping that keeps `VnsOptions::default()` for omitted fields, the `AppOptions` literal in `tsp_service.rs`, and the OpenAPI schema; verify `make_app_options("vns", ...)` keeps `epochs = 2000` and `n_nearest = 16`, and an API request selecting `vns` returns a valid tour.
- [ ] 3.2 Add the `build_opts` arm using `VnsOptions::default()`, a `params_for_solver` entry with no parameters, a `recommendation_for` hint, the algorithm count from 27 to 28 in `tests/wasm_component.rs`, a `run_solver("vns")` component test, and the `teeline-wasm/Cargo.toml` version bump; verify the WASM algorithm list includes `vns` and the component solve test passes.
- [ ] 3.3 Add `SOLVER_META.vns` and the `SOLVER_GROUPS` entry under the metaheuristics in `teeline-web/src/nav-data.ts`, create `docs/algorithms/variable-neighborhood-search.md` with frontmatter `id: "vns"`, version `1.0.0`, and the Complexity row, and add the `bench/solvers.json` entry (`id: "vns"`, `cli: "variable_neighborhood_search"`, `family: "meta"`, `doc: "variable-neighborhood-search"`, `deterministic: false`, `default_configs: ["default"]`); verify `nav-data.test.ts` and `solver-index.test.ts` pass and the algorithm index lists the solver under the metaheuristic group.

## 4. Benchmark and evidence

- [ ] 4.1 Run the `n_nearest` sweep (10, 16, 20) with seeds 1 to 5 on kroA100, a280, and dsj1000 at the default budget; verify the table is recorded and the default is 16 unless 10 is no worse in median quality and faster, in which case change it and re-run affected cells.
- [ ] 4.2 Use the `benchmark-solver` skill to run the Tier A `meta` cells from a clean committed tree, recording the new-solver mixed-tree exception in the PR; verify berlin52 at most +1.00%, kroA100 at most +1.11%, a280 at most +1.19%, dsj1000 below 18,967,292, every instance no worse than `2opt`, and no timeouts.
- [ ] 4.3 Rerun `lk --n_nearest 10` and `gls` on kroA100, a280, and dsj1000 (5 runs each) in the same session; verify the published "tie up to n = 280, win on dsj1000" claim rests on same-machine numbers and that the dsj1000 wall time is reported.
- [ ] 4.4 Run `vns`, `gls`, `lk --n_nearest 10`, and `2opt` on `tests/fixtures/att532.tsp` (5 runs, default options, 300 s budget) and the pipeline controls `pipeline(nn, vns)`, `pipeline(sfc, vns)`, and `pipeline(insertion, vns)` on a280 and dsj1000; verify medians, spread, and wall time are recorded in the PR and appended to `docs/research-notes/vns.md`, without adding att532 to `bench/matrix/tier-a.toml`.
- [ ] 4.5 Run five `--seed 7` runs on berlin52, a280, and dsj1000; verify the tours are bit-identical and record `determinism_evidence` in the `bench/solvers.json` `notes` with the instances and run count.
- [ ] 4.6 Publish the `vns` shard with `scripts/publish-benchmarks.sh --tier a --solver vns`; verify the live algorithm page reads the published shard.

## 5. Documentation

- [ ] 5.1 Complete `docs/algorithms/variable-neighborhood-search.md` with the honest claim from the plan (tie up to n = 280, quality win on dsj1000, no fixed percentage over the `lk` default), the options table, `--plateau_epochs` documented as ignored, usage, the C1 result as the "why escalate" explanation, benchmark notes with the dsj1000 spread, and a changelog row; verify markdownlint passes and every documented command runs as written.
- [ ] 5.2 Add the solver row to the `README.md` algorithms table, the `docs/wasm.md` solver table, and the `docs/patterns.md` pipeline-seeding warm-started row; verify the tables render and markdownlint passes.

## 6. Integration verification

- [ ] 6.1 Run `cargo fmt --check`, `cargo clippy --workspace -- -D warnings`, `cargo test`, the CLI BATS tests, the web tests, the WASM component tests, and `openspec validate add-vns-solver --strict`; verify all pass.
- [ ] 6.2 Verify the published `vns` shard and algorithm page on `static.tspsolver.com` without re-running the Tier A measurement.
- [ ] 6.3 Run `graphify update .` and verify the graph update completes without error.

## Workflow follow-up

- Open the implementation PR from a `feat/variable-neighborhood-search` branch and ask `ocr` for a review.
- After the solver ships, move the `vns` row in `docs/algorithm-candidates.md` from `accepted` to `implemented` with the merged PR and the docs page.
- Archive the change after the project's review requirements are satisfied.
- Verify the archived result.
