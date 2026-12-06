# Proposal

## Why

`--seed` is already a global CLI flag, but only `vns`, `lk`, and `memetic_eax` read it. Every other solver that consumes randomness draws from system entropy, so two identical commands return different tours. That blocks deterministic solver tests, makes benchmark anomalies hard to reproduce, and forced the closed polish proposal to plan RNG injection just to test a gate.

A shared RNG seed option fixes the root cause once and benefits every stochastic solver.

## What Changes

- Add `seed: Option<u64>` to `HeuristicOptions` and `SOMOptions`, default `None`. `VnsOptions`, `LKOptions`, and `MemeticEaxOptions` keep their existing `seed` fields.
- For LK, resolve the solver-level `seed` first and fall back to the shared `heuristic.seed` where the interface exposes both; reject a configuration that sets both to different values. VNS keeps only its flat solver-level seed in the public surfaces.
- Seed a `StdRng` from the resolved RNG seed in PSO, GSA, FPA, SA, GA, CS, ACO, Tabu, SOM, stochastic hill, and random shuffle. An unset seed keeps drawing from system entropy, so default behaviour is unchanged.
- Thread the generator explicitly through helpers that currently create their own RNG: `Route::shuffle`, `Route::random_successor`, the `random_position_pair` sampling helper, the GA population, crossover, and mutation helpers, the SA acceptance test, and the CS and Tabu inner functions. Add `_with` variants for public helpers and keep the existing entropy wrappers for callers that do not need seeding.
- Honour the existing `--seed` flag in every stochastic solver. Add `seed` to the per-solver TOML tables and API configs, including a flat `RandomShuffleConfig` and the `LkConfig.seed` alias. The API always gives Tabu a positive deadline, so seeded API Tabu runs are not promised to match.
- Validate `--seed` once in the CLI's non-config path, before solver-specific parsing, so deterministic branches that bypass the heuristic parser, such as GLS, SFC, and insertion, also reject an invalid value. Valid seeds remain no-ops for deterministic solvers.
- Add same-seed reproducibility tests for every affected solver, parser tests for CLI, TOML, and API, and a pipeline test proving that the CLI's automatic `shuffle` prefix inherits the seed.
- **BREAKING** (library source): `HeuristicOptions` and `SOMOptions` gain a public `seed` field, so exhaustive struct literals must add it or use `..Default::default()`. The CLI now parses `--seed` for every solver, so an invalid value that deterministic solvers used to ignore now errors, and existing seeded commands pin the affected stages. The CLI, TOML, and JSON surfaces otherwise add fields only. Per project precedent, ship this as a minor release, not a major.
- No benchmark rebaseline: the default unseeded algorithm path is unchanged, so no published row needs a rebaseline.
- Keep Qt and WASM on system entropy for now; update their `HeuristicOptions` literals and document the gap.
- Document the shared option, the per-solver tables, the `--seed` versus `--no-seed` distinction, the `pipeline --config` rule, and the one exception: Tabu with a positive `max_seconds` stops on wall-clock time, so a seed fixes its random stream but not the stopping point. The CLI SHALL reject `pipeline --config` combined with a global `--seed` rather than silently ignoring it.

## Capabilities

### New Capabilities

- `rng-seeding`: the shared RNG seed option, its CLI, TOML, and API surfaces, the deterministic replay guarantee, the solver coverage list, LK seed precedence, and pipeline seed propagation.

### Modified Capabilities

- `tabu-search`: the current "Non-deterministic output" requirement becomes conditional on an unset RNG seed, and the options requirement gains `seed`. A seeded Tabu run is bit-identical only when no run reaches its deadline; `max_seconds = 0` guarantees that, while the API cap is always positive.

## Impact

- `src/tsp/mod.rs` (`HeuristicOptions`, `SOMOptions`, CLI and TOML parsers, LK precedence, validation).
- `src/tsp/rng.rs` (new shared seeded-generator helper).
- `src/tsp/route.rs`, `genetic_algorithm.rs`, `simulated_annealing.rs`, `cuckoo_search.rs`, `tabu_search.rs`, `ant_colony.rs`, `som.rs`, `particle_swarm.rs`, `gravitational_search.rs`, `flower_pollination.rs`, `stochastic_hill.rs`, `random_shuffle.rs`.
- `teeline-cli/src/main.rs` (help text; the flag itself already exists).
- `teeline-api/src/models/request.rs` and `teeline-api/src/services/tsp_service.rs` (config fields and mapping).
- `teeline-qt/src/solver_engine.rs` (two `HeuristicOptions` literals; Qt stays unseeded).
- `teeline-wasm` literals add `seed: None`; no WASM option in this change.
- `docs/algorithms/*.md`, `docs/patterns.md`, `docs/wasm.md`, `README.md`, and `docs/backlog.md` (Fourier's stochastic classification).
- No new dependency; `rand` is already in use.
