# Tasks

This change lands as one PR. The groups are implementation order, not separately releasable slices.

## 1. Shared option and surfaces

- [ ] 1.1 Add `seed: Option<u64>` to `HeuristicOptions` and `SOMOptions`, default `None`, and update every struct literal in the root crate, `teeline-cli`, `teeline-api`, `teeline-qt`, and `teeline-wasm` (`seed: None` where the client keeps entropy). Verify `cargo check --workspace`, `task qt:check`, and `task build:wasm` succeed.
- [ ] 1.2 Add the shared `seeded_rng(seed: Option<u64>) -> StdRng` helper that uses `seed_from_u64` for `Some` and one `rand::random::<u64>()` draw for `None`; unit-test that the same seed gives the same first draws and an unset seed still produces a usable generator. Verify `cargo test seeded_rng`.
- [ ] 1.3 Parse `seed` in `HeuristicOptions::from_toml` and in the flat `SAOptions`, `GAOptions`, `CSOptions`, `FPAOptions`, `AcoOptions`, `TabuOptions`, and `SOMOptions` parsers; add `seed` to every valid-key error string. Verify tests cover `0`, `i64::MAX`, a negative value, and a non-integer, with the invalid cases returning an error that names `seed`.
- [ ] 1.4 Read the existing `--seed` value in `HeuristicOptions::from_cli` and in the field-by-field `AcoOptions`, `TabuOptions`, and `SOMOptions` CLI parsers; add the LK precedence rule (`lk.seed` first, `heuristic.seed` fallback, reject a mismatch); validate `--seed` once in the non-config CLI path before solver-specific parsing so GLS, SFC, insertion, and every other deterministic branch also reject an invalid value; make `pipeline --config` with a global `--seed` fail with an error that names both flags; and update the flag help to say it applies to every stochastic solver, is ignored by deterministic ones, and is unrelated to `--no-seed`. Verify CLI parsing tests for PSO, ACO, Tabu, SOM, VNS, and LK, the LK conflict rejection test, the `pipeline --config --seed` rejection, a deterministic `nn`/`2opt`/`gls` valid-seed ignore test, invalid-seed tests for `gls`, `sfc`, and `insertion`, and the updated `teeline solve pso --help` text.
- [ ] 1.5 Add `seed` to `HeuristicConfig` and `SomConfig`, add the flat `seed` alias to `LkConfig`, add a flat `RandomShuffleConfig { seed }` and its `SolverConfigs` field, teach `make_app_options` about `shuffle` and `random_shuffle`, and copy the value through `map_heuristic_onto` and the manual VNS (flat seed only), SOM, LK, and shuffle mappings. Verify API tests for `configs.pso.heuristic.seed`, `configs.sa.heuristic.seed`, `configs.tabu.heuristic.seed`, `configs.som.seed`, `configs.lk.seed`, `configs.vns.seed`, `configs.random_shuffle.seed`, a negative or non-integer seed rejection, and the LK conflict.
- [ ] 1.6 Add a "Reproducible runs" section to `docs/patterns.md` covering the shared RNG option, per-stage seeds, the CLI auto-expansion rule, the `pipeline --config` rejection, the `--seed` versus `--no-seed` distinction, and the Tabu deadline exception. Update `README.md`, the CLI `solve` help text, and `docs/wasm.md`; add the Fourier classification note to `docs/backlog.md`. Verify markdown links and `task fmt:check` plus markdownlint from `task check`.

## 2. RNG plumbing

- [ ] 2.1 Add `Route::shuffle_with(&mut rng)`, `Route::random_successor_with(&mut rng)`, and a public `random_position_pair_with`; make the private `random_pair` take the generator directly. Keep the existing entropy wrappers for callers that do not need seeding, and unit-test that the seeded variants replay the same route for the same seed. Verify `cargo test route`.
- [ ] 2.2 Confirm the new helper is the only place that resolves an unset seed; add a review check that no affected solver still calls `rand::rng()` or the self-seeding `probability()` helper directly, and that no affected solver iterates a `HashMap` or `HashSet` in a way that feeds a decision. Verify `rg "rand::rng\\(\\)|probability\\(" src/tsp` leaves only the helper, the intended entropy wrappers, and tests.

## 3. Straightforward solvers

