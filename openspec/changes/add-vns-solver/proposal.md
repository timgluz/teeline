# Proposal

## Why

Variable Neighborhood Search was accepted by the algorithm-research workshop for issue #842
after a prototype showed that escalating shake radii beat an always-double-bridge control on
every measured instance, and that the resulting GVNS ties `lk` and `gls` up to n = 280 and
beats both on dsj1000 quality. The `meta` family already carries `2opt` polish, `tabu`, and
`gls`, but no solver in it varies the perturbation radius: the shake schedule is the reusable
idea this project does not yet teach.

The evidence and decision are in `docs/research-notes/vns.md`; the implementation plan is
`docs/research-notes/plans/vns.md`.

## What Changes

- Add a `variable_neighborhood_search` solver (aliases `vns`, `variable-neighborhood-search`)
  that runs a VND over candidate-list 2-opt and or-opt, shakes with k = 1..3 segment reversals
  and a double-bridge at k = 4, resets k on strict improvement, and returns the best tour.
- Write the 2-opt and or-opt kernels in place on dense positions so the shake loop does not
  rebuild candidate lists or route positions per iteration. The 2-opt move set matches
  `two_opt` and cuts the closing edge `(tour[n-1], tour[0])`; the or-opt kernel closes the
  remaining gap by relocating segments that straddle position 0.
- Add `VnsOptions` with `epochs` (default 2000), `stagnation_epochs` (default 0, where `0`
  disables the plateau stop), `n_nearest` (default 16, used as configured without a minimum
  floor), and an
  optional `seed`. Expose all four through the CLI and the `[vns]` TOML table; expose the
  numeric fields through the API. The WASM bridge uses the defaults in v1.
- Reject `plateau_epochs` in `[vns]` instead of accepting a silent no-op, and make the CLI
  parser build from `VnsOptions::default()` so it does not inherit the `lk` `n_nearest = 3`
  bug.
- Register the solver in the library dispatch, CLI, HTTP API, WASM bridge, website index,
  benchmark metadata, and the algorithm docs page.
- Publish Tier A benchmark results in the `meta` family and record the measured determinism
  evidence under `--seed`. `deterministic` stays `false` because the default is unseeded.

No new dependency, no constitution amendment, and no ADR. GVNS reuses `two_opt_move`,
`candidate_list`, and the `pub(crate)` `lin_kernighan::double_bridge`, and adds no new
algorithmic primitive to the repository.

## Capabilities

### New Capabilities

- `variable-neighborhood-search`: an escalating-shake GVNS metaheuristic for symmetric TSP,
  covering valid-tour construction, the VND kernels and their cyclic move sets, the shake
  schedule and acceptance rule, seeding, seeded determinism, options and validation,
  registration, cross-surface exposure, and Tier A quality.

### Modified Capabilities

None.

## Impact

- Root `teeline` crate: new `src/tsp/vns.rs`; registration, options, and seeding behaviour in
  `src/tsp/mod.rs`; `src/config.rs` gains the `[vns]` table and the stage-ownership guard.
- `teeline-cli`: the `CliArgsProvider` arm and the warm-started solver list.
- `teeline-api`: `VnsConfig`, `SolverConfigs.vns`, `make_app_options`, and the OpenAPI schema.
- `teeline-wasm`: the `build_opts` arm, `params_for_solver`, `recommendation_for`, the
  algorithm count, and the version bump.
- `teeline-web`: `SOLVER_META` and `SOLVER_GROUPS` in `nav-data.ts`.
- `bench/solvers.json` and the Tier A `meta` benchmark run.
- `docs/algorithms/variable-neighborhood-search.md`, `README.md`, `docs/wasm.md`, and the
  `docs/patterns.md` seeding table.
