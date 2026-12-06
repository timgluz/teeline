# tabu-search Specification

## Purpose

A 2-opt tabu search for symmetric TSP that escapes local optima with short-term edge memory,
uses a stagnation plateau as its primary stop, and returns the best tour seen under the true
cost within a wall-clock budget.

## Requirements

### Requirement: Valid tour construction

The solver SHALL return a complete tour visiting every city exactly once, and its reported cost
SHALL equal the tour length recomputed from the problem's distance source.

#### Scenario: Valid result

- **WHEN** the solver is called on a valid symmetric TSP problem
- **THEN** the returned route contains every city exactly once and its total equals the recomputed length

### Requirement: 2-opt best-improvement neighbourhood

In full-scan mode, each iteration SHALL examine every 2-opt reversal move `(i, j)` with
`i < j` over the current tour and SHALL select the admissible move with the smallest delta, even
when that delta is positive. Equal-best moves SHALL be broken at random.

#### Scenario: Worsening move is accepted

- **WHEN** no admissible move improves the current tour
- **THEN** the solver applies the best admissible worsening move and continues

#### Scenario: Equal-best tie

- **WHEN** two or more admissible moves have the same smallest delta
- **THEN** the solver chooses one of them at random

#### Scenario: No 2-opt move exists

- **WHEN** the instance has three or fewer cities
- **THEN** the solver returns the starting tour without attempting a reversal move

### Requirement: Edge tabu memory and tenure

The solver SHALL key the two edges removed by each accepted move by the unordered pair of dense
city indices, SHALL treat a candidate as tabu when either of its added edges is in the list, and
SHALL expire entries after a tenure of about `0.2n` to `0.3n` iterations, randomized and
periodically redrawn during the run.

#### Scenario: Re-adding a removed edge is tabu

- **WHEN** a candidate 2-opt move would re-add an edge that is still in the tabu list
- **THEN** the move is not admissible unless aspiration overrides it

#### Scenario: Tenure expires

- **WHEN** an edge has been in the list for longer than the run's tenure
- **THEN** it no longer makes a move tabu

### Requirement: Aspiration

The solver SHALL allow a tabu move when the resulting tour is shorter than the best tour seen so
far by more than a fixed relative floating-point tolerance.

#### Scenario: Aspiration allows a tabu move

- **WHEN** the best admissible move is tabu but produces a new global best
- **THEN** the solver applies it and updates the best tour

### Requirement: Best-tour tracking

The solver SHALL track the best tour seen under the true tour cost and SHALL return that tour,
not the current tour. The search cost SHALL be kept as `f64`, and a tour SHALL replace the best
only when it improves by more than the fixed relative tolerance.

#### Scenario: Return best not current

- **WHEN** the search ends on a tour worse than an earlier one
- **THEN** the solver returns the earlier best tour

#### Scenario: Noise does not reset the plateau

- **WHEN** a candidate improves the best by less than the floating-point tolerance
- **THEN** it is not counted as a new best and does not reset the stagnation counter

### Requirement: Seeding and pipeline composition

The solver SHALL start from a supplied warm-start tour and, when none is supplied, from the
problem's city order. The CLI SHALL auto-expand a standalone run to `pipeline(nn, tabu_search)`.

#### Scenario: Warm start

- **WHEN** an initial tour is supplied
- **THEN** the search starts from that tour

#### Scenario: Standalone expansion

- **WHEN** the CLI runs `tabu_search` without a pipeline
- **THEN** it runs `pipeline(nn, tabu_search)`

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

### Requirement: Stagnation stop

The solver SHALL stop when the best tour has not improved for `stagnation_epochs` consecutive
iterations.

#### Scenario: Plateau reached

- **WHEN** `stagnation_epochs` is set and the best tour does not improve for that many iterations
- **THEN** the solver stops and returns the best tour

### Requirement: Deadline stop

The solver SHALL stop when `max_seconds` have elapsed since the start of the solve and SHALL
return the best tour found so far. A `max_seconds` of 0 SHALL disable the deadline.

#### Scenario: Deadline reached

- **WHEN** the elapsed time reaches `max_seconds`
- **THEN** the solver stops at the next deadline check and returns the best tour

#### Scenario: Deadline disabled

