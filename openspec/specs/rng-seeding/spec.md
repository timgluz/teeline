# rng-seeding Specification

## Purpose

Defines the shared optional RNG seed that makes stochastic solver runs reproducible across the CLI, TOML, and API, while keeping entropy-seeded defaults and existing solver quality guarantees.

## Requirements

### Requirement: Optional RNG seed option

The system SHALL expose an optional unsigned 64-bit RNG `seed` for every solver that consumes random numbers. An unset seed SHALL draw from system entropy. The CLI SHALL accept `--seed`, TOML SHALL accept `seed` in the table that carries the solver's options, including the shared `[heuristic]` table, and the API SHALL accept `seed` in the matching config.

#### Scenario: CLI seed

- **WHEN** a user runs `teeline solve pso --seed 7`
- **THEN** the solver options carry `seed = Some(7)`

#### Scenario: TOML seed in a solver table

- **WHEN** a stage sets `seed = 7` in `[stage.sa]`, `[stage.tabu]`, `[stage.som]`, or the shared `[stage.heuristic]` table
- **THEN** the matching solver options carry `seed = Some(7)`

#### Scenario: API seed

- **WHEN** an API request sets `seed = 7` in the matching solver config, such as `configs.pso.heuristic.seed`, `configs.tabu.heuristic.seed`, or `configs.som.seed`
- **THEN** the mapped solver options carry `seed = Some(7)`

#### Scenario: Default unset

- **WHEN** no seed is supplied on the CLI, in TOML, or in the API config
- **THEN** the options carry `seed = None` and the solver draws from system entropy

### Requirement: Seed validation and range

Invalid seed values SHALL be rejected with an error that names `seed`. TOML integers are limited to `i64::MAX`; the CLI and API accept the full `u64` range.

#### Scenario: Invalid seed

- **WHEN** a CLI, TOML, or API config supplies a negative or non-integer seed
- **THEN** parsing fails with an error that names `seed`

#### Scenario: Deterministic solver rejects an invalid seed

- **WHEN** a deterministic solver such as `gls` or `sfc` runs with `--seed nope`
- **THEN** parsing fails with an error that names `seed`

#### Scenario: Full range on CLI and API

- **WHEN** a CLI or API seed is above `i64::MAX`
- **THEN** it is accepted as a `u64`

### Requirement: Seeded determinism

The system SHALL derive all randomness in an affected solver from one generator seeded from the RNG `seed`, or from system entropy when it is unset. For the same problem, options, seed, and starting tour, an iteration-bounded seeded run SHALL return a bit-identical tour and cost.

#### Scenario: Same seed, same tour

- **WHEN** an affected solver runs twice with the same seed, options, and starting tour, and no run reaches a wall-clock deadline
- **THEN** both runs return the same route and cost

#### Scenario: Different seeds may differ

- **WHEN** two runs use different seeds
- **THEN** the system does not promise identical tours, and it does not promise different ones

#### Scenario: Unseeded runs remain valid

- **WHEN** an affected solver runs without a seed
- **THEN** it returns a valid tour and keeps its existing quality guarantees

### Requirement: Solver coverage

The system SHALL honour the RNG `seed` in every solver that consumes random numbers, including PSO, GSA, FPA, SA, GA, CS, ACO, Tabu, SOM, stochastic hill, and random shuffle. Deterministic solvers SHALL ignore the option without changing their result.

#### Scenario: Every affected solver reproduces

- **WHEN** any listed stochastic solver runs twice with the same seed, options, and starting tour, and no run reaches a wall-clock deadline
- **THEN** both runs return the same route and cost

#### Scenario: Deterministic solver ignores the seed

- **WHEN** a deterministic solver such as `nn`, `2opt`, or `gls` runs with `--seed`
- **THEN** its result is the same as without the seed

### Requirement: Precedence for existing seeded solvers

