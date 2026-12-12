# softassign Specification

## Purpose

Provides a deterministic, education-oriented softassign/Sinkhorn relaxation solver that turns a
doubly stochastic permutation relaxation into a valid TSP tour.

## Requirements

### Requirement: Valid tour construction

The system SHALL provide a softassign solver that returns a complete tour visiting every city
exactly once, and whose reported cost equals the tour length recomputed from the problem's
distance source.

#### Scenario: Valid permutation on a benchmark instance

- **WHEN** the solver runs on `berlin52`
- **THEN** the tour contains each city ID exactly once and the reported cost equals the recomputed tour length

#### Scenario: Tiny instances

- **WHEN** the problem has three or fewer cities
- **THEN** the solver returns the input city order, because every cycle is the same tour

#### Scenario: Explicit matrix instance

- **WHEN** the solver runs on `gr17` (symmetric `EXPLICIT`)
- **THEN** it returns a valid tour whose cost is computed from the matrix, not from a derived layout

#### Scenario: Duplicate and isolated points

- **WHEN** the instance contains duplicate coordinates or a point far from every other point
- **THEN** the solver returns a valid tour without producing a non-finite cost

### Requirement: Exact rounding of the relaxation

The system SHALL round the normalized relaxation to a permutation by solving an exact assignment
problem, and SHALL NOT use a greedy rounding rule that can leave a row with no free column.

#### Scenario: Rounding always returns a permutation

- **WHEN** the relaxed matrix contains an all-zero row
- **THEN** rounding still returns a permutation of every city

#### Scenario: Exact assignment on a small matrix

- **WHEN** the relaxed matrix is a known small cost matrix
- **THEN** the rounded assignment has the minimum total cost for that matrix

#### Scenario: Ties resolve deterministically

- **WHEN** two assignments have the same total cost
- **THEN** the same assignment is chosen on every run

### Requirement: Subtour patching

The system SHALL merge the rounded cycle cover's subtours by repeatedly applying the cheapest
successor-swap reconnection, SHALL stop when a single cycle remains, and SHALL break ties in a fixed
cycle-and-city scan order that starts from the cycle containing the lowest city id.

#### Scenario: A multi-cycle cover becomes one tour

- **WHEN** rounding returns a cover with several cycles
- **THEN** patching runs until one cycle remains and the result is a permutation of `0..n-1`

#### Scenario: Already a single cycle

- **WHEN** rounding returns one cycle
- **THEN** patching makes no change

#### Scenario: Stable tie-breaking

- **WHEN** several reconnections have the same cost
- **THEN** the first reconnection in the fixed scan order is chosen on every run

### Requirement: Deterministic output

The system SHALL produce the same tour for the same problem and options on every run on the same
platform and build, SHALL use no random number generator, and SHALL ignore any seed value
supplied by a caller.

#### Scenario: Repeated runs match

- **WHEN** the solver runs twice on the same problem, options, platform, and build
- **THEN** both runs return the same route and cost

#### Scenario: Five runs match on a280

- **WHEN** the solver runs five times on `a280` on the same platform and build
- **THEN** all five tours are bit-identical

#### Scenario: A supplied seed changes nothing

- **WHEN** the caller supplies a seed through the shared heuristic options
- **THEN** the returned tour is unchanged

### Requirement: Options and validation

The system SHALL expose `tau_steps` (default 20) and `sinkhorn_sweeps` (default 16) through the
CLI, a `[softassign]` TOML table, and the API config, and SHALL reject zero for either value
before solving.

#### Scenario: Defaults apply

- **WHEN** the solver runs without explicit options
- **THEN** `tau_steps = 20` and `sinkhorn_sweeps = 16`

#### Scenario: Zero schedule length rejected

- **WHEN** `tau_steps` is set to 0
- **THEN** option validation returns an error before the solver runs

#### Scenario: Zero sweep count rejected

- **WHEN** `sinkhorn_sweeps` is set to 0
- **THEN** option validation returns an error before the solver runs

#### Scenario: TOML and API options are honoured

- **WHEN** a `[softassign]` table or an API request sets both values
- **THEN** the solver runs with those values instead of the defaults

### Requirement: City cap

The system SHALL reject a problem with more than 4096 cities before starting, with an error that
names the dense-matrix memory cost, and SHALL accept a problem with exactly 4096 cities.

#### Scenario: Oversized problem rejected

- **WHEN** the problem has 4097 cities
- **THEN** the solver returns the cap message before allocating the matrix or running any stage

#### Scenario: Cap boundary accepted

- **WHEN** the problem has 4096 cities
- **THEN** the size check passes

### Requirement: Constructive pipeline behaviour

