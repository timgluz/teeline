# Spec Delta

## MODIFIED Requirements

### Requirement: Budget options and defaults

The solver SHALL expose `epochs` (default 0), `stagnation_epochs` (default 50,000),
`max_seconds` (default 280), and an optional RNG `seed` (default unset). It SHALL reject a
negative, NaN, or infinite `max_seconds`, and SHALL reject a configuration that disables every
stop.

#### Scenario: Default budget model

- **WHEN** the solver is called with default options
- **THEN** `epochs` is 0, `stagnation_epochs` is 50,000, `max_seconds` is 280, and `seed` is unset

#### Scenario: Invalid time limit

- **WHEN** `max_seconds` is negative, NaN, or infinite
- **THEN** the solver returns a validation error

#### Scenario: No stop enabled

- **WHEN** `epochs` is 0, `stagnation_epochs` is 0, and `max_seconds` is 0
- **THEN** the solver returns a validation error

### Requirement: Non-deterministic output

The solver SHALL use a random tie-break and periodic randomized tenure. Without an RNG seed, it
SHALL NOT promise identical tours for identical inputs. With an RNG seed, it SHALL return a
bit-identical tour for the same problem, options, and seed when no run reaches its deadline;
`max_seconds = 0` guarantees this. When a positive `max_seconds` can end a run, the stopping
point remains time-dependent, so bit-identical output is not promised.

#### Scenario: Runs may differ

- **WHEN** the same problem is solved twice with the same options and no seed
- **THEN** the two tours and their wall times are not required to be identical

#### Scenario: Seeded iteration-bounded runs match

- **WHEN** the same problem is solved twice with the same seed, `max_seconds = 0`, and an iteration stop enabled
- **THEN** both runs return the same route and cost

#### Scenario: Seeded deadlined runs may differ

- **WHEN** the same problem is solved twice with the same seed and a positive `max_seconds`
- **THEN** the two tours are not required to be identical

#### Scenario: Seeded API runs are time-bounded

- **WHEN** the same seeded problem is solved twice through the API, which always uses a positive deadline cap
- **THEN** both runs return a valid tour, and the two tours are not required to be identical
