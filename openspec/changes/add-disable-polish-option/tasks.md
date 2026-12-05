# Tasks

## 1. Add the shared option and parsers

- [ ] 1.1 Add `polish: bool` to `HeuristicOptions` with default `true`, and update every explicit `HeuristicOptions` literal. Verify `cargo check` succeeds.
- [ ] 1.2 Add `polish` to `HeuristicOptions::from_toml`, FPA's `from_toml`, and GLS's `from_toml`; include it in the unknown-field error lists. Verify TOML parsing tests cover `true`, `false`, and a non-boolean error.
- [ ] 1.3 Add the shared `--no-polish` CLI flag to `teeline-cli` and set `polish = !args.get_flag("no_polish")` in `HeuristicOptions::from_cli`. Verify a CLI parsing test covers the default and the flag.
- [ ] 1.4 Map `polish` through the API config adapter with an optional default of `true`; keep WASM on the default. Verify the API parsing test and the WASM build.

## 2. Gate the four final polish calls

- [ ] 2.1 In `particle_swarm`, skip the final `two_opt::solve` when `opts.polish` is false; return the pre-polish best and send the same progress messages. Verify the seeded PSO test sees an unpolished result.
- [ ] 2.2 Do the same in `gravitational_search`, using the existing `pre_polish_gbest` trace value. Verify the seeded GSA test.
- [ ] 2.3 Do the same in `flower_pollination` with `opts.heuristic.polish`. Verify the seeded FPA test.
- [ ] 2.4 Do the same in `guided_local_search` with `opts.heuristic.polish`; convert the best positions to city IDs with `to_city_ids` before constructing the `Solution`. Verify the deterministic GLS test and a valid-permutation check.
- [ ] 2.5 Leave `memetic_eax`'s internal polish and `two_opt` unchanged. Verify their existing tests still pass and the `polish` flag is a no-op for them.

## 3. Tests for the new behavior

- [ ] 3.1 Add a deterministic GLS fixture where the final 2-opt pass improves the tour; assert `polish = true` returns the polished cost and `polish = false` returns the pre-polish cost, with both tours valid.
- [ ] 3.2 Add seeded PSO, GSA, and FPA comparisons: the unpolished result is the pre-polish best and differs from the polished result on the fixture. Verify the tests are stable across repeated runs with the same seed.
- [ ] 3.3 Add a pipeline test where `pipeline(nn, pso)` with `polish = false` leaves the PSO result raw and `pipeline(nn, pso, 2opt)` is polished only by the explicit stage. Verify the final tours are valid.
- [ ] 3.4 Add parser tests for `--no-polish`, TOML `polish = false`, API `polish = false`, the default `true`, and a non-boolean rejection.

## 4. Document the option and its scope

- [ ] 4.1 Document `polish` and `--no-polish` on `docs/algorithms/particle-swarm.md`, `gravitational-search.md`, `flower-pollination.md`, and `guided-local-search.md`, with the explicit-`2opt`-stage example.
- [ ] 4.2 State on the `memetic_eax` and `2opt` pages that the flag does not apply. Verify the pages' descriptions and options remain consistent.
- [ ] 4.3 Add the pipeline note to `docs/patterns.md` or the pipeline docs: internal polish is opt-out; an explicit `2opt` stage is the auditable composition. Verify the documentation links resolve.

## 5. Verify and hand off

- [ ] 5.1 Run `task check` and the new tests. Verify the default `polish = true` results are unchanged on the existing small fixtures.
- [ ] 5.2 Confirm no benchmark rebaseline is needed: run the Tier A `2opt`-polish solvers with the default and verify their published behavior path is unchanged. Record the confirmation in the PR.
- [ ] 5.3 Open the implementation PR with the user story, the option surface, the test evidence, and the docs links. Ask `ocr` for a review.

## Workflow follow-up

- Archive the change after the implementation PR merges.
