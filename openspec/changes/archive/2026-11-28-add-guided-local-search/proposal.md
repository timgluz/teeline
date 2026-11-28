# Proposal

## Why

Guided Local Search (GLS) was accepted by the algorithm-research workshop after a prototype
reached gaps of 0.00% to +4.95% on the Tier A instances, deterministically and inside the
`meta` budget. The `meta` family already has one deterministic member, `popmusic`, but that is
a decomposition template. GLS would be the first deterministic penalty-guided trajectory
metaheuristic: it escapes 2-opt local optima with an edge-penalty field, uses one
interpretable parameter (`alpha`), and returns a reproducible tour. That fits the project's
learning-oriented goal.

The evidence and decision are in `docs/research-notes/guided-local-search.md`; the
implementation plan is `docs/research-notes/plans/guided-local-search.md`.

## What Changes

- Add a `guided_local_search` solver (aliases `gls`, `guided-local-search`) that augments the
  true tour cost with edge penalties, runs a penalized 2-opt inner loop, penalizes the
  highest-utility edges, and returns the best tour seen under the true cost.
- Add `GlsOptions` with `alpha` (default 0.3, accepted range `(0, 1]`) and the standard
  `epochs` (default 1000) and `stagnation_epochs` (default 200) controls. Expose `alpha`
  through the CLI, the `[gls]` TOML table, and the API request model. The WASM bridge uses the
  solver defaults in v1, following POPMUSIC's no-parameters start.
- Add a configurable `max_cities` guard (default 2,000, no upper bound) so the O(n²) penalty
  array is not allocated on an instance larger than the user asked for.
- Register the solver in the library dispatch, CLI, HTTP API, WASM bridge, website index,
  benchmark metadata, and the algorithm docs page.
- Record the solver as deterministic in `bench/solvers.json` only after measuring five
  identical runs, and publish Tier A benchmark results in the `meta` family. The measured
  target is the accepted research evidence: berlin52 0.00%, kroA100 +0.18%, a280 +1.86%,
  dsj1000 +4.95%, with every named gap within one percentage point of those figures and every
  Tier A gap at or below 10%.

No new dependency, no constitution amendment, and no ADR: GLS is a new member of the existing
`meta` family and reuses `two_opt_move`, `two_opt`, and the nearest-neighbour seed.

## Capabilities

### New Capabilities

- `guided-local-search`: a deterministic penalized 2-opt metaheuristic for symmetric TSP,
  covering valid-tour construction, the augmented objective, penalty updates, seeding,
  determinism, options, the instance-size guard, registration, cross-surface exposure, and
  Tier A quality.

### Modified Capabilities

None.

## Impact

- Root `teeline` crate: new `src/tsp/guided_local_search.rs`; registration, options, and the
  size guard in `src/tsp/mod.rs`.
- `src/config.rs`: the `[gls]` TOML table and the stage-ownership guard.
- `teeline-cli`: the `CliArgsProvider` arm, the `--alpha` help text, and the solve help.
- `teeline-api`: `GlsConfig`, `SolverConfigs.gls`, `make_app_options`, and the OpenAPI schema.
- `teeline-wasm`: a GLS `build_opts` arm using the defaults, the algorithm count, and the
  version bump.
- `teeline-web`: `SOLVER_META` and `SOLVER_GROUPS` in `nav-data.ts`, plus the algorithm page.
- `bench/solvers.json` and the Tier A benchmark run.
- `docs/algorithms/guided-local-search.md`, `README.md`, and `docs/wasm.md`.