The system SHALL behave as a constructive solver: it SHALL ignore a supplied warm-start tour, and
the CLI SHALL NOT auto-prefix a standalone run with `nn` or `shuffle`.

#### Scenario: Standalone run has no automatic prefix

- **WHEN** the user runs `teeline solve softassign -i <instance>`
- **THEN** the resolver does not prepend `nn` or `shuffle`

#### Scenario: Warm start ignored

- **WHEN** the solver follows another stage in a pipeline
- **THEN** it builds its own tour from the distance source and does not read the previous stage's tour

### Requirement: Progress reporting

The system SHALL emit the input-order tour immediately, SHALL emit the rounded cover, SHALL batch
subtour-merge updates so at most one update is sent per ten merges, SHALL emit the final patched
tour, and SHALL finish with one completion message.

#### Scenario: Large instance does not flood the channel

- **WHEN** patching performs 460 merges on `dsj1000`
- **THEN** the channel receives the input tour, the rounded cover, at most 46 merge updates, the final tour, and one completion message

#### Scenario: Small instance completes

- **WHEN** the solver runs on an instance that needs no merges
- **THEN** it sends the input tour, the rounded cover, the final tour, and one completion message

#### Scenario: Tiny instance completes

- **WHEN** the problem has three or fewer cities
- **THEN** it sends the input tour and one completion message

### Requirement: Solver registration and aliases

The system SHALL register the solver as `softassign` with aliases `sinkhorn` and `soft-assign`,
SHALL advertise it as a heuristic solver with options and a complexity description, and SHALL
classify it in the `relaxation` benchmark family.

#### Scenario: Aliases resolve

- **WHEN** a user supplies `softassign`, `sinkhorn`, or `soft-assign`
- **THEN** all three resolve to the same solver

#### Scenario: Metadata advertises the solver

- **WHEN** the solver list is queried
- **THEN** it includes the solver as a heuristic with options and a complexity description

#### Scenario: Benchmark family

- **WHEN** the benchmark index is read
- **THEN** the solver is listed in the `relaxation` family with an algorithm doc page and is marked deterministic

### Requirement: Cross-surface exposure

The system SHALL expose the solver through the CLI, the HTTP API, the WASM bridge, and the
website algorithm index, and SHALL list it alongside the existing solvers.

#### Scenario: CLI solves

- **WHEN** the user runs `teeline solve softassign -i <instance>`
- **THEN** the CLI returns a valid tour

#### Scenario: API accepts the solver

- **WHEN** an API request selects `softassign` or `sinkhorn`
- **THEN** the service solves the instance and returns a valid tour

#### Scenario: WASM lists and runs the solver

- **WHEN** the WASM algorithm list is queried or the solver is invoked
- **THEN** it appears with category `Relaxation` and produces a valid tour using the default options

#### Scenario: Web indexes the solver

- **WHEN** the web algorithms index renders
- **THEN** it includes the solver in a `Relaxation` group with a link to its algorithm page

### Requirement: Tour quality on TSPLIB benchmarks

The system SHALL reproduce the accepted prototype within 1% on the four core instances, SHALL
beat `nn` on at least three of four, SHALL remain inside the 5%-35% gap band, and SHALL finish
every Tier A run within the `relaxation` family budget.

#### Scenario: Prototype numbers reproduced

- **WHEN** the four core instances are solved with the default options
- **THEN** the costs are within 1% of 8,775 / 23,953 / 3,080 / 21,737,516

#### Scenario: Beats the nearest-neighbour seed

- **WHEN** the solver and `nn` run on `berlin52`, `kroA100`, `a280`, and `dsj1000`
- **THEN** the solver is cheaper than `nn` on at least three of the four

#### Scenario: Gap stays inside the family band

- **WHEN** the gap over the published optimum is computed on each core instance
- **THEN** every gap is between 5% and 35%

#### Scenario: Tier A completes

- **WHEN** the Tier A `relaxation` cells run
- **THEN** all 60 runs return a valid tour, none times out, and `dsj1000` finishes below 60 s

### Requirement: Documentation states the education role

The system's algorithm page SHALL state that the solver is education-oriented, that it is the
weakest non-`nn` solver in the catalogue, that it ships no 2-opt polish, and that its patcher is
limited to the reconnection a successor array can express and is order-dependent.

#### Scenario: Page carries the required claims

- **WHEN** `docs/algorithms/softassign.md` renders
- **THEN** it states the education role, the weakest-solver claim, the absence of a polish, and the patcher limitation

#### Scenario: Published claims match the evidence

- **WHEN** the algorithm page quotes quality numbers
- **THEN** the numbers match the published Tier A shard and do not present the solver as competitive with `2opt`