LK SHALL resolve its solver-level `seed` first and fall back to `heuristic.seed` where both are exposed; a configuration that sets both to different values SHALL be rejected. VNS SHALL use its solver-level `seed`, and its public surfaces SHALL NOT claim a shared-seed fallback. Memetic EAX SHALL keep its existing seed support.

#### Scenario: Existing seeded solvers are unchanged

- **WHEN** VNS, LK, or memetic EAX runs with only its existing solver-level seed
- **THEN** its current seed behaviour and result are unchanged

#### Scenario: LK uses the shared seed as a fallback

- **WHEN** LK has no solver-level seed and `heuristic.seed` is set where the interface exposes both
- **THEN** the solver uses `heuristic.seed`

#### Scenario: Conflicting LK seeds

- **WHEN** LK sets both its solver-level seed and `heuristic.seed` to different values
- **THEN** validation fails with an error that names both fields

#### Scenario: VNS uses only its solver-level seed

- **WHEN** VNS runs with its flat `seed`
- **THEN** the solver uses that seed, and no shared `heuristic.seed` input is claimed

### Requirement: Wall-clock stops are excluded

A solver that stops on elapsed time SHALL be bit-identical for a fixed RNG seed when no run reaches its deadline; `max_seconds = 0` guarantees this. When a positive deadline can end a run, the iteration count depends on machine load, so bit-identical output SHALL NOT be promised.

#### Scenario: Seeded deadlined run may differ

- **WHEN** Tabu runs twice with the same seed and a positive `max_seconds`
- **THEN** the two tours are not required to be identical

#### Scenario: Seeded iteration-bounded run matches

- **WHEN** Tabu runs twice with the same seed, `max_seconds = 0`, and an iteration stop enabled
- **THEN** both runs return the same route and cost

#### Scenario: A run that stops before the deadline still matches

- **WHEN** Tabu runs twice with the same seed and a positive `max_seconds`, and both runs stop on `stagnation_epochs` or `epochs` before the deadline
- **THEN** both runs return the same route and cost

#### Scenario: Seeded API Tabu is not promised to match

- **WHEN** a seeded Tabu request runs through the API, which always uses a positive deadline cap
- **THEN** the run returns a valid tour, and identical output is not promised

### Requirement: Pipeline RNG seed propagation

The CLI's automatic `shuffle` prefix SHALL inherit the `--seed` value of any solver the CLI auto-expands with `shuffle`. TOML and API pipeline stages SHALL apply their own `seed` to their own stage. A pipeline with every stage seeded SHALL reproduce when no stage uses a positive wall-clock deadline. The `pipeline --config` path SHALL use only per-stage seeds and SHALL reject a global `--seed`.

#### Scenario: CLI auto-expansion inherits the seed

- **WHEN** `teeline solve pso --seed 7` expands to `pipeline(shuffle, pso)`
- **THEN** both the shuffle stage and the PSO stage use seed 7, and repeated runs return the same final tour

#### Scenario: Per-stage seeds

- **WHEN** a TOML pipeline sets different seeds on two stages
- **THEN** each stage uses its own seed and repeated runs return the same final tour

#### Scenario: Config pipeline rejects the global seed

- **WHEN** a user runs `teeline pipeline --config x.toml --seed 7`
- **THEN** the CLI exits with an error that names `--seed` and `--config` before running any stage

#### Scenario: Deadline stage breaks the guarantee

- **WHEN** a seeded pipeline contains a Tabu stage with a positive `max_seconds`
- **THEN** the pipeline is not promised a bit-identical final tour

### Requirement: Unseeded defaults unchanged

An unseeded run SHALL preserve the solver's current algorithm path, valid-tour guarantee, and quality guarantees.

#### Scenario: Unseeded stochastic run

- **WHEN** an affected solver runs without a seed on a Tier A instance
- **THEN** it follows the same algorithm path and returns a valid tour with the same quality guarantees as before the change