- [ ] 3.1 Seed PSO from `opts.seed`, add a same-seed route and cost test on a small fixture, and update `docs/algorithms/particle-swarm.md` with the option, a usage example, a version bump, and a changelog row. Verify the new test and `task check`.
- [ ] 3.2 Seed GSA from `opts.seed`, add the same-seed test, and update `docs/algorithms/gravitational-search.md` with the option, example, version bump, and changelog row. Verify the new test and `task check`.
- [ ] 3.3 Seed FPA from `opts.heuristic.seed`, add the same-seed test, and update `docs/algorithms/flower-pollination.md` with the option, example, version bump, and changelog row. Verify the new test and `task check`.
- [ ] 3.4 Seed random shuffle from `opts.seed`, add the same-seed test, and document the option in the shared `docs/patterns.md` section; there is no algorithm page for this utility. Verify the new test and `task check`.
- [ ] 3.5 Seed ACO from `opts.heuristic.seed`, add the same-seed test, and update `docs/algorithms/ant-colony.md` with the option, example, version bump, and changelog row. Verify the new test and `task check`.
- [ ] 3.6 Seed SOM from `opts.seed`, add the same-seed test, and update `docs/algorithms/som.md` with the option, example, version bump, and changelog row. Verify the new test and `task check`.
- [ ] 3.7 Seed stochastic hill from `opts.seed`, use the seeded `Route` helpers, add the same-seed test, and update `docs/algorithms/stochastic-hill.md` with the option, example, version bump, and changelog row. Verify the new test and `task check`.

## 4. CS, SA, and Tabu

- [ ] 4.1 Seed CS from `opts.heuristic.seed`, thread the generator through `apply_k_random_2opt`, `levy_step`, and the remaining inner helpers, add the same-seed test, and update `docs/algorithms/cuckoo-search.md` with the option, example, version bump, and changelog row. Verify the new test and `task check`.
- [ ] 4.2 Seed SA from `opts.heuristic.seed`, pass the generator into the private acceptance test and use the seeded route successor for neighbour selection, add the same-seed test, and update `docs/algorithms/simulated-annealing.md` with the option, example, version bump, and changelog row. Verify the new test and `task check`.
- [ ] 4.3 Seed Tabu from `opts.heuristic.seed`; only the two `rand::rng()` calls in the inner search functions need replacing, because `consider`, the sampled scan, and the full scan already take the generator. Add a same-seed test with `max_seconds = 0` and an iteration stop, add a test that a deadline run still returns a valid tour, and add an API test that seeded Tabu is valid but not expected to match. Update `docs/algorithms/tabu-search.md` with the option, the deadline and API caveats, a version bump, and a changelog row. Verify both tests and `task check`.

## 5. Genetic algorithm

- [ ] 5.1 Change the private `ordered_crossover` and `random_selection` signatures to take the generator directly; add `_with(&mut rng)` variants for the public `TspPopulation::from_cities`, `from_cities_seeded`, and `TspGenotype::mutate` (using the seeded `random_position_pair` variant), keep the existing entropy wrappers, and unit-test the seeded variants. Verify `cargo test genetic_algorithm`.
- [ ] 5.2 Seed GA from `opts.heuristic.seed`, replace the solve-loop `probability()` calls with the caller-supplied `bernoulli()` helper, add the same-seed test, and update `docs/algorithms/genetic-algorithm.md` with the option, example, version bump, and changelog row. Verify the new test and `task check`.

## 6. Pipeline, CLI, and API integration

- [ ] 6.1 Verify the CLI auto-expanded `pipeline(shuffle, pso)` applies `--seed` to both stages, and add a BATS e2e test that two `teeline solve pso --seed 7` runs return identical JSON. Add a test that `pipeline --config --seed` fails with an error naming both flags. Verify `task test:e2e`.
- [ ] 6.2 Add a TOML pipeline test with different `seed` values on two stages that repeats the run and asserts the same final tour. Verify `cargo test pipeline`.
- [ ] 6.3 Add an API pipeline test that sets per-stage seeds and asserts identical final tours across two requests, excluding Tabu from the bit-identical assertion because the API gives it a positive deadline. Verify `cargo test -p teeline-api pipeline`.
- [ ] 6.4 Update `docs/algorithms/lin-kernighan.md` with the shared-seed precedence rule, a version bump, and a changelog row; update the Tabu page with the API deadline caveat. Verify the pages render and `task check`.

## 7. Verification

- [ ] 7.1 Run `task check` and `task test:all`; verify every new and existing test passes.
- [ ] 7.2 Run `task build:wasm` and `task qt:check`; verify both out-of-workspace clients still build with `seed: None`.
- [ ] 7.3 Confirm the benchmark harness does not pass a seed except for the existing LK rebaseline. Run a five-run no-seed spot check for GA, SA, and CS on `berlin52` and `a280`, compare the medians with the published rows, and record the result in the PR. Verify no published row needs a rebaseline.
- [ ] 7.4 Run one seeded and one unseeded smoke solve per affected solver, verify the seeded pair matches and the unseeded run is valid, and record the result in the PR.

## Workflow follow-up

- Open the implementation PR with the same-seed evidence, the parser and API coverage, the page changelogs, and the no-regression spot check; ask `ocr` for a review.
- Archive the change after the implementation PR merges.
