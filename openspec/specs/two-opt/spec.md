# two-opt Specification

## Purpose

Defines the cyclic 2-opt local-search contract: which moves the solver searches, what
"local optimum" means in full-scan and candidate-list modes, and the determinism and
degenerate-input guarantees.

## Requirements

### Requirement: Closing-edge move is searched

The 2-opt solver SHALL consider the move that cuts the closing edge `(tour[n-1], tour[0])`
and an interior edge `(tour[i], tour[i+1])` in every improvement pass, in both candidate-list
and full-scan modes. `tour[0]` remains the fixed cut marker; the closing edge and `tour[n-1]`
MUST be able to change.

#### Scenario: A far closing edge is improved

- **WHEN** the starting tour contains an improving 2-opt move that cuts the closing edge and
  no interior move improves the tour
- **THEN** the solver applies the closing-edge move and returns a shorter tour

#### Scenario: The last city can change

- **WHEN** the shortest improving move cuts the closing edge
- **THEN** the last city of the returned tour differs from the starting tour, and the closing
  edge differs

#### Scenario: The last valid move is considered

- **WHEN** the only improving move is `(i, j) = (n - 3, n - 1)`
- **THEN** the solver applies it

### Requirement: Full-scan mode returns a 2-opt local optimum

When the solver uses the full scan, the returned tour SHALL have no 2-opt move, including a
closing-edge move, whose exact delta is below the solver's acceptance tolerance of `-1e-6`.

#### Scenario: Brute-force oracle

- **WHEN** the solver converges from a fixed tour on a small instance
- **THEN** enumerating every pair `(i, j)` with `0 <= i < j < n` finds no move with a delta
  below `-1e-6`, excluding the whole-tour reversal `(0, n - 1)`

### Requirement: Candidate-list mode sweeps the closing edge

In candidate-list mode the solver SHALL evaluate the closing-edge move for every valid `i`,
even when the endpoint city is absent from the candidate list. Other non-candidate moves MAY
remain pruned.

#### Scenario: Closing edge outside the candidate list

- **WHEN** the improving closing-edge endpoint is not in the candidate list of either removed
  edge
- **THEN** the solver still applies the closing-edge move

#### Scenario: Whole-tour reversal is skipped

- **WHEN** the only candidate pair is `(0, n - 1)`
- **THEN** the solver does not apply the whole-tour reversal and returns a valid tour

### Requirement: Two-opt remains deterministic and valid

The solver SHALL return a valid permutation with a finite cost, and the same inputs and
options SHALL produce the same route on every run.

#### Scenario: Deterministic repeat

- **WHEN** the solver runs twice with the same problem and options
- **THEN** both runs return the same route and total

#### Scenario: Degenerate inputs

- **WHEN** the problem has 0, 1, 2, or 3 cities
- **THEN** the solver returns without panicking and produces a valid tour for the cities
  present

### Requirement: Public solver surface is unchanged

The solver id, aliases, options, dispatch path, and pipeline seeding SHALL remain unchanged;
only the searched move set and the resulting tours change.

#### Scenario: Existing commands still resolve

- **WHEN** a user runs `teeline solve 2opt` or `teeline solve two_opt`
- **THEN** the same solver is selected with the same options and aliases
