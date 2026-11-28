# Guided Local Search: implementation plan

Issue: [#814](https://github.com/timgluz/teeline/issues/814). Research note:
[guided-local-search.md](../guided-local-search.md). Status: implemented.
Shipped in [#817](https://github.com/timgluz/teeline/pull/817).

## 1. Decision and evidence

**Verdict:** accepted. The research workshop was unanimous: the scout returned `accept`
(gated on the prototype), the prototyper returned `accept`, and the reviewer returned
`accept`. No adjudicator was needed.

**Acceptance bar (set before the prototype):** quality around `tabu` on Tier A, no
catastrophic results, a valid tour, no NaN, within the 300 s `meta` budget, and determinism
recorded but not gated.

**Measured evidence (throwaway Python prototype, α=0.3):**

| instance | n | GLS gap | tabu gap |
| --- | --- | --- | --- |
| burma14 | 14 | 0.00% | +0.69% |
| ulysses16 | 16 | 0.00% | +0.73% |
| berlin52 | 52 | 0.00% | +17.22% |
| eil76 | 76 | 0.00% | — |
| kroA100 | 100 | +0.18% | — |
| a280 | 280 | +1.86% | +22.22% |
| dsj1000 | 1000 | +4.95% | — |

Five runs per instance were byte-identical; the prototype contains no RNG. The worst wall time
was 86.96 s at dsj1000, inside the 300 s budget. The α sweep (0.1, 0.3, 0.5) was not flat, but
every value cleared the bar. α=0.3 is the fixed default.

**Benchmark acceptance target:** `berlin52` at most +1.00%, `kroA100` at most +1.18%, `a280`
at most +2.86%, `dsj1000` at most +5.95%, and every Tier A gap at most 10%, all under the
`meta` 300 s budget, with a valid tour and no NaN as hard checks. The Rust port should be
faster than the Python prototype; do not inherit the prototype's wall times as the expected
Rust cost. A larger miss must be investigated and explained in the PR, not silently recorded
as the new target.

## 2. Chosen design

**Algorithm.** Canonical GLS over a dedicated penalized 2-opt loop.

**Data structures.**

- The tour is a `Vec<usize>` of city IDs, matching `two_opt` and the pipeline contract.
- Penalties are a dense symmetric `Vec<u32>` of length `n * n`, indexed by dense positions:
  `penalty[p * n + q]` and `penalty[q * n + p]` hold the same count. At n=1000 this is 4 MB.
  Dense symmetric indexing avoids a `min`/`max` branch in the inner loop. The triangular
  layout is a deferred memory optimization, not the baseline.
- City IDs are converted to dense positions through `DistanceSource::city_id2pos` and
  `pos2city_id`. Do not assume `city_id == position`: TSPLIB IDs are 1-based and API input may
  be sparse. For a hot loop, cache the city-ID to position mapping once per solve.
- The penalty is attached to the **unordered city pair** (the edge), never to a tour position.
  This is lesson 13.

**Inner local search.** Best-improvement 2-opt under `h = g + λ·Σp·I`.

For each candidate pair `(i, j)`, `0 <= i < j < n`, `j >= i + 2`, excluding `(0, n-1)`:

```text
dg = two_opt_move::delta(tour, i, j, |a, b| distances.distance_between(a, b))
dp = p(add1) + p(add2) - p(rm1) - p(rm2)
delta = dg + lambda * dp as f64
```

where `add1 = (tour[i], tour[j])`, `add2 = (tour[i+1], tour[j+1])`,
`rm1 = (tour[i], tour[i+1])`, and `rm2 = (tour[j], tour[j+1])`. The true-cost `dg` is f64, as
`two_opt_move::delta` already returns. The penalty term is computed in f64 from integer
counts. Apply the best improving move with `two_opt_move::reverse_segment` (or
`reverse_segment_with_pos` if a position array is maintained), and repeat until no improving
move remains.

The tie-break is the same one `two_opt::consider_move` uses: `delta.total_cmp(best_delta)`
then `(i, j).cmp(&(best_i, best_j))`, so the lowest `(i, j)` wins. This is what makes the
whole stack deterministic.

A candidate list is deliberately not used in the inner loop. A penalized edge may connect
cities that are not nearest neighbours under `g`, so a `g`-based candidate list can miss the
move that removes it. The full scan is O(n²) per accepted move and is the safe baseline.
Revisit only if the Rust benchmark misses the 300 s budget.

**Outer loop.**

1. Build the seed: `init_tour` when the pipeline supplies one, otherwise a deterministic
   nearest-neighbour tour. Run the penalized inner loop with `lambda = 0` (full scan,
   including the wrap move) to a local optimum under `g`, then set `best = s`. This matches
   the prototype; `two_opt::solve` is not used here because its move set differs.
2. For each outer iteration:
   - Compute `util_e = c_e / (1 + p_e)` for every edge in `s`.
   - Penalize every edge with `util_e == max(util)` (`p_e += 1`, both symmetric entries). The
     tie-all rule is deterministic because the same arithmetic runs every time; TSPLIB-rounded
     metrics make the values integers, but determinism does not depend on that.
   - Recompute `lambda = alpha * g(s) / n` from the true cost of the current local optimum.
   - Run the penalized 2-opt from `s`.
   - If `g(s) < g(best)`, update `best` and reset the stagnation counter; otherwise increment
     it.
3. Stop at `epochs` outer iterations or `stagnation_epochs` consecutive non-improving outer
   steps. A value of `0` for `stagnation_epochs` disables the stagnation stop, matching the
   generic `HeuristicOptions` convention. If both are `0`, validation rejects the combination.
4. Final polish: run the existing `two_opt::solve` on `best`, the same pattern
   `gravitational_search` uses. Two differences from the prototype are accepted: the polish
   uses a candidate list on coordinate metrics, and it does not try the closing-edge move
   `j = n-1`. The polished cost is never greater than `best`, and the one-point benchmark
   tolerance covers the difference.

**Determinism.** There is no RNG. The NN seed, the `(i, j)` tie-break, the tie-all penalty
rule, and α are all fixed. A caller-supplied `init_tour` makes the result deterministic for
that seed; the solver does not add a hidden stochastic source. This is the differentiator
against `tabu`, `sa`, `ga`, `gsa`, and `lk`.

**Degenerate handling.** For `n < 4` the 2-opt move set is empty, so the solver returns the
seed after validating it. Duplicate points, zero-length edges, and collinear points are
handled by the distance source and by the penalty delta; the inner loop accepts no move that
does not strictly improve `h` by more than a small tolerance. No NaN is produced because all
divisions are by `1 + p` (positive) and by `n` (positive).

**Complexity.** O(n²) memory for the penalty array and O(n²) distance lookups, and O(n²) work
per accepted 2-opt move. The first pass from an NN seed makes O(n) moves, so it costs O(n³)
worst case; the outer loop adds O(epochs · n²). The Python prototype took 86.96 s at dsj1000;
the Rust release run takes about 31 s, well inside 300 s. `max_cities` defaults to 2,000
(16 MB of penalty counts) and is exposed through the CLI and TOML with no upper bound, so a
user with faster hardware can raise it; the API and WASM use the default. GLS is not a
large-instance path: `sfc` remains the 100k solver.

## 3. Public surface

| Surface | Value |
| --- | --- |
| Solver name | `guided_local_search` |
| Aliases | `gls`, `guided-local-search` |
| Family | `meta` in benchmark metadata; category string `Metaheuristic` in `SolverInfo` |
| Docs page id | `gls` (file `docs/algorithms/guided-local-search.md`, route `/algorithms/gls/`) |
| CLI flags | reuse `--alpha`, `--epochs`, `--stagnation_epochs`, `--n-nearest`, `--verbose` |
| TOML section | `[gls]` with `alpha`, `epochs`, `stagnation_epochs`, `plateau_epochs`, `n_nearest`, `verbose` |
| WASM name | `gls` / `guided_local_search`, category `Metaheuristic` |
| Options type | `GlsOptions { heuristic: HeuristicOptions, alpha: f32 }` |

`GlsOptions::default()` overrides the generic `epochs = 10_000`:

```rust
GlsOptions {
    heuristic: HeuristicOptions {
        epochs: 1_000,
        stagnation_epochs: 200,
        platoo_epochs: 500,
        n_nearest: 3,
        verbose: false,
    },
    alpha: 0.3,
}
```

`GlsOptions::validate` rejects a non-finite `alpha` and an `alpha` outside `(0.0, 1.0]`. The
`AcoOptions` comment about NaN comparisons applies: use `.is_finite()` alongside the range
check, not a bare `<` test. `alpha = 0` would silently reduce GLS to 2-opt, so reject it.

## 4. Integration points

Follow `docs/patterns.md`. The registration list is larger than the four-item summary in that
doc; the reviewer enumerated the real sites:

- `src/tsp/guided_local_search.rs` (new module with `solve`).
- `src/tsp/mod.rs`:
  - `pub mod guided_local_search;`
  - `Solvers::GuidedLocalSearch` variant.
  - `FromStr` arms for `guided_local_search`, `guided-local-search`, and `gls`.
  - `Solvers::variants()`.
  - `Solvers::all_meta()` (the full catalogue).
  - `SOLVER_LIST` entry with the category `Metaheuristic` and alias `gls`.
  - `solve_with_context` arm.
  - `auto_expand_with_nn` returns true; `auto_expand_with_shuffle` stays false.
  - `GlsOptions` plus `Default`, `validate`, `from_toml`, `from_cli`.
- `src/config.rs`: the `[gls]` `TomlTableProvider` arm, the valid-keys error string, the
  stage-ownership guard, and `Solvers::GuidedLocalSearch` in the `heuristic` exclusion.
- `teeline-cli`: the `CliArgsProvider` arm, the `--alpha` help text, and the solve about-string.
- `teeline-api`: `GlsConfig` in `models/request.rs`, `SolverConfigs.gls`, the
  `make_app_options` mapping, the `AppOptions` literal in `tsp_service.rs`, and the OpenAPI
  schema. The solver registry itself needs no change.
- `teeline-wasm`: a `build_opts` arm using `GlsOptions::default()` in v1 (no WIT change), a
  `params_for_solver` entry with no parameters, a `recommendation_for` hint, the algorithm
  count 26 to 27, and the `Cargo.toml` version bump.
- `teeline-web/src/nav-data.ts`: `SOLVER_META.gls` and the `SOLVER_GROUPS` entry.
  `solver-index.ts` parses `bench/solvers.json` and needs no list of its own.
- `bench/solvers.json`: `{ "id": "gls", "cli": "guided_local_search", "name": "Guided Local Search",
  "family": "meta", "deterministic": false, "doc": "guided-local-search", ... }`; flip to
  deterministic only after the five-run measurement.
- `docs/algorithms/guided-local-search.md`: algorithm page with frontmatter, options, usage,
  benchmark notes, and a changelog row.
- `README.md` algorithms table.
- `docs/wasm.md` solver table.
- `docs/algorithm-candidates.md` is already updated to `accepted`.

## 5. Tests and benchmarks

**Unit tests (`#[cfg(test)]` in `guided_local_search.rs`).**

- `penalty_delta_matches_hand_computed_edges`: a four-city tour with one penalized edge.
- `penalty_follows_edge_through_reversal`: penalize `(a, b)`, apply a reversal that keeps the
  edge, and assert the penalty is still read on `(a, b)`; then remove the edge and assert the
  penalty is not applied to a position. This is the lesson 13 regression test.
- `utility_uses_inverse_penalty`: `c/(1+p)` for `p = 0, 1, 2`.
- `lambda_is_alpha_times_cost_over_n`.
- `respects_init_tour`: a caller seed becomes the initial best.
- `deterministic_over_repeated_runs`: two solves of the same fixture return the same tour.
- `tiny_n_returns_seed`: n=3 returns the seed unchanged.
- `duplicate_points_no_nan`: duplicate coordinates produce a finite, valid tour.
- `valid_permutation` and `tour_cost_is_positive`.

**Integration tests (`tests/`).**

- `gls_improves_nn_on_berlin52`: solve `tests/fixtures/berlin52.tsp`, assert a gap below a
  small threshold (for example 5%) and a valid permutation.
- `gls_is_deterministic`: two runs return identical tours.
- `gls_respects_pipeline_seed`: `pipeline(nn, gls)` starts from the NN tour.

Use the existing fixtures under `tests/fixtures/` (`berlin52.tsp`, `gr17.tsp`, `kroA100.tsp`,
`a280.tsp`); do not read `data/`.

**CLI e2e (BATS).**

- `teeline solve gls -i tests/fixtures/berlin52.tsp` prints a tour and exits 0.
- `teeline solve guided_local_search --no-seed -i tests/fixtures/berlin52.tsp` works.

**Benchmark (Tier A, `meta` family).**

- Use the `benchmark-solver` skill to run the Tier A `gls` cells from a clean committed tree
  (5 runs, 300 s budget). Registering GLS changes `src/tsp/mod.rs`, so record the new-solver
  mixed-tree exception in the PR.
- Expected: berlin52 at most +1.00%, kroA100 at most +1.18%, a280 at most +2.86%, dsj1000 at
  most +5.95%, every other Tier A gap at most 10%, all valid, no timeouts.
- Keep `deterministic: false` until the five-run evidence exists; the page then shows a single
  value.
- Publish with `scripts/publish-benchmarks.sh --tier a --solver gls --dry-run` first, then the
  R2 and criteriondb steps.

**Determinism evidence.** Record the five-run comparison in `bench/solvers.json` as
`determinism_evidence`: five runs, byte-identical tours on berlin52, kroA100, and a280.

## 6. Rejected alternatives

- **3-opt or LK substrate.** The GLS outer loop multiplies the substrate cost. 3-opt is O(n³)
  per move and would blow the budget on a280 and dsj1000; LK is already near-optimal and
  non-deterministic, so it would erase the determinism differentiator. The 2-opt substrate
  clears the bar by a wide margin.
- **Threshold utility (penalize all features over `τ·max`).** Adds a parameter with no
  published gain over the single-maximum (tie-all) rule. Pruning rule 3: keep the simpler.
- **Per-instance λ tuning.** `λ = α·g(s)/n` already normalizes per instance. The α sweep is
  non-flat, but every value clears the bar. The plan keeps `alpha = 0.3` as the default; the
  plan review revisited the exposure decision and allows the knob on the CLI, TOML, and API
  for teaching, but not in the WASM bridge in v1.
- **Reusing `two_opt::solve` as the inner loop.** It minimizes the true cost, not the
  augmented cost, so penalties never bite. This is a correctness bug, not a shortcut. The
  unpenalized solver is reused only as the final polish.
- **Sparse penalty map.** A `HashMap` only saves memory when few edges are ever penalized and
  grows toward O(n²) as the search spreads. The dense array is simpler and bounded.
- **Random restarts or random tie-breaks.** They lose the determinism bonus and have no
  measured quality gain.
- **Candidate-list pruning in the inner loop.** A penalized edge can be far apart under `g`, so
  a `g`-based candidate list can miss the move that removes it. Deferred until the full-scan
  Rust benchmark shows a budget problem.

## 7. Open questions and recommended defaults

| Question | Recommended default |
| --- | --- |
| Reuse `--alpha` or add `--gls_alpha`? | Reuse `--alpha`; the help text names the GLS default. |
| Dense symmetric `n*n` array or triangular? | Dense symmetric `u32`, branch-free lookups, 4 MB at n=1000. |
| Default `epochs`? | 1000 (the prototype's cap), not the generic 10,000. |
| Default `stagnation_epochs`? | 200, matching the prototype; document that 0 disables it. |
| `init_tour` policy? | Respect it; NN-seed only when it is absent. Determinism holds for a fixed seed. |
| Final polish? | Reuse `two_opt::solve`, the `gravitational_search` pattern. |
| Candidate-list optimization? | Defer; the full scan is the baseline, revisit only if the budget fails. |
| Alias set? | `gls`, `guided_local_search`, `guided-local-search`. |
| TOML section name? | `[gls]`. |
| WASM options? | Defaults only in v1; no WIT change. |
| Instance-size guard? | `max_cities` defaults to 2,000 (16 MB), with no upper bound; CLI/TOML override, API/WASM default. |
| Docs page id? | `gls`, with the file `docs/algorithms/guided-local-search.md`. |
| `auto_expand_with_nn`? | True; GLS is a deterministic local search and benefits from an NN start. |

## 8. Handoff

Run `openspec-propose` with this plan as input. The research decision is settled: do not
relitigate the algorithm choice, the α default, or the 2-opt substrate. The plan review
revisited only the alpha exposure (CLI, TOML, and API; not WASM v1). The OpenSpec change should
carry the numeric acceptance target from section 1 and the tests from section 5.
