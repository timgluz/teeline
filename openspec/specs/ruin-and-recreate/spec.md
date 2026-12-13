# ruin-and-recreate Specification

## Purpose

Provides a one-route string ruin and recreate metaheuristic for symmetric TSP. It removes one
contiguous string of cities, reinserts them with blinked cheapest insertion, accepts under
simulated annealing, and returns the best tour found.

## Requirements

### Requirement: Valid tour construction

The system SHALL provide a string ruin and recreate solver that returns a complete tour visiting
every city exactly once. Its reported cost SHALL equal the tour length recomputed from the
problem's distance source.

#### Scenario: Valid permutation on a benchmark instance

- **WHEN** the solver runs on `berlin52`
- **THEN** the tour contains each city ID exactly once and the reported cost equals the recomputed tour length

#### Scenario: Explicit matrix instance

- **WHEN** the solver runs on `gr17` (symmetric `EXPLICIT`)
- **THEN** it returns a valid tour whose cost is computed from the matrix, not from a derived layout

#### Scenario: Returned tour is the best seen

- **WHEN** a run accepts a worsening candidate after it has found a better tour
- **THEN** the returned cost equals the minimum cost of any accepted tour in the run

#### Scenario: Never worse than the seed

- **WHEN** the solver runs from any valid starting tour
- **THEN** the returned cost is no greater than the starting tour's cost

### Requirement: Contiguous string ruin

Each iteration SHALL remove exactly one contiguous string of cities from the current tour. The
string length SHALL be drawn uniformly from `1..=min(10, n - 3)`, and its start position SHALL
be drawn uniformly from all `n` positions. A string SHALL wrap past the last position to the
first. The removed cities SHALL be shuffled before reinsertion.

#### Scenario: String length bounds

- **WHEN** the solver runs many iterations on instances with `n` from 4 to 100
- **THEN** every removed string has length at least 1, at most 10, and at most `n - 3`

#### Scenario: Wrapping string

- **WHEN** a string starts within its length of the last position
- **THEN** it removes the cities at the end of the tour and continues with the cities at the start

#### Scenario: Removal delta is exact

- **WHEN** a string is removed, including one that wraps position 0
- **THEN** the recorded cost change equals the difference in recomputed cycle length within floating-point tolerance

### Requirement: Blinked cheapest insertion

Each removed city SHALL be reinserted, in shuffled order, at the cheapest edge of the partial
cycle over a full scan of its edges. Each edge SHALL be skipped independently with probability
0.01. Ties SHALL resolve to the lowest edge index. When every edge is skipped, the city SHALL
go to the cheapest edge with no skips.

#### Scenario: Zero blink is cheapest insertion

- **WHEN** the blink probability is forced to 0 in a test
- **THEN** every insertion matches a brute-force cheapest edge with the lowest-index tie-break

#### Scenario: All edges blinked

- **WHEN** the blink probability is forced to 1 in a test
- **THEN** each insertion still uses the cheapest edge with no skips and the tour stays valid

#### Scenario: Insertion delta is exact

- **WHEN** a city is inserted into an edge
- **THEN** the recorded cost change equals the difference in recomputed cycle length within floating-point tolerance

#### Scenario: Default blink rate

- **WHEN** the solver runs with its default configuration
- **THEN** the per-edge blink probability is 0.01 and no option changes it

### Requirement: Annealing acceptance and cooling

The system SHALL accept a candidate when its cost change is at most zero, and otherwise with
probability `exp(-delta / T)`. `T` SHALL cool exponentially over the iteration budget from
`T0 = 0.2 * seed_cost / n` to `Tf = 0.002 * seed_cost / n`, where `seed_cost` is the starting
tour's cost. When `T` is not positive, only non-worsening candidates SHALL be accepted.

#### Scenario: Temperatures follow the seed

- **WHEN** the solver starts from a seed tour of cost `C` on `n` cities
- **THEN** the first iteration uses `T = 0.2 * C / n` and the schedule ends at `0.002 * C / n`

#### Scenario: Zero-cost seed

- **WHEN** the seed cost is 0, as on an all-zero `EXPLICIT` matrix
- **THEN** the solver accepts only non-worsening candidates and never produces NaN

#### Scenario: Supplied seed sets the scale

- **WHEN** the solver follows `sfc` or `insertion` in a pipeline
- **THEN** the temperatures scale from that tour's cost, not from an `nn` tour

### Requirement: Iteration-bounded termination

The system SHALL stop after exactly `epochs` ruin and recreate iterations, SHALL NOT stop on
elapsed time, and SHALL NOT offer a stagnation or plateau stop.

