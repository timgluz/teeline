# guided-local-search Specification

## Purpose

Provides a deterministic Guided Local Search metaheuristic that escapes 2-opt local optima
by penalizing frequently used tour edges, and returns the best tour seen under the true cost.

## Requirements

### Requirement: Valid tour construction

The system SHALL provide a Guided Local Search solver that returns a complete tour visiting
every city exactly once, and whose reported cost equals the tour length recomputed from the
problem's distance source.

#### Scenario: Valid permutation on a benchmark instance

- **WHEN** the solver runs on `berlin52`
- **THEN** the tour contains each city ID exactly once and the reported cost equals the recomputed tour length

#### Scenario: Tiny instances

- **WHEN** the problem has three or fewer cities
- **THEN** the solver returns a valid tour without entering the 2-opt or outer loops

#### Scenario: Explicit matrix instance

- **WHEN** the solver runs on `gr17` (symmetric `EXPLICIT`)
- **THEN** it returns a valid tour whose cost is computed from the matrix, not from the derived layout

### Requirement: Augmented objective and best-tour tracking

The system SHALL minimize an augmented objective `h(s) = g(s) + lambda * sum(p_e)` over the
tour edges, where `g` is the true tour cost and `p_e` the penalty count of edge `e`, and
SHALL return the polished best tour whose true cost is no greater than the lowest true cost
observed.

#### Scenario: Penalties raise the augmented cost

- **WHEN** an edge in the current tour has a positive penalty count
- **THEN** its augmented contribution exceeds its true distance by `lambda` times the count

#### Scenario: Polished best tour is returned

- **WHEN** the outer loop ends
- **THEN** the returned cost is no greater than the lowest true cost observed during the search

#### Scenario: Penalty follows the edge

- **WHEN** a 2-opt reversal moves or removes a penalized edge
- **THEN** the penalty remains attached to the same unordered city pair and is not read on a different pair

### Requirement: Penalty update rule

After each local optimum, the system SHALL compute `util_e = c_e / (1 + p_e)` for every edge
in the current tour, SHALL increment the penalty count of every edge with the maximum utility,
and SHALL set `lambda = alpha * g(s) / n` from the current local optimum's true cost.

#### Scenario: Highest-utility edge is penalized

- **WHEN** one edge has the highest utility in the current tour
- **THEN** that edge's penalty count increases by one

#### Scenario: Ties are all penalized

- **WHEN** several edges share the maximum utility
- **THEN** every tied edge's penalty count increases by one

#### Scenario: Lambda normalization

- **WHEN** the current local optimum has true cost `g` on an `n`-city problem
- **THEN** `lambda` equals `alpha * g / n`

### Requirement: Penalized 2-opt local search

The system SHALL reach a true-cost local optimum with a full-scan 2-opt before the first
penalty, SHALL run a best-improvement 2-opt under the augmented objective, SHALL accept a move
only when the augmented cost strictly decreases beyond a floating-point tolerance, and SHALL
polish the best tour with the unpenalized 2-opt.

#### Scenario: Initial local optimum

- **WHEN** the solver starts from a seed
- **THEN** the first penalty is applied to a tour that is 2-opt optimal under the true cost, using the same full move set as the inner loop

#### Scenario: Penalty can accept a true-cost worsening

- **WHEN** a 2-opt move worsens the true cost but removes enough penalized edges to lower the augmented cost
- **THEN** the move is accepted

#### Scenario: No improving move terminates the inner loop

- **WHEN** no candidate move lowers the augmented cost beyond the tolerance
- **THEN** the inner loop stops and the tour is locally optimal under `h`

#### Scenario: Final polish never increases the true cost

- **WHEN** the final unpenalized 2-opt runs on the best tour
- **THEN** the polished tour's true cost is no greater than the best tour's true cost

### Requirement: Seeding and pipeline composition

The system SHALL consume a supplied warm-start tour as its starting tour and, when none is
supplied, SHALL start from a nearest-neighbour tour; the CLI SHALL auto-expand a standalone
run to `pipeline(nn, guided_local_search)`.

#### Scenario: Warm start consumed

- **WHEN** the solver is the second stage of `pipeline(nn, guided_local_search)`
- **THEN** it starts from the nearest-neighbour tour and the final cost is no worse than that seed

#### Scenario: Standalone run

- **WHEN** the solver is invoked without a warm start
- **THEN** it builds a nearest-neighbour tour internally and returns a valid result

#### Scenario: Automatic prefix

- **WHEN** the CLI resolves the solver's automatic seed behaviour
- **THEN** it prepends `nn` unless seeding is disabled

### Requirement: Deterministic output

The system SHALL produce the same tour for the same problem, options, and starting tour on
every run, using no random number generator.

#### Scenario: Repeated runs match

- **WHEN** the solver runs twice on the same problem, options, and starting tour
- **THEN** both runs return the same route and cost

#### Scenario: Tie-breaking is stable

