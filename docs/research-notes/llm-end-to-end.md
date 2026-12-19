# End-to-end LLM tour generation

Status: declined (minimal note added in the 2026-12 decline audit).
Candidate row: `llm-end-to-end`, state `declined`.

## What was proposed

Ask a large language model to emit a TSP tour directly.

## Decision and reasons

Declined without a prototype. The route is expensive and slow, non-reproducible across model
and provider versions, and weak on TSP quality; it also adds an external model dependency
without a local, deterministic execution path. The decomposition use in ViTSP (a
vision-language model selects subproblems for an exact solver) is the interesting version and
is tracked separately as `vitsp` in [algorithm-candidates.md](../algorithm-candidates.md).

## Revisit condition

Revisit only with a local, reproducible model and measured tour quality against a shipped
baseline, or pursue `vitsp` for the decomposition idea. See the `llm-end-to-end` row in
[algorithm-candidates.md](../algorithm-candidates.md).