#### Scenario: Epoch budget stops the run

- **WHEN** the solver reaches `epochs` iterations
- **THEN** it stops and returns the best tour seen

#### Scenario: No early stop

- **WHEN** many consecutive iterations fail to improve the best tour
- **THEN** the solver continues until the `epochs` budget is spent

### Requirement: Seeding and pipeline composition

The system SHALL start from a supplied warm-start tour, and otherwise from a deterministic
nearest-neighbour tour. A supplied tour that is not a valid permutation SHALL be replaced by
the nearest-neighbour tour with a warning. The CLI SHALL auto-expand a standalone run to
`pipeline(nn, ruin_recreate)`.

#### Scenario: Warm start consumed

- **WHEN** the solver is the second stage of `pipeline(nn, ruin_recreate)`
- **THEN** it starts from the nearest-neighbour tour and the final cost is no worse than that seed

#### Scenario: Alternative seeds

- **WHEN** the solver follows `sfc` or `insertion` in a pipeline
- **THEN** it starts from that tour and returns a valid tour no worse than that seed

#### Scenario: Invalid warm start

- **WHEN** the supplied tour has the wrong length, a duplicate ID, or an unknown ID
- **THEN** the solver logs a warning, starts from the nearest-neighbour tour, and returns a valid tour

#### Scenario: Automatic prefix

- **WHEN** the CLI resolves the solver's automatic seed behaviour
- **THEN** it prepends `nn` unless seeding is disabled, and the solver is not in the shuffle set

### Requirement: Seeded determinism

The system SHALL draw all randomness from one generator seeded from the `seed` option, or from
system entropy when it is unset. It SHALL return a bit-identical tour for the same problem,
options, seed, and starting tour. Progress reporting SHALL NOT consume randomness.

#### Scenario: Repeated seeded runs match

- **WHEN** the solver runs twice on `kroA100` with the same seed, options, and starting tour
- **THEN** both runs return the same route and cost

#### Scenario: Different seeds may differ

- **WHEN** two runs use different seeds
- **THEN** each returns a valid tour, which may differ from the other

#### Scenario: Determinism under repeated measurement

- **WHEN** five runs with `--seed 7` execute on `berlin52`, `a280`, and `dsj1000`
- **THEN** all five tours on an instance are identical and the evidence is recorded in `bench/solvers.json` and on the algorithm page

### Requirement: Degenerate inputs

The system SHALL return a valid tour with a finite cost and no NaN for every degenerate input:
`n = 0..7`, duplicate coordinates, collinear points, an all-zero `EXPLICIT` matrix, and an
invalid warm-start tour.

#### Scenario: Empty input

- **WHEN** the problem has no cities
- **THEN** the solver returns an empty solution and reports completion

#### Scenario: One to three cities

- **WHEN** the problem has one, two, or three cities
- **THEN** the solver returns the starting tour unchanged

#### Scenario: Four to seven cities

- **WHEN** the problem has four to seven cities
- **THEN** the solver runs with the string length capped at `n - 3` and returns a valid tour

#### Scenario: Duplicate and collinear points

- **WHEN** the instance has duplicate coordinates or all cities lie on one line
- **THEN** the solver returns a valid tour with a finite cost

### Requirement: Options and validation

The system SHALL expose `epochs` (default 300,000) and an optional `seed` through the CLI, a
`[ruin_recreate]` TOML table, and the API. It SHALL reject `epochs = 0` before solving. The API
SHALL also reject `epochs` above 300,000. String length, blink rate, and temperature factors
SHALL NOT be configurable.

#### Scenario: Defaults apply

- **WHEN** the solver runs without explicit options
- **THEN** it runs 300,000 iterations with no fixed seed

#### Scenario: Zero epochs rejected

- **WHEN** `epochs` is set to 0 through the CLI, TOML, or API
- **THEN** validation returns an error before the solver runs

#### Scenario: Unused keys are not silent no-ops

- **WHEN** `stagnation_epochs`, `plateau_epochs`, or `n_nearest` appears in the `[ruin_recreate]` table
- **THEN** configuration parsing rejects the key as unknown

#### Scenario: Shared heuristic table rejected on the stage

- **WHEN** a pipeline config sets `[stage.heuristic]` on a `ruin_recreate` stage
- **THEN** configuration parsing returns an error

#### Scenario: API defaults preserved

- **WHEN** an API request selects the solver and omits `epochs`
- **THEN** the service applies `epochs = 300,000`

#### Scenario: API epochs above the cap rejected