- **WHEN** several 2-opt moves or several maximum-utility edges tie
- **THEN** the same move and the same edge set are chosen on every run

### Requirement: Options and validation

The system SHALL expose `alpha` (default 0.3, range `(0, 1]`) through the CLI, a `[gls]` TOML
table, and the API request, and SHALL use `epochs` (default 1000) and `stagnation_epochs`
(default 200, where `0` disables the stop) as iteration controls; it SHALL reject an invalid
`alpha` and the `epochs = 0` with `stagnation_epochs = 0` combination.

#### Scenario: Defaults apply

- **WHEN** the solver runs without explicit options
- **THEN** `alpha = 0.3`, `epochs = 1000`, and `stagnation_epochs = 200`

#### Scenario: Invalid alpha rejected

- **WHEN** `alpha` is NaN, zero, negative, or greater than 1
- **THEN** option validation returns an error before the solver runs

#### Scenario: Zero epochs means no outer cap

- **WHEN** `epochs = 0` and `stagnation_epochs > 0`
- **THEN** the solver runs until the stagnation stop instead of stopping at an iteration cap

#### Scenario: No termination condition rejected

- **WHEN** both `epochs = 0` and `stagnation_epochs = 0`
- **THEN** option validation returns an error because the run could never stop

#### Scenario: Epoch cap stops the run

- **WHEN** the outer loop reaches `epochs` iterations
- **THEN** the solver stops and returns the best tour seen

### Requirement: Instance size guard

The system SHALL reject an instance whose city count exceeds the configured `max_cities`
before allocating the penalty array. `max_cities` defaults to 2,000 and is exposed through
the CLI and a `[gls]` TOML table with no upper bound; the API and WASM surfaces use the
default.

#### Scenario: Default limit rejected

- **WHEN** the problem has more cities than the default 2,000
- **THEN** the solver returns an error before allocating the O(n²) penalty array

#### Scenario: Override raises the limit

- **WHEN** `max_cities` is set above the city count through the CLI or TOML
- **THEN** the guard accepts the instance, and when it is set below the city count it rejects at the configured value

#### Scenario: Zero rejected

- **WHEN** `max_cities` is 0
- **THEN** option validation returns an error before the solver runs

### Requirement: Solver registration and aliases

The system SHALL register the solver as `guided_local_search` with aliases `gls` and
`guided-local-search`, SHALL advertise it as a metaheuristic solver with options, SHALL
classify it in the benchmark `meta` family, and SHALL declare it in the automatic
nearest-neighbour seed set.

#### Scenario: Aliases resolve

- **WHEN** a user supplies `guided_local_search`, `gls`, or `guided-local-search`
- **THEN** all three resolve to the same solver

#### Scenario: Metadata advertises the solver

- **WHEN** the solver list is queried
- **THEN** it includes the solver as a metaheuristic with options and a complexity description

#### Scenario: Benchmark family

- **WHEN** the benchmark index is read
- **THEN** the solver is listed in the `meta` family with an algorithm doc page

#### Scenario: Automatic seed registration

- **WHEN** the CLI resolves automatic seeding
- **THEN** the solver is in the nearest-neighbour auto-expansion set, not the shuffle set

### Requirement: Cross-surface exposure

The system SHALL expose the solver through the CLI, the HTTP API, the WASM bridge, and the
website algorithm index, and SHALL list it alongside the existing solvers. The WASM bridge
SHALL use the solver's default options in this version.

#### Scenario: CLI solves

- **WHEN** the user runs `teeline solve gls -i <instance>`
- **THEN** the CLI returns a valid tour

#### Scenario: API accepts the solver

- **WHEN** an API request selects `gls` or `guided_local_search`
- **THEN** the service solves the instance and returns a valid tour

#### Scenario: WASM lists and runs the solver

- **WHEN** the WASM algorithm list is queried or the solver is invoked
- **THEN** it appears as a metaheuristic with no solver-specific parameters and produces a valid tour

#### Scenario: Web indexes the solver

- **WHEN** the web algorithms index renders
- **THEN** it includes the solver under the metaheuristic group with a link to its algorithm page

### Requirement: Tour quality on TSPLIB benchmarks

The system SHALL run within the `meta` 300-second budget on every Tier A instance, return a
valid tour for every instance, and meet the accepted quality bounds: `berlin52` at most +1.00%,
`kroA100` at most +1.18%, `a280` at most +2.86%, `dsj1000` at most +5.95%, and every Tier A
gap at most 10%.

#### Scenario: Valid on every Tier A instance

- **WHEN** the solver runs on the Tier A corpus within the meta budget
- **THEN** every run returns a valid tour and no run times out

#### Scenario: Numeric quality bounds

- **WHEN** the Tier A benchmark completes
- **THEN** each named instance meets its bound and every other instance is at or below a 10% gap

#### Scenario: Determinism evidence

- **WHEN** the benchmark records five runs on `berlin52`, `kroA100`, and `a280`
- **THEN** the five tours are identical and `bench/solvers.json` records the determinism evidence
