# A* with a 1-tree bound

Status: declined (2026-11; minimal note added in the 2026-12 decline audit).
Candidate row: `astar-1tree`, state `declined`.

## What was proposed

A*/best-first branch and bound over edge decisions with a Held-Karp Lagrangian 1-tree bound
(Held and Karp 1970; Volgenant and Jonker 1982; Valenzuela and Jones 1997).

## Decision and reasons

Declined analytically; no prototype was built. Per-node subgradient tuning and brittle
forced-edge handling conflict with the repo's zero-tuning exact solvers, and the 14-17 city
exact benchmark (`EXACT_MAX_CITIES = 24`) would not show the method's advantage. The exact slot
is already covered by `bhk` (subset DP) and `branch_bound` (`O(n)`-memory search), and the
1-tree insight is tracked separately as `held-karp-bound` for possible use as a benchmark gap
metric.

The sibling `ida-star` study also pruned a Held-Karp subgradient 1-tree bound because it
duplicates this candidate and breaks the zero-tuning premise
([ida-star.md](ida-star.md), branch B2).

## Revisit condition

Revisit only if a zero-tuning 1-tree bound beats `branch_bound` at comparable per-node cost
inside `EXACT_MAX_CITIES = 24`, or if another candidate needs the 1-tree bound as a diagnostic
metric. See the `astar-1tree` row in
[algorithm-candidates.md](../algorithm-candidates.md).
