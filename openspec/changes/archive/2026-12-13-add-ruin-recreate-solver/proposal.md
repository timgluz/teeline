# Proposal

## Why

The algorithm-research workshop accepted `sisr-tsp` on 2026-12-13 (research PR #919). The
catalogue has no ruin-and-recreate solver, and the prototype showed that one-route string
ruin and recreate clears the `or_opt`/`popmusic` floor on all four core instances without a
final 2-opt pass. It also beat the random-removal and greedy-accept controls on all four. It
is a teaching-tier `meta` solver: `vns`, `gls`, and `eax` dominate it on symmetric TSP. It
earns its slot by teaching a move grammar no shipped solver has.

The evidence and decision are in `docs/research-notes/sisr-tsp.md`. The implementation plan,
which this change follows without relitigating, is `docs/research-notes/plans/sisr-tsp.md`.

## What Changes

- Add a `ruin_recreate` solver (aliases `ruin-recreate`, `rr`; display name "String Ruin and
  Recreate"; benchmark family `meta`). Each iteration removes one contiguous wrapping string
  of `1..=min(10, n - 3)` cities, shuffles the removed cities, and reinserts each at its
  cheapest edge with a 1% per-edge blink and an unblinked fallback. It accepts the candidate
  under exponentially cooled simulated annealing with `T0 = 0.2 * seed_cost / n` and
  `Tf = 0.002 * seed_cost / n`, and returns the best tour seen.
- Start from the pipeline's tour when one is supplied, otherwise from a deterministic `nn`
  tour. An invalid supplied tour falls back to `nn` with a warning. The CLI auto-expands a
  standalone run to `pipeline(nn, ruin_recreate)`.
- Use a full O(n) cheapest-insertion scan through the problem's `DistanceSource` in this
  version. No candidate list, no dense `n * n` matrix, and no size guard.
- Add `RuinRecreateOptions { heuristic: HeuristicOptions }` that reads only `epochs`
  (default 300,000, `0` rejected), `seed`, and `verbose`. String length, blink rate, and both
  temperature factors are fixed constants, not options. The `[ruin_recreate]` TOML table
  rejects `stagnation_epochs`, `plateau_epochs`, and `n_nearest`, and the stop is the
  iteration count only. There is no wall-clock stop.
- Register the solver at every point the `vns` registration touched: the library dispatch,
  config, CLI, HTTP API, WASM bridge, website navigation, benchmark metadata, README, the
  WASM docs, the pipeline-seeding table, and a new algorithm page
  `docs/algorithms/ruin-recreate.md` at version `1.0.0` with a changelog row.
- Run the accepted plan gates before the Tier A publish: the five-seed equal-budget and
  time-matched rerun against `or_opt` and `popmusic`, the `gamma = 0` blink ablation, and the
  seeded determinism evidence. Then publish the Tier A `meta` shard.

No new dependency, no constitution amendment, and no ADR. The solver reuses
`nearest_neighbor::solve`, `rng::seeded_rng`, `validate_tour`, and the `DistanceSource`
position mapping, and adds the ruin-and-recreate move as its only new algorithmic primitive.

Out of scope: split-string or two-string removal (`B2`), full multi-route SISR, fleet
minimization, ALNS, adaptive operator weights, a candidate-list insertion, a final 2-opt
polish, a blink or string-length option, and the explainer (a separate PR after the Tier A
publish).

## Capabilities

### New Capabilities

- `ruin-and-recreate`: a one-route string ruin and recreate metaheuristic for symmetric TSP.
  It covers valid-tour construction, the string ruin, the blinked cheapest insertion, the
  annealing acceptance and cooling, termination, seeding and pipeline composition, seeded
  determinism, degenerate inputs, options and validation, registration, cross-surface
  exposure, documentation claims, and the benchmark gates.

### Modified Capabilities

None. The solver falls under the existing `rng-seeding` requirements (one seeded generator,
iteration-bounded bit-identity, entropy when unset) without changing them.

## Impact

- Root `teeline` crate: new `src/tsp/ruin_recreate.rs`. `src/tsp/mod.rs` gets the variant,
  `FromStr`, `variants()`, `all_meta()`, `SOLVER_LIST` (29 to 30), `solve_with_context`,
  `auto_expand_with_nn`, `AppOptions`, and `RuinRecreateOptions`. `src/config.rs` gets the
  `[ruin_recreate]` table and stage guards.
- `teeline-cli`: the `CliArgsProvider` arm and the warm-started solver list. No new flag.
- `teeline-api`: `RuinRecreateConfig`, `SolverConfigs.ruin_recreate`, `make_app_options`, the
  `AppOptions` literal, and the OpenAPI schema.
- `teeline-wasm`: `build_opts`, `params_for_solver`, `recommendation_for`, the algorithm count
  (29 to 30), a component test, and a version bump. No WIT change.
- `teeline-web`: `SOLVER_META` and `SOLVER_GROUPS` in `nav-data.ts`.
- `bench/solvers.json` and the Tier A `meta` run. Registration touches `src/tsp/mod.rs`, so the
  publish needs the recorded new-solver mixed-tree exception.
- Docs: `docs/algorithms/ruin-recreate.md`, `README.md`, `docs/wasm.md`, `docs/patterns.md`.
  After merge, `docs/research-notes/sisr-tsp.md` and `docs/algorithm-candidates.md`.
