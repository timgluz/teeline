# Proposal

## Why

`two_opt` never considers the 2-opt move that cuts the closing edge
`(tour[n-1], tour[0])`. The loops set `n_indices = cities.len() - 1`, so the largest
`j` is `n - 2`; the last valid `i` (`n - 3`) is also skipped. `tour[0]` is the
deliberate cut marker, but `tour[n-1]` and the closing edge are frozen too. The solver
therefore returns a tour that is not a 2-opt local optimum. The frozen edge is usually
the nearest-neighbour tour's longest return edge: berlin52 666 against an average edge
of 158, kroA100 1,511 against 228, a280 102 against 10.

The dynasearch research measured the missing move: a corrected single-move 2-opt
gains 4.28% on berlin52, 3.86% on kroA100, 1.50% on a280, 4.32% on dsj1000, and
9.54% on gr120 (the last also includes the EXPLICIT first-to-best change). The
2-opt page promises a local optimum, the web explainer already includes the move,
and `guided_local_search` already works around the omission on purpose. No test
catches it because the small fixtures pass with the closing edge fixed.

This is a bug fix in an existing solver, not a new algorithm. It changes observable
output quality and requires a benchmark rebaseline.

## What Changes

- **BREAKING** Include the closing-edge 2-opt move in both the candidate-list and
  full-scan paths. Fix the `i` and `j` loop bounds, and always evaluate the
  closing-edge move in candidate-list mode so pruning cannot skip it. The cut marker
  `tour[0]` stays fixed; the last city and the closing edge become movable.
- Keep the existing `-1e-6` acceptance tolerance. "Local optimum" in the spec means no
  move with a delta below that tolerance, not no move below zero.
- Add a failing-test-first regression suite: a far-closing-edge fixture, the
  `i = n - 3` / `j = n - 1` boundary, an endpoint-change check, and a brute-force
  oracle that asserts no improving 2-opt move remains.
- Audit every 2-opt-like loop in the repo: `two_opt`, `tabu_search`,
  `memetic_eax`, `lin_kernighan`, `or_opt`, `simulated_annealing`, and the
  polish calls in `particle_swarm`, `gravitational_search`,
  `flower_pollination`, and `guided_local_search`. Fix only `two_opt`; record any
  other defect as a separate issue.
- Rebaseline the `2opt` rows and the direct `pipeline(nn,2opt)` and preset runs.
  Update `bench/solvers.json`, the 2-opt page version and changelog, and any
  benchmark notes that quote the old numbers.
- Keep the solver id, aliases, options, and public surface. No new dependency.

## Capabilities

### New Capabilities

- `two-opt`: the cyclic 2-opt local-search contract. It owns the closing-edge move,
  the candidate-list closing-edge sweep, the full-scan local-optimum guarantee,
  determinism, and degenerate input behavior.

### Modified Capabilities

None. The change is a defect fix inside the `two-opt` behavior; no other capability's
requirements change.

## Impact

- `src/tsp/two_opt.rs` and its tests.
- A new integration test file, likely `tests/two_opt_closing_edge.rs`.
- `bench/solvers.json`, the Tier A `2opt` row, the distance tiers, and the published
  benchmark shards.
- `docs/algorithms/two-opt.md`: version bump, changelog row, and a precise statement
  of what the candidate-list mode guarantees.
- `docs/benchmarks.md` if it still quotes the old `2opt` figures.
- `pipeline` presets `fast` and `classic`, and the polish steps in `particle_swarm`,
  `gravitational_search`, `flower_pollination`, and `guided_local_search` will
  produce different tours because they call `two_opt::solve`.
- No API shape change, no new dependency, no new `Solvers` variant.
