# variable-neighborhood-search Specification

## Purpose

Provides an escalating-shake Variable Neighborhood Search metaheuristic that combines a
2-opt and or-opt variable-neighborhood descent with k = 1..4 perturbation radii and returns
the best tour found.

## Requirements

### Requirement: Valid tour construction

The system SHALL provide a Variable Neighborhood Search solver that returns a complete tour
visiting every city exactly once, and whose reported cost equals the tour length recomputed
from the problem's distance source.

#### Scenario: Valid permutation on a benchmark instance

- **WHEN** the solver runs on `berlin52`
- **THEN** the tour contains each city ID exactly once and the reported cost equals the recomputed tour length

#### Scenario: Tiny instances

- **WHEN** the problem has two or three cities
- **THEN** the solver returns the validated seed unchanged without entering the descent or shake loops

#### Scenario: Explicit matrix instance

- **WHEN** the solver runs on `gr17` (symmetric `EXPLICIT`)
- **THEN** it returns a valid tour whose cost is computed from the matrix, not from a derived layout

#### Scenario: Globally optimal input is not worsened

- **WHEN** the seed is a globally optimal tour, such as the boundary of a convex polygon
- **THEN** the returned cost equals the seed's cost

#### Scenario: Locally optimal input is never worsened

- **WHEN** the seed is only 2-opt and or-opt optimal
- **THEN** the returned cost is no greater than the seed's cost

### Requirement: Cyclic variable-neighborhood descent

The system SHALL reach a local optimum with a descent that alternates candidate-list 2-opt and
or-opt to convergence, SHALL use first-improvement for both neighborhoods, and SHALL treat the
tour as cyclic so the closing edge and segments that straddle the start position are valid
move candidates.

#### Scenario: Closing edge is a move candidate

- **WHEN** the only improving 2-opt move on a tour removes the edge between the last and the first city
- **THEN** the descent applies it and the tour cost decreases

#### Scenario: Wrapping segment is a move candidate

- **WHEN** the only improving relocation moves a segment of two or three cities that straddles the start position
- **THEN** the descent applies it for each of those segment lengths and the tour cost decreases

#### Scenario: Descent ends at a joint local optimum

- **WHEN** the descent stops on a small fixture whose candidate width is at least n - 1, so nothing is pruned
- **THEN** a full scan of every 2-opt and or-opt move finds no improving move

#### Scenario: Incremental scores match recomputed cost

- **WHEN** a move is applied during the descent
- **THEN** the recorded cost change equals the difference in recomputed tour length within floating-point tolerance, for forward and reversed or-opt moves

### Requirement: Escalating shake schedule

The system SHALL shake from the best tour with up to k pairwise disjoint segment reversals for
k = 1, 2, 3 and a double-bridge for k = 4, SHALL apply the number of disjoint segments a
bounded sampling pass finds when fewer than k fit, SHALL reset k to 1 after a strict
improvement, SHALL increment k after a failed shake, and SHALL saturate k at 4 rather than
wrapping it.

#### Scenario: Radius escalates after failure

- **WHEN** a shake at radius k fails to improve the best tour
- **THEN** the next shake runs at radius k + 1, capped at 4

#### Scenario: Radius resets on improvement

- **WHEN** a shake and its descent return a tour strictly better than the best tour
- **THEN** the best tour is replaced and the next shake runs at radius 1

#### Scenario: Reversal shake is a permutation

- **WHEN** a reversal shake runs at k = 1, 2, or 3
- **THEN** it returns a permutation of the same cities whose reversed segments are pairwise disjoint

#### Scenario: Small tours fall back to fewer segments

- **WHEN** the tour is too short to fit k disjoint segments, such as k = 3 on four cities
- **THEN** the shake applies the segments the bounded sampling pass found and does not spin

#### Scenario: Double-bridge is a no-op below eight cities

- **WHEN** the tour has fewer than eight cities
- **THEN** the radius-4 shake leaves it unchanged

