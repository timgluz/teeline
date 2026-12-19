# LKH-3

Status: declined (minimal note added in the 2026-12 decline audit).
Candidate row: `lkh-3`, state `declined`.

## What was proposed

Use LKH-3, the reference Lin-Kernighan-Helsgaun implementation, as Teeline's local-search
solver.

## Decision and reasons

Declined on external dependency and license constraints. LKH-3 is external C code with its own
license terms and does not meet the current pure-Rust policy. The repo already ships `lk` as
its pure-Rust Lin-Kernighan variant; LKH-3 can remain a comparison reference in research notes
without becoming a `Solvers` variant.

## Revisit condition

Revisit only if an ADR allows the external C dependency and its license terms, or if a
pure-Rust LKH-compatible subset is proposed inside `lk`. See the `lkh-3` row in
[algorithm-candidates.md](../algorithm-candidates.md).
