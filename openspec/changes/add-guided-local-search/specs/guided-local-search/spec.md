# Spec Delta

## Purpose

Provides a deterministic Guided Local Search metaheuristic that escapes 2-opt local optima
by penalizing frequently used tour edges, and returns the best tour seen under the true cost.

## ADDED Requirements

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
tour edges, where `g` is the true tour cost and `p_e` is the penalty count of edge `e`, and
SHALL return the best tour seen under the true cost `g`.

#### Scenario: Penalties raise the augmented cost

- **WHEN** an edge in the current tour has a positive penalty count
- **THEN** its augmented contribution exceeds its true distance by `lambda` times the count

#### Scenario: Best true-cost tour is returned

- **WHEN** the outer loop ends
- **THEN** the returned tour is the lowest true-cost tour observed, not the final augmented-cost tour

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

The system SHALL run a best-improvement 2-opt local search under the augmented objective,
SHALL accept a move only when the augmented cost strictly decreases beyond a floating-point
tolerance, and SHALL polish the final best tour with the unpenalized 2-opt.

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

The system SHALL expose `alpha` (default 0.3, accepted range `(0, 1]`), `epochs` (default
1000), and `stagnation_epochs` (default 200, where `0` disables the stagnation stop) through
the CLI and a `[gls]` TOML table, and SHALL reject a non-finite or out-of-range `alpha`.

#### Scenario: Defaults apply

- **WHEN** the solver runs without explicit options
- **THEN** `alpha = 0.3`, `epochs = 1000`, and `stagnation_epochs = 200`

#### Scenario: Invalid alpha rejected

- **WHEN** `alpha` is NaN, zero, negative, or greater than 1
- **THEN** option validation returns an error before the solver runs

#### Scenario: Zero stagnation disables the stop

- **WHEN** `stagnation_epochs = 0`
- **THEN** the solver runs until the `epochs` cap instead of stopping on stagnation

#### Scenario: Epoch cap stops the run

- **WHEN** the outer loop reaches `epochs` iterations
- **THEN** the solver stops and returns the best tour seen

### Requirement: Solver registration and aliases

The system SHALL register the solver as `guided_local_search` with aliases `gls` and
`guided-local-search`, SHALL advertise it as a metaheuristic solver with options, SHALL
classify it in the benchmark `meta` family as deterministic, and SHALL declare it in the
automatic nearest-neighbour seed set.

#### Scenario: Aliases resolve

- **WHEN** a user supplies `guided_local_search`, `gls`, or `guided-local-search`
- **THEN** all three resolve to the same solver

#### Scenario: Metadata advertises the solver

- **WHEN** the solver list is queried
- **THEN** it includes the solver as a metaheuristic with options and a complexity description

#### Scenario: Benchmark family and determinism

- **WHEN** the benchmark index is read
- **THEN** the solver is listed in the `meta` family as deterministic with an algorithm doc page

#### Scenario: Automatic seed registration

- **WHEN** the CLI resolves automatic seeding
- **THEN** the solver is in the nearest-neighbour auto-expansion set, not the shuffle set

### Requirement: Cross-surface exposure

The system SHALL expose the solver through the CLI, the HTTP API, the WASM bridge, and the
website algorithm index, and SHALL list it alongside the existing solvers.

#### Scenario: CLI solves

- **WHEN** the user runs `teeline solve gls -i <instance>`
- **THEN** the CLI returns a valid tour

#### Scenario: API accepts the solver

- **WHEN** an API request selects `gls` or `guided_local_search`
- **THEN** the service solves the instance and returns a valid tour

#### Scenario: WASM lists and runs the solver

- **WHEN** the WASM algorithm list is queried or the solver is invoked
- **THEN** it appears as a metaheuristic with its `alpha`, `epochs`, and `stagnation_epochs` options and produces a valid tour

#### Scenario: Web indexes the solver

- **WHEN** the web algorithms index renders
- **THEN** it includes the solver under the metaheuristic group with a link to its algorithm page

### Requirement: Tour quality on TSPLIB benchmarks

The system SHALL run within the `meta` family's 300-second budget on every Tier A instance,
SHALL return a valid tour for every instance, and SHALL reproduce the accepted research gaps
within a small tolerance: `berlin52` 0.00%, `kroA100` +0.18%, `a280` +1.86%, and `dsj1000`
+4.95%.

#### Scenario: Valid on every Tier A instance

- **WHEN** the solver runs on the Tier A corpus within the meta budget
- **THEN** every run returns a valid tour and no run times out

#### Scenario: Measured gaps

- **WHEN** the Tier A benchmark completes
- **THEN** the median gap is within a small tolerance of the accepted research gap for each named instance

#### Scenario: Determinism evidence

- **WHEN** the benchmark records five runs per instance
- **THEN** the five tours are identical and `bench/solvers.json` records the determinism evidence