### Requirement: Termination without a wall-clock stop

The system SHALL stop after `epochs` shake iterations when `epochs` is non-zero or after
`stagnation_epochs` consecutive non-improving iterations when that value is non-zero, SHALL
treat `epochs = 0` as disabling the epoch cap, and SHALL NOT stop on elapsed time.

#### Scenario: Epoch cap stops the run

- **WHEN** the loop reaches a non-zero `epochs` iteration budget
- **THEN** the solver stops and returns the best tour seen

#### Scenario: Zero epochs disables the cap

- **WHEN** `epochs = 0` and `stagnation_epochs` is greater than zero
- **THEN** the solver ignores the iteration cap and stops only on the plateau stop

#### Scenario: Plateau stop

- **WHEN** `stagnation_epochs` is greater than zero and that many consecutive shakes fail to improve
- **THEN** the solver stops before reaching the epoch cap

#### Scenario: Small instances terminate early

- **WHEN** the tour has four to seven cities and a large epoch budget
- **THEN** the run ends once the saturating shake can no longer change the tour, with the same result as a full-budget run

### Requirement: Seeding and pipeline composition

The system SHALL consume a supplied warm-start tour as its starting tour and, when none is
supplied, SHALL start from a deterministic nearest-neighbour tour; the CLI SHALL auto-expand a
standalone run to `pipeline(nn, variable_neighborhood_search)`.

#### Scenario: Warm start consumed

- **WHEN** the solver is the second stage of `pipeline(nn, variable_neighborhood_search)`
- **THEN** it starts from the nearest-neighbour tour and the final cost is no worse than that seed

#### Scenario: Alternative seeds

- **WHEN** the solver follows `sfc` or `insertion` in a pipeline
- **THEN** it starts from that tour and returns a cost no worse than the seed

#### Scenario: Invalid warm start

- **WHEN** the supplied warm-start tour contains an unknown city ID
- **THEN** the solver returns the seed unchanged instead of panicking

#### Scenario: Automatic prefix

- **WHEN** the CLI resolves the solver's automatic seed behaviour
- **THEN** it prepends `nn` unless seeding is disabled

### Requirement: Seeded determinism

The system SHALL derive all shake randomness from a single generator seeded from the `seed`
option, or from system entropy when it is unset, and SHALL return a bit-identical tour for the
same problem, options, seed, and starting tour.

#### Scenario: Repeated seeded runs match

- **WHEN** the solver runs twice with the same seed, options, and starting tour
- **THEN** both runs return the same route and cost

#### Scenario: Different seeds may differ

- **WHEN** two runs use different seeds
- **THEN** each returns a valid tour, which may differ from the other

#### Scenario: Determinism under repeated measurement

- **WHEN** five runs with a fixed seed are executed on `berlin52`, `a280`, and `dsj1000`
- **THEN** all five tours on an instance are identical and the evidence is recorded in `bench/solvers.json`

### Requirement: Options and validation

The system SHALL expose `epochs` (default 2000), `stagnation_epochs` (default 0, where `0`
disables the plateau stop), `n_nearest` (default 10, used as configured without a minimum
floor), and an optional `seed` through the CLI and a `[vns]` TOML table, SHALL expose the
numeric fields through the API, and SHALL reject an invalid configuration before solving.

#### Scenario: Defaults apply

- **WHEN** the solver runs without explicit options
- **THEN** `epochs = 2000`, `stagnation_epochs = 0`, and `n_nearest = 10`

#### Scenario: Zero candidate width rejected

- **WHEN** `n_nearest` is set to 0
- **THEN** option validation returns an error before the solver runs

#### Scenario: No termination condition rejected

- **WHEN** both `epochs` and `stagnation_epochs` are zero
- **THEN** option validation returns an error because the run could never stop

#### Scenario: Plateau option is not a silent no-op

