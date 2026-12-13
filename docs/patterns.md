# Implementation Patterns

Conventions that keep new code consistent with the existing codebase. For the
non-negotiable rules behind them, see [`constitution.md`](constitution.md).

## Adding a solver

Every algorithm is a variant of the `Solvers` enum in `src/tsp/mod.rs`. Register it in
four coordinated places:

1. the `Solvers` variant,
2. the `FromStr` impl (canonical name and aliases),
3. the `solve_with_context` match arm,
4. `Solvers::all_meta()` (the CLI/UI catalogue).

Then add `src/tsp/<solver>.rs` with a `solve(...)` function, expose it as
`pub mod <solver>;` in `src/tsp/mod.rs`, and add documentation plus tests. A solver that
is added without all four registration points will be unreachable or invisible.

## Data flow

```text
stdin / file → tsplib parser → Vec<KDPoint> → TspProblem → solver → Solution → stdout
                                                          ↓
                                            ProgressMessage channel → consumer
```

City IDs are 1-based (TSPLIB convention) and coordinates are `f32`.

## Spatial queries

All nearest-neighbour lookups go through `KDTree` (preferred) or `DistanceMatrix`
(brute-force fallback). Both expose `nearest(&pt, n)` returning `NearestResult`.
Solvers that need candidate edge lists should use `KDTree`, not a hand-rolled scan.

## Solution contract

`Solution` is constructed from a route and a `TspProblem` (or from parts inside the
crate). It computes `total` from the distance matrix at construction. Do not mutate a
tour in place and expect the cost to follow: build a new `Solution` when the route
changes.

`validate_tour(tour, cities)` is the shared check that a tour is a permutation of the
instance's city IDs. The pipeline validates once at entry rather than in every solver.

## Pipeline seeding

Local-search and stochastic solvers warm-start from a constructive seed rather than a
random or sequential tour. The CLI auto-expands:

| Solver type | Auto-expands to |
| --- | --- |
| Warm-started local search and `ruin_recreate` (`2opt`, `3opt`, `or_opt`, `lk`, `gls`, `vns`, `branch_bound`, `ruin_recreate`) | `pipeline(nn, solver)` |
| Tabu search (`tabu`) | `pipeline(nn, tabu)` |
| Stochastic (`sa`, `stochastic_hill`, `ga`, `pso`, `cs`, `fpa`, `gsa`, `fourier`, `aco`) | `pipeline(shuffle, solver)` |
| Constructive (`nn`, `christofides`, `greedy_edge`, `sfc`, `bhk`, `softassign`) | no expansion |

Use `--no-seed` to opt out. Custom chains are available through
`teeline pipeline --steps=...`; the named presets are `fast`, `classic`, and `thorough`.

## Reproducible runs

`--seed` is an RNG seed, unrelated to the warm-start tour that `--no-seed` disables. It is
honoured by every stochastic solver and ignored by deterministic ones. The same value,
options, and starting tour return the same tour when no wall-clock deadline ends the run.

- CLI: `teeline solve pso --seed 7`. The automatic `shuffle` prefix inherits the same seed.
- TOML: `seed` in the solver's stage table, or in `[stage.heuristic]` for solvers that use
  the shared heuristic block.
- API: `seed` in the matching solver config, such as `configs.pso.heuristic.seed` or
  `configs.som.seed`.

`pipeline --config` rejects a global `--seed`; set a per-stage `seed` in the config instead,
so each stage can have its own value.

Tabu is the exception: a positive `max_seconds` decides how many iterations run, so a seeded
run is only bit-identical when no run reaches the deadline. Set `max_seconds = 0` plus an
iteration stop for deterministic replay. The API always gives Tabu a positive deadline, so
seeded API Tabu runs return a valid tour but are not promised to match.

VNS exposes only its flat `seed`. LK exposes the flat `seed` and the API `heuristic.seed`;
the flat value wins, and a conflict is rejected. Memetic EAX and SOM keep their own seed
fields. The Qt and WASM clients use system entropy and do not expose the option.

## Configuration and validation

`AppOptions` is the pure config container. Each solver reads its own option struct,
falling back to `Default` when the section is omitted. Every option struct exposes
`validate(&self) -> Result<(), String>`; call it before running the solver. Validation is
symmetric across CLI and TOML paths (see [ADR-005](adr/005-validation-approach.md)).

Option fields whose `0` value is meaningful (for example `epochs = 0` meaning "run until
the schedule stops") must document that sentinel and must not be rejected by
`validate()`.

## Testing

- Unit tests live inline in each module (`#[cfg(test)]`).
- Integration tests live in `tests/` and use the public library crate.
- Quality checks compare against TSPLIB known optima (berlin52 = 7542, att48 = 10628,
  bayg29 = 1610).
- Use `test::helpers::assert_approx` for float comparisons.
- CLI end-to-end tests are BATS scripts in `tests/e2e/`.

## Progress reporting

Solvers take `Option<&mpsc::Sender<ProgressMessage>>` and send updates without blocking
the solver. `ProgressMessage` lives in the library because it is the transport-agnostic
contract; the Qt GUI, the API and tests are the consumers (see
[ADR-008](adr/008-qt-gui.md)).

## Code comments

Comments explain **why**, not **what**. A comment earns its place only by adding a
non-obvious invariant, a deliberate trade-off, a workaround with its cause, why a constant
has its value, why an approach was rejected, or a surprising edge case. Do not restate the
line below, narrate a sequence, describe a signature, or repeat what a well-named function
or test already says. Prefer naming and structure over prose. Historical narrative belongs in
the task, PR description, or commit message, not in source comments.

## Algorithm pages

A solver's page under `docs/algorithms/` is part of its contract. Any change that alters
observable behaviour (default parameters, search semantics, output quality, determinism,
registration, or a guard that rejects inputs) must update that page in the same PR:

- Bump the `version` in the frontmatter. A behaviour-changing rewrite bumps the major;
  smaller corrections use minor or patch.
- Add a `## Changelog` row with the date and the user-visible change, including new benchmark
  numbers when the change affects them.
- Keep the description, options, usage, and benchmark notes consistent. Removed or ignored
  flags must be documented as such.

## Distance source semantics

`DistanceSource::is_coordinate_metric()` is true only when the distances are computed from
the coordinates. It is false for every EXPLICIT matrix, even when the file supplies a
`DISPLAY_DATA_SECTION`. `TspLibData.has_real_coordinates` is the separate "the file supplied
coordinates" flag. `two_opt` and `or_opt` use `is_coordinate_metric()` to stay on the exact
full scan.

## Fixtures

Fixtures must live in `tests/fixtures/`. The `data/` tree is git-ignored, so a test that
reads `data/tsplib/<instance>.tsp` passes locally and fails in CI. Copy the instance into
`tests/fixtures/` and reference it from there (for example `tests/fixtures/kroA100.tsp`).
