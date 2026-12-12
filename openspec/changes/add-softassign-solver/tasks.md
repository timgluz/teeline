# Tasks

## 1. Decision and solver core

- [x] 1.1 Write `docs/adr/015-relaxation-family.md` with the relaxation family, its 300 s benchmark budget, and the acceptance bar from the research note; add it to the ADR index as Accepted; verify the page renders and `markdownlint` passes.
- [x] 1.2 Add `src/tsp/assignment.rs` with `pub(crate)` shortest-augmenting-path Hungarian, wire `pub mod assignment;`, and verify the unit test matches brute-force enumeration on 32 deterministic random matrices up to `n = 7` (splitmix64 of the index), including a matrix with ties.
- [x] 1.3 Add `src/tsp/softassign.rs` with the dense `f32` cost matrix from `DistanceSource`, self-loop exclusion from the Sinkhorn normalization, and the log-space Sinkhorn updates on the geometric cooling schedule; verify a small non-degenerate matrix has every row and column summing to 1 within `1e-9`, and a matrix that allows self-loops returns the identity cover.
- [x] 1.4 Round the relaxed matrix by solving the assignment problem with the shared Hungarian and break ties by column position; verify rounding returns a permutation when the matrix has an all-zero row and chooses the minimum-cost assignment on a known small matrix.
- [x] 1.5 Patch the rounded cycle cover with the cheapest successor-swap merge, repeated until one cycle remains, using the fixed cycle-and-city scan order that starts from the lowest city id; verify the result is one cycle and a permutation of `0..n-1`, that an already single cycle is unchanged, and that tied merges choose the same reconnection on every run.
- [x] 1.6 Handle degenerate input: `n <= 3` returns the input order, duplicate or isolated points keep the cost finite, and an `EXPLICIT` matrix is read only through `DistanceSource`; verify the `n <= 3`, duplicate-point, and `ring6_explicit.tsp` tests pass.
- [x] 1.7 Keep the solver free of randomness: no RNG call, no seed field, and `HeuristicOptions::seed` is ignored; verify two runs return identical routes and five runs on `tests/fixtures/a280.tsp` are bit-identical on one platform.
- [x] 1.8 Send an immediate `PathUpdate` for the input tour, send the rounded cover, batch merge updates so at most one is sent per ten merges, send the final tour, and send one `Done`; verify a mock receiver sees the input, at most 46 merge updates, the final tour, and `Done` on a merge-heavy run, and exactly two messages for `n <= 3`.
- [x] 1.9 Add `SOFTASSIGN_MAX_CITIES = 4096` to the preflight size check with a message naming the 64 MiB matrix and 128 MiB rounding buffer; verify a 4097-city problem is rejected before allocation and a 4096-city problem passes the check.

## 2. Options, registration, and CLI

