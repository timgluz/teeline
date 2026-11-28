# Proposal

## Why

Guided Local Search (GLS) was accepted by the algorithm-research workshop after a prototype
reached gaps of 0.00% to +4.95% on the Tier A instances, deterministically and inside the
`meta` budget. The `meta` family currently has no deterministic solver: `tabu`, `sa`, `ga`,
`eax`, `gsa`, `pso`, `cs`, `fpa`, and `aco` all use randomness, and the strongest local
solver, `lk`, does too. GLS adds a deterministic, penalty-guided metaheuristic with one
interpretable parameter. That fills a real gap in a learning-oriented project and gives the
`meta` family a reproducible representative.

The evidence and decision are in `docs/research-notes/guided-local-search.md`; the
implementation plan is `docs/research-notes/plans/guided-local-search.md`.

## What Changes

- Add a `guided_local_search` solver (aliases `gls`, `guided-local-search`) that augments the
  true tour cost with edge penalties, runs a penalized 2-opt inner loop, penalizes the
  highest-utility edges, and returns the best tour seen under the true cost.
- Add `GlsOptions` with a fixed `alpha` default of 0.3, plus the standard `epochs` and
  `stagnation_epochs` controls. Expose them through the existing CLI flags (reusing
  `--alpha`) and a `[gls]` TOML table.
- Register the solver in the library dispatch, CLI, HTTP API, WASM bridge, website index,
  benchmark metadata, and the algorithm docs page.
- Record the solver as deterministic in `bench/solvers.json` and publish Tier A benchmark
  results in the `meta` family. The measured target is the accepted research evidence:
  berlin52 0.00%, kroA100 +0.18%, a280 +1.86%, dsj1000 +4.95%, all under the 300 s budget.

No new dependency, no constitution amendment, and no ADR: GLS is a new member of the existing
`meta` family and reuses `two_opt_move`, `two_opt`, and the nearest-neighbour seed.

## Capabilities

### New Capabilities

- `guided-local-search`: a deterministic penalized 2-opt metaheuristic for symmetric TSP,
  covering valid-tour construction, the augmented objective, penalty updates, seeding,
  determinism, options, registration, cross-surface exposure, and Tier A quality.

### Modified Capabilities

None.

## Impact

- Root `teeline` crate: new `src/tsp/guided_local_search.rs`; registration and options in
  `src/tsp/mod.rs`.
- `teeline-cli`: solver help text and option plumbing.
- `teeline-api`: solver registry.
- `teeline-wasm`: solver list and option plumbing.
- `teeline-web`: `solver-index.ts`, `SOLVER_GROUPS`, and the algorithm page.
- `bench/solvers.json` and the Tier A benchmark run.
- `docs/algorithms/guided-local-search.md`, `README.md`, and `docs/wasm.md`.
