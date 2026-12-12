# Proposal

## Why

The algorithm-research workshop accepted the successor form of softassign/Sinkhorn as a new
`relaxation` family solver. The catalogue teaches no continuous relaxation of the permutation
matrix: every existing solver works on tours, edges, or populations. The accepted form is valid,
deterministic, dependency-free, beats `nn` on all four core instances, and finishes `dsj1000` in
8.5 s. It is education-oriented and is the weakest non-`nn` solver in the catalogue, and the
accepted conditions say the docs must state that plainly.

The evidence and decision are in `docs/research-notes/softassign-sinkhorn.md`; the implementation
plan is `docs/research-notes/plans/softassign-sinkhorn.md`.

## What Changes

- Add a `softassign` solver with aliases `sinkhorn` and `soft-assign`, implemented in
  `src/tsp/softassign.rs`: build a dense `f32` cost matrix with self-loops excluded from the
  normalization,
  anneal Sinkhorn potentials in log space, round the relaxation with an exact Hungarian
  assignment, and patch the resulting cycle cover into one tour with greedy successor swaps.
- Add a shared `pub(crate)` Hungarian implementation in `src/tsp/assignment.rs`.
- Add `SoftassignOptions` with `tau_steps` (default 20) and `sinkhorn_sweeps` (default 16),
  exposed through the CLI, a `[softassign]` TOML table, and the API config. Reject zero values.
- Reject problems above `SOFTASSIGN_MAX_CITIES = 4096` before solving, with a message that names
  the 64 MiB dense matrix.
- Register the solver in every dispatch point and expose it through the CLI, API, WASM bridge,
  website algorithm index, benchmark metadata, and repository documentation.
- Write ADR-015, which establishes the `relaxation` family and fixes its acceptance bar at
  "valid, deterministic, beats `nn` on at least three of four core instances, inside the 5%-35%
  band, inside the 300 s family budget".
- Add the `relaxation` family to the benchmark taxonomy and Tier A matrix with a 300 s budget,
  and publish Tier A results for the new solver.
- Ship the algorithm page with the education disclaimer, the measured gaps, and the patcher
  limitation.

The position-encoded formulation stays declined. The solver ships no 2-opt polish and no
randomness, so it takes no seed. An interactive explainer is a separate workflow and is not part
of this change.

## Capabilities

### New Capabilities

- `softassign`: the successor-form softassign/Sinkhorn relaxation solver, covering valid-tour
  construction, the dense cost matrix and self-loop exclusion, annealed Sinkhorn normalization,
  exact rounding and subtour patching, deterministic output, options and validation, the size
  cap, registration and cross-surface exposure, and Tier A quality.

### Modified Capabilities

None.

## Impact

- Root `teeline` crate: new `src/tsp/softassign.rs` and `src/tsp/assignment.rs`; registration,
  options, preflight, and dispatch in `src/tsp/mod.rs`; `[softassign]` in `src/config.rs`.
- `teeline-cli`: the option provider and validation path.
- `teeline-api`: `SoftassignConfig`, `SolverConfigs.softassign`, `make_app_options`, and the
  OpenAPI schema.
- `teeline-wasm`: the `build_opts` arm, algorithm metadata and category, parameter list,
  recommendation text, and the algorithm count.
- `teeline-web`: `SOLVER_META`, `SOLVER_GROUPS`, the `SolverFamily` type, the algorithms index
  copy, and the solver-index test mapping.
- Benchmarks: `bench/solvers.json`, `bench/budgets.json`, `bench/matrix/tier-a.toml`, and the
  published Tier A shard.
- Docs: new `docs/algorithms/softassign.md`, `README.md`, `docs/wasm.md`, `docs/patterns.md`,
  `docs/algorithm-candidates.md`, and `docs/adr/015-relaxation-family.md`.
- No new dependency, no constitution amendment, and no existing solver changes.