- [x] 2.1 Add `SoftassignOptions { tau_steps = 20, sinkhorn_sweeps = 16 }` (the research note's `(sweeps, tau_steps) = (16, 20)`) with `Default`, `validate` (reject zero for either field), `from_toml`, and a field-by-field `from_cli` built from `SoftassignOptions::default()`, and add `softassign: Option<SoftassignOptions>` to `AppOptions`; verify the defaults test, both zero-value rejection tests, and an omitted CLI flag test yielding 20 and 16.
- [x] 2.2 Register `Solvers::Softassign`: the variant, `pub mod softassign;`, `FromStr` arms for `softassign`, `sinkhorn`, and `soft-assign`, `variants()`, `all_meta()` with `SolverKind::Heuristic` and alias `softassign`, the `SOLVER_LIST` entry with the array size bumped from 28 to 29 and category `Relaxation`, and the `solve_with_context` arm (validate then `softassign::solve`); verify the `FromStr`/`SOLVER_LIST` round-trip tests and a catalogue test pass.
- [x] 2.3 Wire `[softassign]` in `src/config.rs`: the `TomlTableProvider` arm, the top-level and stage valid-key strings, the stage-ownership guard, and the `heuristic` exclusion; add `tests/fixtures/pipeline_softassign.toml`; verify the table parses, `[stage.softassign]` on an `nn` stage errors, and `tau_steps = 0` in the table fails validation.
- [x] 2.4 Add the CLI `CliArgsProvider` arm with `--tau_steps` and `--sinkhorn_sweeps` help text; verify BATS cases in `tests/e2e/solve.bats`: `solve softassign` exits 0 on `berlin52`, `--no-seed` exits 0, `--tau_steps 0` fails validation, `--sinkhorn_sweeps 0` fails validation, and the pipeline fixture runs the solver as a stage.

## 3. API, WASM, web, and docs

- [x] 3.1 Add `SoftassignConfig` with optional `tau_steps` and `sinkhorn_sweeps`, `SolverConfigs.softassign`, the `make_app_options` mapping that keeps `SoftassignOptions::default()` for omitted fields, and the OpenAPI schema; verify an API request selecting `softassign` returns a valid tour, omitted fields keep 20 and 16, and the schema lists the config.
- [x] 3.2 Add the WASM `build_opts` arm using `SoftassignOptions::default()`, a `params_for_solver` entry with no parameters, a `recommendation_for` hint, the algorithm count from 28 to 29, a `run_solver("softassign")` component test, and a `teeline-wasm/Cargo.toml` patch version bump; verify the algorithm list includes `softassign` with category `Relaxation` and the component solve test passes.
- [x] 3.3 Add `SOLVER_META.softassign`, the `Relaxation` entry in `SOLVER_GROUPS`, the `Relaxation` description in `pages/algorithms/index.astro`, and `relaxation` to the `SolverFamily` union and the solver-index test mapping; add the `bench/solvers.json` entry (`id: "softassign"`, `cli: "softassign"`, `family: "relaxation"`, `doc: "softassign"`, `deterministic: true`, `default_configs: ["default"]`, education disclaimer in `notes`); verify `nav-data.test.ts` and `solver-index.test.ts` pass and the algorithm index lists the solver under `Relaxation`.
- [x] 3.4 Create `docs/algorithms/softassign.md` with frontmatter `id: "softassign"`, version `1.0.0`, the aliases, type, complexity, the no-warm-start row, the description, pseudocode, options table, usage, the education disclaimer, the weakest-non-`nn` claim, the absent 2-opt polish, the patcher limitation, and a changelog row; verify `markdownlint` passes and every documented command runs as written.
- [x] 3.5 Add the solver row to `README.md`, the `docs/wasm.md` solver table, and the `docs/patterns.md` seeding table (constructive, no auto-expand); update the `docs/algorithm-candidates.md` note that calls `relaxation` a candidate family; verify the tables render and `markdownlint` passes.

## 4. Benchmark, evidence, and publication

- [x] 4.1 Add the `relaxation` family to `bench/budgets.json` (`seconds: 300`, `agreed: true`) and to `bench/matrix/tier-a.toml` under `[budgets]` and `[coverage]` (`relaxation = ["upto24", "all"]`); verify `tests/e2e/bench-matrix.bats` reports the budgets agree and the tier validates.
- [x] 4.2 Use the `benchmark-solver` skill to run the Tier A `relaxation` cells from a clean committed tree; verify 60/60 runs complete with no timeouts, `dsj1000` finishes below 60 s, the four core costs are within 1% of 8,775 / 23,953 / 3,080 / 21,737,516, the solver beats `nn` on at least three of four, and every gap is inside 5%-35%.
- [x] 4.3 Run five default runs on `a280` and record `deterministic_method`, `determinism_evidence` (instance `a280`, runs 5, outcome identical), and the education disclaimer in the `bench/solvers.json` notes; verify the solver-index determinism test accepts the evidence.
- [x] 4.4 Fill the benchmark notes and changelog row in `docs/algorithms/softassign.md` with the measured Tier A numbers and the `dsj1000` wall time, replacing any placeholder; verify the quoted numbers match the published shard.
- [x] 4.5 Publish the `softassign` shard with `scripts/publish-benchmarks.sh --tier a --solver softassign`; verify the live algorithm page reads the published shard without re-running the measurement.

## 5. Integration verification

- [x] 5.1 Run `cargo fmt --check`, `cargo clippy --workspace -- -D warnings`, `cargo test`, `task test:e2e`, `task web:test`, the WASM component tests, and `openspec validate add-softassign-solver --strict`; verify all pass.
- [x] 5.2 Verify `tests/fixtures/pipeline_softassign.toml` runs end to end through the CLI, a pipeline API request can select `softassign` as a stage, and the new solver does not change the result of any existing solver test.
- [x] 5.3 Run `graphify update .` and verify the graph update completes without error.

## Workflow follow-up

- Open the implementation PR from a `feat/softassign-solver` branch and ask `ocr` for a review.
- After the solver ships, move the `softassign-sinkhorn` row in `docs/algorithm-candidates.md` from `accepted` to `implemented` with the merged PR and the docs page.
- Archive the change after the project's review requirements are satisfied.
- Verify the archived result.
