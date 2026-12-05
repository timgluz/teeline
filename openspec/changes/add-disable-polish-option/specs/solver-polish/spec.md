# Spec Delta

## Purpose

Defines the shared option that lets users turn off the final 2-opt polish in the metaheuristics
that apply one, so a pipeline stage returns the raw search result and polishing is explicit.

## ADDED Requirements

### Requirement: Shared polish toggle

The solver options SHALL expose a boolean `polish` with a default of `true`. The CLI SHALL
accept `--no-polish`, TOML SHALL accept `polish = false`, and the API SHALL accept the same
field. Invalid non-boolean values MUST be rejected with the option name.

#### Scenario: Default is polished

- **WHEN** a user runs an affected solver without the flag
- **THEN** `polish` is `true` and the solver keeps its current polished result

#### Scenario: CLI opt-out

- **WHEN** a user passes `--no-polish`
- **THEN** `polish` is `false` for that solver

#### Scenario: TOML and API opt-out

- **WHEN** a TOML table or API config sets `polish = false`
- **THEN** the parsed solver options carry `polish = false`

#### Scenario: Invalid value

- **WHEN** a TOML or API config sets `polish` to a non-boolean
- **THEN** parsing fails with an error that names `polish`

### Requirement: Four metaheuristics honor the toggle

PSO, GSA, FPA, and GLS SHALL skip their final `two_opt::solve` call when `polish` is false and
return the pre-polish best tour. The returned tour MUST remain a valid permutation with a finite
cost.

#### Scenario: Unpolished result

- **WHEN** one of the four solvers runs with `polish = false`
- **THEN** its result is the pre-polish best and is not the polished result from the same run

#### Scenario: Polished default

- **WHEN** one of the four solvers runs with the default `polish = true`
- **THEN** its result is the existing polished result

#### Scenario: Valid tour

- **WHEN** any of the four solvers runs with `polish = false` on a small instance
- **THEN** the result visits every city exactly once and has a finite cost

### Requirement: The toggle is scoped to the final polish

`memetic_eax` SHALL keep its internal 2-opt polish, and `two_opt` SHALL ignore `polish`. Other
solvers that do not apply a final 2-opt pass SHALL accept the shared option without changing
their behavior.

#### Scenario: Memetic EAX is unchanged

- **WHEN** `memetic_eax` runs with `polish = false`
- **THEN** its internal polish still runs and its behavior is unchanged

#### Scenario: Two-opt ignores the flag

- **WHEN** `two_opt` runs with `polish = false`
- **THEN** it still runs its normal local search

### Requirement: Pipeline polishing becomes explicit

In a pipeline, `polish = false` on a stage SHALL leave the stage's raw result for the next
stage. A subsequent `2opt` stage SHALL be the only 2-opt polish in that pipeline.

#### Scenario: Raw stage result

- **WHEN** `pipeline(nn, pso)` runs with `polish = false` on the PSO stage
- **THEN** the PSO stage returns its raw search result and the pipeline does not polish it

#### Scenario: Explicit polish stage

- **WHEN** `pipeline(nn, pso, 2opt)` runs with `polish = false` on the PSO stage
- **THEN** the 2-opt stage performs the only 2-opt polish and the final tour is valid
