# Concorde

Status: declined (minimal note added in the 2026-12 decline audit).
Candidate row: `concorde`, state `declined`.

## What was proposed

Use Concorde, the branch-and-cut reference TSP solver, as an exact solver in Teeline.

## Decision and reasons

Declined on external dependency and distribution constraints. Concorde is external C code, not
pure Rust, and its license and distribution terms do not fit the root `teeline` library or the
WASM surface. The exact family is already served inside `EXACT_MAX_CITIES = 24` by `bhk` and
`branch_bound`.

## Revisit condition

Revisit only if an ADR changes the pure-Rust and dependency policy to allow an external
branch-and-cut solver and its license terms. See the `concorde` row in
[algorithm-candidates.md](../algorithm-candidates.md).