- **WHEN** `max_seconds` is 0 and another stop is enabled
- **THEN** the solver does not use the wall clock

### Requirement: Optional epoch cap

The solver SHALL stop at the `epochs` cap when `epochs` is positive, and SHALL apply no total
iteration cap when `epochs` is 0.

#### Scenario: Cap set

- **WHEN** `epochs` is positive and the cap is reached
- **THEN** the solver returns the best tour found

#### Scenario: Cap disabled

- **WHEN** `epochs` is 0
- **THEN** the solver continues until the plateau or the deadline stops it

### Requirement: Large-instance fallback without a city cap

The solver SHALL NOT reject an instance because of its city count. It SHALL use the full 2-opt
scan and a dense distance cache while `n * n * 12` bytes fit the surface budget (256 MB for the
CLI and benchmark, 64 MB for a deadline of 30 seconds or less), and above that SHALL use a
bounded sample of 256 random 2-opt moves per iteration without allocating the dense cache.

#### Scenario: Large instance still runs

- **WHEN** the instance exceeds the dense-cache memory budget
- **THEN** the solver uses the bounded sample and returns a valid tour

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

### Requirement: Solver registration and aliases

The system SHALL register the solver as `tabu_search` with alias `tabu`, SHALL classify it in
the `meta` family, SHALL advertise it with options, and SHALL keep its existing dispatch path.

#### Scenario: Alias resolves

- **WHEN** a caller requests solver `tabu`
- **THEN** it resolves to `tabu_search`

### Requirement: Cross-surface exposure

The system SHALL expose the solver through the CLI, the HTTP API, the WASM bridge, the Qt GUI,
and the website algorithm index. It SHALL expose `max_seconds` through the CLI, the `[tabu]`
TOML table, and the API.

#### Scenario: CLI and TOML expose the budget

- **WHEN** a caller sets `max_seconds` on the CLI or in `[tabu]`
- **THEN** the value reaches `TabuOptions`

#### Scenario: API caps the budget

- **WHEN** the API maps a tabu request, including a request with no `configs`
- **THEN** an omitted `max_seconds` becomes 10 seconds, a value above 30 seconds is rejected, and 0 is rejected

#### Scenario: WASM has a bounded budget

- **WHEN** the WASM bridge runs tabu
- **THEN** it uses a 5-second deadline, not the 280-second benchmark default

#### Scenario: Qt keeps the GUI options

- **WHEN** the Qt GUI runs tabu with `epochs` or `max_seconds` set
- **THEN** those values reach `TabuOptions` instead of being dropped

### Requirement: Tour quality on Tier A

The solver SHALL finish inside the 300-second `meta` budget on every Tier A instance, SHALL
return a valid tour, SHALL be no worse than plain `2opt` on every instance, and SHALL reach a
single-digit gap on the seven large instances.

#### Scenario: Matches or beats the 2-opt baseline

- **WHEN** Tier A is measured with the default budget
- **THEN** every tabu median gap is at or below the corresponding `2opt` median gap

#### Scenario: Single digits on the seven large instances

- **WHEN** the instance is berlin52, eil76, kroA100, gr120, ch150, a280, or dsj1000
- **THEN** the published median gap is below 10%

#### Scenario: No quality regression

- **WHEN** the new Tier A medians are compared with the pre-change tabu medians
- **THEN** no instance is worse by more than 0.1 percentage points and each of the seven large instances improves by at least 5 percentage points

#### Scenario: No harness timeout

- **WHEN** any Tier A run is measured with five runs per instance
- **THEN** every run completes inside 300 seconds with a valid tour and an `ok` status

### Requirement: Resource regression envelope

The solver SHALL keep every Tier A run below the 300-second harness limit and SHALL keep peak
RSS at or below 512 MB per run and at most 256 MB above the pre-change baseline for that
instance. Within those limits, wall time and memory may increase over the baseline.

#### Scenario: CPU regression is bounded

- **WHEN** a Tier A run uses more wall time than the pre-change tabu run
- **THEN** it still completes before 300 seconds

#### Scenario: Memory regression is bounded

- **WHEN** a Tier A run uses more peak RSS than the pre-change tabu run
- **THEN** its peak RSS is at most 512 MB and at most 256 MB above the baseline for that instance