- **WHEN** an API request selects the solver with `epochs` greater than 300,000, such as 300,001 or the maximum `usize`
- **THEN** the service returns a validation error that names `ruin_recreate.epochs` and the allowed range `1..=300000`, and no solve starts

### Requirement: Solver registration and aliases

The system SHALL register the solver as `ruin_recreate` with aliases `ruin-recreate` and `rr`.
It SHALL advertise it as a metaheuristic with options and the complexity `O(epochs · L · n)`.
It SHALL classify it in the benchmark `meta` family as non-deterministic. `sisr` SHALL NOT be an
alias.

#### Scenario: Aliases resolve

- **WHEN** a user supplies `ruin_recreate`, `ruin-recreate`, or `rr`
- **THEN** all three resolve to the same solver

#### Scenario: SISR is not an alias

- **WHEN** a user supplies `sisr`
- **THEN** solver name parsing returns an unknown-solver error

#### Scenario: Metadata advertises the solver

- **WHEN** the solver list is queried
- **THEN** it includes `ruin_recreate` in the `Metaheuristic` category with options, the alias `rr`, and the complexity description

#### Scenario: Benchmark family

- **WHEN** the benchmark index is read
- **THEN** the solver is listed as `ruin_recreate` in the `meta` family with doc `ruin-recreate` and `deterministic: false`

### Requirement: Cross-surface exposure

The system SHALL expose the solver through the CLI, the HTTP API, the WASM bridge, and the
website algorithm index. The WASM bridge SHALL use the default options and system entropy in
this version.

#### Scenario: CLI solves

- **WHEN** the user runs `teeline solve rr -i tests/fixtures/berlin52.tsp`
- **THEN** the CLI returns a valid tour

#### Scenario: API accepts the solver

- **WHEN** an API request selects `ruin_recreate` or `rr`
- **THEN** the service solves the instance and returns a valid tour

#### Scenario: WASM lists and runs the solver

- **WHEN** the WASM algorithm list is queried or the solver is invoked
- **THEN** it appears as a metaheuristic with no solver-specific parameters and produces a valid tour

#### Scenario: Web indexes the solver

- **WHEN** the web algorithms index renders
- **THEN** it lists the solver in the metaheuristic group with a link to `/algorithms/ruin_recreate/`

### Requirement: Honest algorithm page

The algorithm page SHALL state that one-route SISR collapses to sequential string ruin plus
blinked greedy insertion, and that `vns`, `gls`, and `eax` dominate it on symmetric TSP. It
SHALL NOT present the solver as full multi-route SISR. It SHALL NOT make a claim about the 1%
blink without the measured `gamma = 0` ablation.

#### Scenario: Lineage and tier stated

- **WHEN** a reader opens `docs/algorithms/ruin-recreate.md`
- **THEN** it names the one-route collapse, Schrimpf et al. 2000, Ruiz and Stützle 2007, and Christiaens and Vanden Berghe 2020, and calls the solver teaching-tier below `vns`, `gls`, and `eax`

#### Scenario: Blink claim follows the ablation

- **WHEN** the page describes the 1% blink
- **THEN** it reports the measured `gamma = 0` versus `gamma = 0.01` medians and claims nothing beyond them

#### Scenario: Page version and changelog

- **WHEN** the page is added
- **THEN** its frontmatter has `id: "ruin_recreate"` and `version: "1.0.0"`, and it has a changelog row for the release

### Requirement: Benchmark acceptance gates

The default-budget five-seed medians SHALL beat same-machine `or_opt` and `popmusic` medians
on at least 3 of the 4 core instances (berlin52, kroA100, a280, dsj1000). The time-matched
dsj1000 median at about 1 s SHALL beat the `or_opt` median, or the change SHALL return to
research. Every Tier A run SHALL finish within the 300 s `meta` budget.

#### Scenario: Equal-budget floor

- **WHEN** five seeds run at `epochs = 300,000` on the four core instances
- **THEN** the median beats both the `or_opt` and `popmusic` medians on at least 3 of 4

#### Scenario: Time-matched dsj1000 row

- **WHEN** five seeds run on dsj1000 at an iteration count whose median wall is about 1 s
- **THEN** the median beats the same-machine `or_opt` median; otherwise the change returns to research and the budget is not raised to rescue the row

#### Scenario: Tier A validity

- **WHEN** the Tier A `meta` matrix runs five unseeded runs per instance
- **THEN** every run returns a valid tour with a finite cost and no run times out

#### Scenario: Candidate-list insertion gate

- **WHEN** a candidate-list insertion is proposed to replace the full scan
- **THEN** it ships only if its five-seed medians stay within about 0.5% of the full-scan medians at equal iterations on all four core instances
