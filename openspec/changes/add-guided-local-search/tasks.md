# Tasks

## 1. Solver core

- [ ] 1.1 Create `src/tsp/guided_local_search.rs` with the dense symmetric penalty array, the augmented delta, and the best-improvement penalized 2-opt inner loop; verify a unit test shows a penalized edge can force a move that worsens the true cost.
- [ ] 1.2 Add the outer loop: utility `c/(1+p)`, tie-all maximum-utility penalization, `lambda = alpha * g(s) / n`, best true-cost tracking, and the epoch and stagnation stops; verify unit tests for the utility, lambda, and best-tour rules.
- [ ] 1.3 Add seeding (`init_tour` or deterministic nearest neighbour), the final unpenalized `two_opt::solve` polish, and degenerate handling; verify n=3, duplicate points, and that the polished cost is no greater than the best tour's cost.
- [ ] 1.4 Add the determinism, valid-permutation, and penalty-follows-edge tests; verify two runs on `tests/fixtures/berlin52.tsp` return identical tours and costs.

## 2. Registration and options

- [ ] 2.1 Add `GlsOptions` with defaults `alpha=0.3`, `epochs=1000`, and `stagnation_epochs=200`, plus `validate`, `from_toml`, and `from_cli`; verify tests reject NaN, zero, negative, and greater-than-one alpha and accept the defaults.
- [ ] 2.2 Register `Solvers::GuidedLocalSearch` in the variant, `FromStr`, `variants()`, `all_meta()`, `SOLVER_LIST`, `solve_with_context`, `auto_expand_with_nn`, and `pub mod`; verify the existing round-trip and auto-expand tests pass.
- [ ] 2.3 Wire the `[gls]` TOML table and the CLI flags (reuse `--alpha`, `--epochs`, `--stagnation_epochs`); verify a TOML config and a `teeline solve gls` run both parse and solve.

## 3. CLI and API

- [ ] 3.1 Add `gls` to the CLI `solve` help text and verify `teeline solve gls -i tests/fixtures/berlin52.tsp` returns a valid tour.
- [ ] 3.2 Add the solver to the HTTP API registry and verify a request selecting `gls` returns a valid tour.

## 4. WASM and web

- [ ] 4.1 Add the solver and its options to the WASM bridge; verify the WASM algorithm list includes `gls` and a solve returns a valid tour.
- [ ] 4.2 Add the solver to `teeline-web/src/lib/solver-index.ts` and `SOLVER_GROUPS`; verify `solver-index.test.ts` passes and the algorithm index lists it under the metaheuristic group.

## 5. Benchmark and documentation

- [ ] 5.1 Add the `gls` entry to `bench/solvers.json` with `deterministic: true` and run the Tier A `meta` cells; verify the gaps are within tolerance of 0.00% on berlin52, +0.18% on kroA100, +1.86% on a280, and +4.95% on dsj1000, and that no run times out.
- [ ] 5.2 Write `docs/algorithms/guided-local-search.md` with frontmatter, options, usage, benchmark notes, and a changelog row; add the README and `docs/wasm.md` rows; verify markdownlint passes and the documented commands run.
- [ ] 5.3 Record the five-run determinism evidence in `bench/solvers.json`; verify the five tours are identical.

## 6. Integration verification

- [ ] 6.1 Run `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`, the CLI BATS tests, and the web tests; verify all pass.
- [ ] 6.2 Run the Tier A benchmark and the publish dry-run; verify the algorithm page renders the measured gaps.
- [ ] 6.3 Run `graphify update .` and verify the graph update completes without error.

## Workflow follow-up

- Open the implementation PR from a `feat/guided-local-search` branch and ask `ocr` for a review.
- Archive the change after the project's review requirements are satisfied.
- Verify the archived result.
