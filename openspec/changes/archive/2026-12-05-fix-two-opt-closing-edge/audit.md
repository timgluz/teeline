# 2-opt loop audit (pre-fix)

Scope: every loop that removes two tour edges and reverses a segment, plus every solver that
calls `two_opt::solve`. This audit is read-only and was completed before the production fix.

| Site | Move set | Closing edge? | Verdict |
| --- | --- | --- | --- |
| `src/tsp/two_opt.rs` `best_improvement_passes` | candidate-list best improvement, `j >= n_indices` skip | no | **defect**: `j = n - 1` and the last valid `i = n - 3` are skipped |
| `src/tsp/two_opt.rs` `first_improvement_passes` | full-scan first improvement, `(i + 2)..n_indices` | no | **defect**: same bound bug on EXPLICIT inputs |
| `src/tsp/tabu_search.rs` `select_best` / `select_sampled` | full and sampled 2-opt, `(i + 2)..n` | yes | no defect; only `(0, n - 1)` is excluded |
| `src/tsp/memetic_eax.rs` `best_2opt_move` | candidate-list 2-opt, `j` from candidate positions | yes | no defect; only `(0, n - 1)` is excluded |
| `src/tsp/lin_kernighan.rs` `find_lk_chain` / `apply_2opt_at` | cyclic `next`/`prev` chain search | yes | no defect; the tour is linked cyclically and `(j + 1) % n` is used |
| `src/tsp/or_opt.rs` `find_best_move` | or-opt segment relocation | closing edge movable; wrapping **segments** skipped | separate documented move-set exclusion, not the closing-edge defect |
| `src/tsp/cuckoo_search.rs` `two_opt_perturb` | random 2-opt, `i in 0..n - 1`, `j in i + 1..n` | yes | no defect; `j = n - 1` is reachable |
| `src/tsp/simulated_annealing.rs`, `src/tsp/stochastic_hill.rs` | random neighbourhood moves | not this loop | no defect; no frozen two-edge loop |
| `src/tsp/particle_swarm.rs`, `src/tsp/gravitational_search.rs`, `src/tsp/flower_pollination.rs`, `src/tsp/guided_local_search.rs` | polish via `two_opt::solve` | inherits | inherits the fix; no separate loop except GLS's penalized 2-opt, which already handles the closing edge |
| `src/tsp/genetic_algorithm.rs`, `src/tsp/fourier.rs`, `src/tsp/som.rs` | mutation / construction / SOM | not this loop | no defect |
| `src/tsp/space_filling_curve.rs`, `src/tsp/popmusic.rs`, exact solvers | no 2-opt loop | n/a | no defect |
| CLI presets `fast`, `classic` | `Solvers::TwoOpt` stage | inherits | inherits the fix |

## Findings

- `two_opt` is the only site with the frozen closing edge. The candidate-list and full-scan
  paths are the same defect in two loop bounds.
- `tabu_search`, `memetic_eax`, `lin_kernighan`, and `cuckoo_search` already reach `j = n - 1`.
- `or_opt` skips segments that wrap the array end. That is a separate, documented move-set
  exclusion; the closing edge itself can move.
- No second defect was found. No new issue is needed; the fix stays inside `two_opt`.

## Test coverage

- New regression tests: `tests/two_opt_closing_edge.rs` (4-city, 6-city, full-scan oracle,
  n = 0..3, determinism) and the candidate-list unit test in `src/tsp/two_opt.rs`.
- Existing coverage for the audited sites: `tabu_search`, `memetic_eax`, `lin_kernighan`,
  `or_opt`, and `cuckoo_search` have solver-level tests; the polish call sites are covered by
  their solver tests.
