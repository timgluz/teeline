# Proposal

## Why

PSO, GSA, FPA, and GLS silently run a final full 2-opt pass over their best tour. That is a
useful default, but it makes a pipeline stage opaque: `pipeline(nn, pso)` returns a
2-opt-polished tour, not the raw swarm result, and `pipeline(nn, pso, 2opt)` cannot show which
stage produced which improvement. A user who wants to measure or compose the metaheuristic
honestly has no way to turn the internal polish off.

User story: "As a user, I would like to disable 2-opt polishing, so I could have more honest
solver pipelines without unexpected polish between stages."

## What Changes

- Add `polish: bool` to `HeuristicOptions`, default `true`.
- Add the shared CLI flag `--no-polish`; TOML `polish = false`; and the API config field. The
  flag is an opt-out; the default remains polished.
- PSO, GSA, FPA, and GLS honor `polish`. When it is false they skip the final `two_opt::solve`
  call and return the pre-polish best tour with the same progress messages.
- Do not change `memetic_eax`'s internal 2-opt polish: that pass is part of the algorithm, not a
  final stage. `two_opt` itself ignores the flag. Other solvers ignore it; the docs say so.
- Keep default behavior and existing benchmark results unchanged.
- Document the flag on the PSO, GSA, FPA, and GLS pages, and in the pipeline docs, including the
  explicit-`2opt`-stage alternative.
- Add tests for CLI, TOML, and API parsing; a no-polish result for each affected solver; the
  default-true behavior; and a pipeline composition case.

## Capabilities

### New Capabilities

- `solver-polish`: the user-facing toggle that controls the final 2-opt polish in the four
  metaheuristics, including the default, the option surface, and pipeline composition.

### Modified Capabilities

None. The change adds an option to existing solver behavior; no other capability's requirements
change.

## Impact

- `src/tsp/mod.rs` (`HeuristicOptions`, CLI/TOML parsing, dispatch) and the four solver modules.
- `teeline-cli` common flags and the pipeline/config loader.
- `teeline-api` config mapping; `teeline-wasm` keeps the default-true behavior in v1.
- `docs/algorithms/particle-swarm.md`, `gravitational-search.md`, `flower-pollination.md`, and
  `guided-local-search.md`, plus the pipeline documentation.
- New unit and integration tests; no benchmark rebaseline because the default is unchanged.
- No new dependency and no new `Solvers` variant.