- **WHEN** `plateau_epochs` or `platoo_epochs` appears in the `[vns]` table
- **THEN** configuration parsing rejects the key as unknown instead of accepting it and ignoring it

#### Scenario: Configured width is used as given

- **WHEN** `n_nearest` is set to 6
- **THEN** the solver builds candidates of width 6 instead of raising it to 10

#### Scenario: CLI does not inherit the generic candidate width

- **WHEN** the user runs the solver from the CLI without `--n_nearest`
- **THEN** the candidate width is 10, not the generic heuristic default of 3

#### Scenario: API defaults preserved

- **WHEN** an API request selects the solver and omits its numeric fields
- **THEN** the service applies `epochs = 2000` and `n_nearest = 10`

### Requirement: Solver registration and aliases

The system SHALL register the solver as `variable_neighborhood_search` with aliases `vns` and
`variable-neighborhood-search`, SHALL advertise it as a metaheuristic solver with options and
a complexity description, SHALL classify it in the benchmark `meta` family, and SHALL declare
it in the automatic nearest-neighbour seed set rather than the shuffle set.

#### Scenario: Aliases resolve

- **WHEN** a user supplies `variable_neighborhood_search`, `vns`, or `variable-neighborhood-search`
- **THEN** all three resolve to the same solver

#### Scenario: Metadata advertises the solver

- **WHEN** the solver list is queried
- **THEN** it includes the solver as a metaheuristic with options, an alias, and a complexity description

#### Scenario: Benchmark family

- **WHEN** the benchmark index is read
- **THEN** the solver is listed in the `meta` family with an algorithm doc page and is marked non-deterministic

#### Scenario: Automatic seed registration

- **WHEN** the CLI resolves automatic seeding
- **THEN** the solver is in the nearest-neighbour auto-expansion set, not the shuffle set

### Requirement: Cross-surface exposure

The system SHALL expose the solver through the CLI, the HTTP API, the WASM bridge, and the
website algorithm index, and SHALL list it alongside the existing solvers. The WASM bridge
SHALL use the solver's default options in this version.

#### Scenario: CLI solves

- **WHEN** the user runs `teeline solve vns -i <instance>`
- **THEN** the CLI returns a valid tour

#### Scenario: API accepts the solver

- **WHEN** an API request selects `vns` or `variable_neighborhood_search`
- **THEN** the service solves the instance and returns a valid tour

#### Scenario: WASM lists and runs the solver

- **WHEN** the WASM algorithm list is queried or the solver is invoked
- **THEN** it appears as a metaheuristic with no solver-specific parameters and produces a valid tour

#### Scenario: Web indexes the solver

- **WHEN** the web algorithms index renders
- **THEN** it includes the solver under the metaheuristic group with a link to its algorithm page

### Requirement: Tour quality on TSPLIB benchmarks

The system SHALL run within the `meta` 300-second budget on every run of every Tier A instance,
return a valid tour for every run, and meet the accepted quality bounds on the five-run unseeded
median: `berlin52` at most +1.00%, `kroA100` at most +1.11%, `a280` at most +1.19%, and
`dsj1000` below 18,967,292.

#### Scenario: Valid on every Tier A instance

- **WHEN** the solver runs five unseeded runs per Tier A instance within the meta budget
- **THEN** every run returns a valid tour and no run times out

#### Scenario: Numeric quality bounds

- **WHEN** the five unseeded Tier A runs complete for an instance
- **THEN** the median meets the instance's bound, every run is no worse than `2opt`, and no individual run exceeds the timeout

#### Scenario: Large-instance spread recorded

- **WHEN** the dsj1000 cells are measured
- **THEN** the minimum, median, and maximum cost and the median wall time are recorded

#### Scenario: Published claim matches the evidence

- **WHEN** the algorithm page and the benchmark notes describe the solver
- **THEN** they claim ties with `lk` and `gls` up to n = 280 and a quality win on dsj1000, and do not quote a fixed percentage win over the CLI `lk` default
