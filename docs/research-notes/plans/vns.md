# Variable Neighborhood Search: implementation plan

Issue: [#842](https://github.com/timgluz/teeline/issues/842). Research note:
[vns.md](../vns.md). Status: accepted, not yet implemented.

## 1. Decision and evidence

**Verdict:** accepted. The consensus was 3/3 accept: the scout recommended prototyping
`gvns-vnd-kshake`, the prototyper recommended `accept`, and the reviewer moved from `hold` to
`accept` after the C1 shake ablation and the C2 equal-width `lk` control. No adjudicator was
needed.

**Acceptance bar (set before the prototype):**

- beat `3opt` and the static `pipeline(nn,2opt,or_opt,3opt)` on at least 3 of the 5 key
  instances (burma14, berlin52, kroA100, a280, dsj1000), with no regression worse than `2opt`;
- be competitive with `lk` and `gls`, or beat them at comparable wall time;
- finish inside the 300 s `meta` budget, targeting 15 s on a280 and 90 s on dsj1000;
- seeded runs must be bit-identical; valid tours and finite costs everywhere.

**Prototype evidence.** Throwaway Rust crate at `/tmp/opencode/research/vns/` (`src/main.rs`,
`EVIDENCE.md`). GVNS with an NN seed, a VND over candidate-list 2-opt and or-opt, candidate
width k = 20, five seeds, 500 and 2000 shakes. Costs use the repo's
`DistanceSource::tour_length`. GVNS columns are 5-seed medians.

| instance | 2opt | 3opt | lk (CLI default) | gls | static pipe | VND-only | GVNS 500 | GVNS 2000 | wall 2000 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| burma14 | 4,040 | 3,323 | n/a | n/a | 3,323 | 3,323 | 3,323 | 3,323 | 0.16 s |
| berlin52 | 8,193 | 7,741 | 7,542 | 7,542 | 7,749 | 7,796 | 7,542 | 7,542 | 1.3 s |
| kroA100 | 22,800 | 21,769 | 21,470 | 21,320 | 21,573 | 21,824 | 21,305 | 21,305 | 3.5 s |
| a280 | 2,798 | 2,695 | 2,685 | 2,627 | 2,697 | 2,713 | 2,637 | 2,584 | 11 s |
| dsj1000 | 21,246,572 | timeout | 20,248,520 | 19,582,412 | 20,359,472 | 19,916,232 | 18,897,332 | 18,833,396 | 79 s |

The `lk` column is the CLI default, which takes `n_nearest = 3` from
`HeuristicOptions::default()`. It is a weakened sibling (lesson 14) and is superseded by C2.

**C1: shake ablation.** Same VND, k = 20, NN seed, strict acceptance, seeds 1 to 5. The control
replaces the escalating k = 1..3 reversals with a double-bridge on every shake. Negative delta
means escalating is better.

| instance | budget | escalating median | always-double-bridge median | delta |
| --- | ---: | ---: | ---: | ---: |
| kroA100 | 500 / 2000 | 21,305 | 21,624 | -319 (-1.48%) |
| a280 | 500 | 2,637 | 2,628 | +9 (+0.34%) |
| a280 | 2000 | 2,584 | 2,628 | -44 (-1.70%) |
| dsj1000 | 500 | 18,897,332 | 19,208,928 | -311,596 (-1.62%) |
| dsj1000 | 2000 | 18,833,396 | 19,002,014 | -168,618 (-0.89%) |

The escalating shake is the active ingredient. The only reversal is a280 at 500 shakes, within
seed noise.

**C2: equal-width `lk`.** `lk --n_nearest 10` and `20`, 5 seeds, 300 s cap.

| instance | `lk` k | `lk` median | `lk` wall | GVNS 500 / 2000 | outcome |
| --- | ---: | ---: | ---: | ---: | --- |
| berlin52 | 10 / 20 | 7,542 | ~0 | 7,542 / 7,542 | tie at optimum |
| kroA100 | 10 | 21,353 | ~0 | 21,305 | GVNS wins 0.23% |
| kroA100 | 20 | 21,305 | ~0 | 21,305 | tie |
| a280 | 10 | 2,631 | ~1 s | 2,637 / 2,584 | GVNS loses at 500, wins at 2000 |
| a280 | 20 | 2,646 | ~1 s | 2,584 | GVNS wins at 2000 |
| dsj1000 | 10 | 18,967,292 | 127-262 s | 18,897,332 / 18,833,396 | GVNS wins 0.37% / 0.71% |
| dsj1000 | 20 | timeout (5/5) | 300 s | 18,833,396 | GVNS wins by finishing |

**The claim to publish:** GVNS ties `lk` and `gls` up to n = 280 at comparable effort, and
beats both on dsj1000 in quality. On dsj1000 it is also faster than `lk --n_nearest 10`
(79 s vs 127-262 s); `gls` is faster (27.7 s) but about 4% worse. The earlier "beats `lk` by about
6%" figure came from the CLI `n_nearest = 3` default and **must not be quoted** anywhere: not in
the algorithm page, the PR, the benchmark notes, or the blog.

**Known limits of the evidence** (from the note): dsj1000 is the only n >= 1000 instance; the
comparisons are 5-seed medians without spread; the default stop was not measured; the
prototype used a dense matrix and exact-distance candidate ranking; `improve-lk` is untested.

## 2. Chosen design

**Algorithm.** General VNS (GVNS) with a VND local search, exactly the `gvns-vnd-kshake`
branch the research settled:

1. **Seed.** `init_tour` when the pipeline supplies a valid one, otherwise a deterministic
   nearest-neighbour tour (the `lin_kernighan::nearest_neighbor_positions` pattern).
2. **Initial descent.** Run the VND on the seed. Set `best = current`.
3. **Shake loop.** Start at `k = 1`. For each iteration:
   - Copy `best` into `current` and shake it in neighborhood `k`:
     - `k = 1, 2, 3`: apply `k` random, pairwise non-overlapping 2-opt reversals (segment
       reversals of random position and length);
     - `k = 4` (`K_MAX`): apply a double-bridge.
   - Run the VND on `current`.
   - **Strict improvement acceptance:** if `cost(current) < cost(best) - EPS`, set
     `best = current`, reset `k = 1`, reset the stagnation counter. Otherwise increment the
     stagnation counter and set `k = min(k + 1, K_MAX)`.
4. **Stop** after `epochs` iterations, or after `stagnation_epochs` consecutive non-improving
   iterations when that is non-zero. Return `best`.

`k` saturates at `K_MAX` after a failure; it does not wrap back to 1. This matches the
prototype (`if k > 4 { k = 4 }`), which is the configuration C1 measured. Under strict
acceptance `current` is always rebuilt from `best`, so "best tour kept" holds by construction.

**VND.** Two neighborhoods in a fixed order: candidate-list 2-opt to convergence, then
candidate-list or-opt to convergence; repeat both until neither improves. Both are
**first-improvement**, matching the prototype. The or-opt neighborhood moves segments of 1, 2,
or 3 consecutive cities, forward and reversed, to a candidate position.

**Kernels (in place, on dense positions).** Write new in-place kernels in the `vns` module.
Do **not** call `two_opt::solve` or `or_opt::solve` once per shake: they rebuild candidates
and route positions on every call, and their move sets differ (see the two gaps below).

- The tour is a `Vec<usize>` of dense positions; convert from and to city IDs once per solve
  through `DistanceSource::city_id2pos` and `pos2city_id`. Never assume `city_id == position`.
- Maintain an inverse `pos[city] = rank` array and keep it consistent with
  `two_opt_move::reverse_segment_with_pos`, which reverses the shorter side.
- Score 2-opt moves with `two_opt_move::delta` (f64 accumulation of f32 distances). Score
  or-opt moves in f64 as well; do not copy `or_opt`'s f32 deltas and `-1e-3` threshold.
- Recommended: express each or-opt relocation as a sequence of reversals through
  `reverse_segment_with_pos`, so wrapping segments and the `pos` array are handled by one
  primitive. A drain/splice plus a full `pos` rebuild is O(n) per move and also acceptable if
  simpler; either way, no allocation of a new tour per move.

**Fix the prototype's two gaps.** Both omissions only weakened the prototype, but production
must not inherit them:

1. **2-opt must consider the closing edge.** The prototype scanned `i < n - 1` and skipped
   `j >= n - 1`, so the edge `(tour[n-1], tour[0])` was never cut. The repo's `two_opt` had the
   same omission until #856 (issue #852) fixed it on 2026-12-05, so this paragraph is a
   requirement on the `vns` kernel, not a gap to fix. The kernel treats the tour as cyclic:
   every edge, including the closing one, is a removal candidate.
2. **Or-opt must handle wrapping segments.** The prototype and the repo's `or_opt` skip
   `i + seg_len > n`. The `vns` kernel indexes segments modulo `n`, so a segment that straddles
   position 0 is a valid move.

**Candidate lists.** Build once per solve, never per shake:

- coordinate metrics (`is_coordinate_metric()` true): `CandidateList::build(cities, k)`
  (KD-tree);
- EXPLICIT (`is_coordinate_metric()` false): `CandidateList::build_from_distances(dm, cities,
  k)`.

Do not port the prototype's dense O(n²) matrix copy or its O(n² log n) neighbour sort for
coordinate instances. Use `candidate_list::candidate_positions_into` with a reused scratch
buffer to turn a city's candidates into route positions. Note: the prototype ranked candidates
by exact distance on every metric; the KD-tree ranks by raw Euclidean distance, which is
approximate for GEO, ATT, and CEIL_2D (documented in `candidate_list.rs`). Every move is still
scored with exact distances. The benchmark confirms the effect is within tolerance.

**Shakes.**

- **Reversals (k = 1..3).** Sample `k` segments `[i, j]`, pairwise non-overlapping, and
  reverse each. The prototype draws `i` in `1..n-1` and `j` in `i+1..n` with a bounded number
  of rejection attempts (1000); the production version keeps the bounded attempt count so the
  loop cannot spin, and applies however many disjoint segments it found.
- **Double-bridge (k = 4).** Reuse `lin_kernighan::double_bridge` (`pub(crate)`). It returns
  the tour unchanged for n < 8. If the SD workshop moves it to a shared module, the RNG call
  sequence must stay identical so `lk` results do not change.

**Determinism.**

- One `rand::rngs::StdRng`, seeded from `seed` when set, otherwise from system entropy (the
  `lk` pattern). The RNG is consumed only by the shakes.
- The stop is iteration-based (`epochs`, `stagnation_epochs`). **No wall-clock `break`**: the
  prototype's time cap is a research harness feature and must not be ported.
- No `HashMap` iteration, no thread-dependent order. Candidate rows are sorted and deduped,
  and the first-improvement scan order is by ascending route position, so a fixed seed gives a
  bit-identical tour.
- Progress messages are side effects only and never touch the RNG or the search order.
- Acceptance compares f64 incremental costs with `EPS = 1e-9` (the prototype's value); the
  final `Solution` recomputes the cost through the distance source as usual.

**Degenerate handling.**

| case | behavior |
| --- | --- |
| n = 0, 1 | Rejected by the distance matrix before the solver runs. The solver still guards: return the seed unchanged. |
| n = 2, 3 | Return the (validated) seed; there is no 2-opt or or-opt move. Matches `lk`'s `n < 4` guard. |
| n = 4..7 | VND and reversal shakes run. The double-bridge is a no-op for n < 8, so once `k` saturates at `K_MAX` nothing can change; stop early. This is a deterministic, iteration-free stop with an identical result, not a wall-clock break. |
| invalid `init_tour` IDs | Follow `lk`: return `Solution::new(t, problem)` unchanged. The pipeline already validates seeds. |
| duplicate points | Zero-length edges are fine; `IdIndex` requires unique city IDs, as in `lk`. No NaN: no divisions. |
| collinear points | Valid tour; ties resolve by route position. |
| all-zero EXPLICIT | No move passes `EPS`; returns the seed after `epochs` (or early stop). |
| EXPLICIT (gr17, gr120) | `build_from_distances`; the prototype reached gr17's 2,085 optimum. |
| 2-opt/or-opt-optimal input | Shakes plus VND never improve; returns a tour with the input's cost. |
| candidate-list build error | Follow `lk`: log a warning and return the seed. |

**Complexity and memory.**

- Memory: O(n·k) for the candidate list plus O(n) for `best`, `current`, `pos`, and scratch.
  No O(n²) structure on coordinate instances. EXPLICIT instances already hold the O(n²)
  matrix.
- Candidate build: O(n·k log n) with the KD-tree; O(n² log n) for `build_from_distances`.
- Per VND sweep: O(n·k) candidate evaluations for 2-opt and O(3·n·k) for or-opt, plus O(n/2)
  per applied reversal.
- Per iteration: one O(n) copy of `best`, one shake, and a VND to convergence. Total
  O(epochs · VND cost). The VND sweeps the whole tour after each shake, as the prototype did;
  don't-look bits or a dirty-region queue are deferred (open question 7) because they change
  results and were not measured.

**SolverInfo complexity string:** `O(epochs · n · k)` per the above (k = candidate width).

## 3. Public surface

| Surface | Value |
| --- | --- |
| Canonical name | `variable_neighborhood_search` |
| Aliases | `vns`, `variable-neighborhood-search` (the `gls` precedent) |
| Benchmark id | `vns` |
| Family | `meta` in `bench/solvers.json`; category `Metaheuristic` in `SolverInfo`; `SolverKind::Heuristic` in `all_meta()` |
| Docs page id | `vns`, file `docs/algorithms/variable-neighborhood-search.md`, route `/algorithms/vns/` |
| WASM name | `vns` / `variable_neighborhood_search`, category `Metaheuristic`, defaults only in v1 |
| TOML section | `[vns]` |
| Options type | `VnsOptions { heuristic: HeuristicOptions, seed: Option<u64> }` |

**Options (minimal surface, lesson 10).**

| option | type | default | CLI flag (reused) | meaning |
| --- | --- | ---: | --- | --- |
| `epochs` | `usize` | 2000 | `--epochs` | Shake budget: number of shake + VND iterations. `0` means unbounded and requires `stagnation_epochs > 0`. |
| `stagnation_epochs` | `usize` | 0 | `--stagnation_epochs` | Stop after this many consecutive non-improving shakes. `0` disables the plateau stop. |
| `n_nearest` | `usize` | 16 (`MIN_CANDIDATE_K`) | `--n_nearest` | Candidate-list width. Used as given, with no floor, so the 5-seed sweep can test 10. Must be >= 1. |
| `seed` | `Option<u64>` | `None` | `--seed` | Fixed RNG seed; `None` uses system entropy. |
| `verbose` | `bool` | `false` | `--verbose` | Existing `HeuristicOptions` field. |

`VnsOptions::default()`:

```rust
VnsOptions {
    heuristic: HeuristicOptions {
        epochs: 2_000,
        stagnation_epochs: 0,
        platoo_epochs: 500, // ignored by vns
        n_nearest: MIN_CANDIDATE_K,
        verbose: false,
    },
    seed: None,
}
```

`VnsOptions::validate` calls `HeuristicOptions::validate` (rejects `n_nearest = 0`) and rejects
`epochs == 0 && stagnation_epochs == 0` (the run would never stop), the GLS convention.

**No other knobs.** No `k_max`, shake type, or or-opt segment length option. C1 fixed the shake
schedule, and no benchmark shows that any of these knobs matters (lesson 10). No time cap
option (open question 3). `platoo_epochs` is not read by `vns`: the `[vns]` TOML parser rejects
`plateau_epochs`/`platoo_epochs` as unknown keys rather than accepting a silent no-op, and the
algorithm page documents `--plateau_epochs` as ignored.

**CLI parsing must not repeat the `lk` bug.** `VnsOptions::from_cli` builds from
`VnsOptions::default()` field by field (the `GlsOptions::from_cli` pattern). It must not use
`HeuristicOptions::from_cli(args)` with a struct-update spread, which is how the CLI `lk` path
ends up at `n_nearest = 3`.

## 4. Integration points

Follow `docs/patterns.md` and the GLS registration as the reference. The full list:

- **`src/tsp/vns.rs`** (new): `pub fn solve(problem, &VnsOptions, progress_tx, init_tour) ->
  Solution`, the in-place kernels, the shakes, and the unit tests. Module name `vns` keeps
  it short; the SD workshop may pick `variable_neighborhood_search.rs` instead.
- **`src/tsp/mod.rs`:**
  - `pub mod vns;`
  - `Solvers::VariableNeighborhoodSearch` variant;
  - `FromStr` arms for `variable_neighborhood_search`, `variable-neighborhood-search`, `vns`;
  - `Solvers::variants()` entries;
  - `Solvers::all_meta()` entry (`name: "variable_neighborhood_search"`, `alias: Some("vns")`,
    `SolverKind::Heuristic`);
  - `SOLVER_LIST` entry (`category: "Metaheuristic"`, `alias: "vns"`, `has_options: true`,
    `exact: false`) and the array length 27 to 28;
  - `solve_with_context` arm: read `opts.vns`, `validate()`, call `vns::solve`;
  - `auto_expand_with_nn` returns true; `auto_expand_with_shuffle` stays false;
  - `AppOptions.vns: Option<VnsOptions>`;
  - `VnsOptions` with `Default`, `validate`, `from_toml`, `from_cli`;
  - no `preflight_solver_size` guard (memory is O(n·k); see open question 7).
- **`src/config.rs`:** the `[vns]` `TomlTableProvider` arm, the valid-keys error strings (top
  level and stage), the stage-ownership guard (`("vns", matches!(solver,
  Solvers::VariableNeighborhoodSearch))`), and the `heuristic` exclusion list, so
  `[stage.heuristic]` on a `vns` stage is rejected instead of silently ignored.
- **`teeline-cli/src/main.rs`:** the `CliArgsProvider` arm (`base.vns =
  Some(VnsOptions::from_cli(self.args)?)`), and add `vns` to the solve about-string list of
  warm-started solvers that auto-expand to `pipeline(nn, ...)`. Existing flags only.
- **`teeline-api`:** `VnsConfig` in `models/request.rs` (`epochs`, `stagnation_epochs`,
  `n_nearest`, `seed`), `SolverConfigs.vns`, the `make_app_options` mapping that preserves
  `VnsOptions::default()` for omitted fields, the `AppOptions` literal in `tsp_service.rs`, and
  the OpenAPI schema registration in `openapi.rs`. The solver registry needs no change.
- **`teeline-wasm`:** a `build_opts` arm with `VnsOptions::default()` (seed `None`, browsers use
  system entropy; no WIT change), a `params_for_solver` entry with no parameters, a
  `recommendation_for` hint, the algorithm count 27 to 28 in `tests/wasm_component.rs`, a
  `run_solver("vns")` component test, and the `Cargo.toml` version bump.
- **`teeline-web/src/nav-data.ts`:** `SOLVER_META.vns` and the `SOLVER_GROUPS` entry under the
  metaheuristics group. `solver-index.ts` reads `bench/solvers.json` and needs no list of its own.
- **`bench/solvers.json`:**

  ```json
  {
    "id": "vns",
    "cli": "variable_neighborhood_search",
    "name": "Variable Neighborhood Search",
    "family": "meta",
    "deterministic": false,
    "doc": "variable-neighborhood-search",
    "notes": "GVNS: VND over candidate-list 2-opt and or-opt, escalating reversal shakes, double-bridge at k_max. The CLI auto-expands to pipeline(nn, variable_neighborhood_search). Unseeded by default, so Tier A reports a spread; with --seed, five runs are bit-identical.",
    "determinism_evidence": null,
    "default_configs": ["default"]
  }
  ```

  `deterministic` stays `false`: the default is unseeded and the benchmark harness passes no
  `--seed`, so the page must show median, best, and worst. Record the seeded bit-identity in
  `notes`, with the instances and run count, once measured.
- **`docs/algorithms/variable-neighborhood-search.md`:** algorithm page (frontmatter `id: "vns"`,
  version `1.0.0`), with the honest claim from section 1, the options table, the ignored
  `--plateau_epochs`, usage, benchmark notes, the C1 result as the "why escalate" explanation,
  and a changelog row.
- **`README.md`** algorithms table; **`docs/wasm.md`** solver table.
- **`docs/patterns.md`** pipeline-seeding table: add `vns` to the warm-started local search row.
- **`docs/algorithm-candidates.md`:** already `accepted`; flip to `implemented` only when the
  solver ships.
- **`graphify update .`** after the code lands.

## 5. Tests and benchmarks

**Unit tests (`#[cfg(test)]` in `vns.rs`).**

- `two_opt_kernel_cuts_the_closing_edge`: a tour whose only improving 2-opt move removes
  `(tour[n-1], tour[0])`; the kernel finds it. This is the regression test for gap 1.
- `or_opt_kernel_moves_a_wrapping_segment`: a tour whose only improving relocation moves a
  segment straddling position 0; the kernel finds it, for segment lengths 2 and 3. Gap 2.
- `or_opt_delta_matches_recomputed_cost`: for every applied move on a small random fixture,
  the f64 delta equals the change in `tour_length` within tolerance, forward and reversed.
- `two_opt_delta_matches_recomputed_cost`: the same check for the 2-opt kernel.
- `pos_array_stays_consistent`: after a sequence of 2-opt and or-opt moves, `pos[tour[r]] == r`
  for every rank.
- `vnd_reaches_a_two_opt_and_or_opt_local_optimum`: after VND, a brute-force scan over all
  2-opt and or-opt moves (no candidate list) finds no improving move on a small fixture with
  k >= n - 1.
- `reversal_shake_segments_are_disjoint` and `reversal_shake_returns_a_permutation`, for
  k = 1, 2, 3 and small n.
- `double_bridge_shake_is_noop_below_eight`.
- `k_resets_on_improvement_and_saturates_at_k_max`: drive the loop with a stub acceptance
  sequence, or assert on a traced `k` sequence.
- `same_seed_same_tour` and `different_seeds_can_differ`.
- `respects_init_tour`: the returned cost is never above the seed's cost.
- Degenerate: `tiny_n_returns_seed` (n = 2, 3), `small_n_terminates` (n = 4..7 with a large
  `epochs`, asserting the early stop), `duplicate_points_no_nan`, `collinear_points_valid`,
  `all_zero_explicit_returns_seed`, `optimal_input_keeps_its_cost` (convex polygon).
- `validate_rejects_zero_n_nearest` and `validate_rejects_both_stops_zero`.

**Integration tests (`tests/vns_test.rs`).**

- Every alias resolves through `FromStr`; the `all_meta`/`SOLVER_LIST` round-trip test in
  `mod.rs` passes.
- `vns_improves_nn_on_berlin52`: `tests/fixtures/berlin52.tsp`, seeded, small budget, gap below
  a few percent, valid permutation.
- `vns_is_deterministic_with_seed`: two seeded runs on `kroA100.tsp` return identical tours.
- `vns_handles_explicit_gr17`: `tests/fixtures/gr17.tsp`, seeded, valid tour, cost at or near
  2,085.
- `pipeline_nn_then_vns_is_no_worse_than_nn`; the same for `sfc` and `insertion` seeds
  (`pipeline(sfc, vns)`, `pipeline(insertion, vns)`): valid tour, no worse than the seed. These
  are the pipeline controls; they prove `init_tour` is consumed, not discarded.
- `vns_auto_expands_with_nn`: `auto_expand_with_nn()` true, `auto_expand_with_shuffle()` false.
- `vns_catalogue_entry`: `list_solvers()` has the `vns` entry with category `Metaheuristic`.
- Config: `[vns]` TOML parses; `[stage.vns]` on an `nn` stage errors; `[stage.heuristic]` on a
  `vns` stage errors; `plateau_epochs` in `[vns]` errors.
- API: `make_app_options("vns", ...)` keeps `epochs = 2000` and `n_nearest = 16` when omitted.

Fixtures come from `tests/fixtures/` only (`burma14`, `gr17`, `berlin52`, `kroA100`, `a280`,
`att532`). Do not read `data/`.

**CLI e2e (BATS, `tests/e2e/solve.bats`).**

- `teeline solve vns -i tests/fixtures/gr17.tsp` exits 0 (auto-expands to `nn` then `vns`).
- `teeline solve vns --no-seed -i ...` exits 0.
- `teeline solve vns --seed 7 -i tests/fixtures/berlin52.tsp` twice gives identical output.
- `teeline solve vns --n_nearest 0 -i ...` fails validation.

**Benchmark (Tier A, `meta` family).**

Use the `benchmark-solver` skill from a clean committed tree: 5 unseeded runs per cell, 300 s
budget, default options. Registering the solver changes `src/tsp/mod.rs`, so record the
new-solver mixed-tree exception in the PR (the GLS precedent).

Acceptance target, 5-run medians against the TSPLIB optima (prototype GVNS 2000 gap plus one
percentage point, the GLS-plan tolerance):

| instance | optimum | prototype median (gap) | target median |
| --- | ---: | ---: | ---: |
| berlin52 | 7,542 | 7,542 (0.00%) | <= +1.00% |
| kroA100 | 21,282 | 21,305 (+0.11%) | <= +1.11% |
| a280 | 2,579 | 2,584 (+0.19%) | <= +1.19% |
| dsj1000 | 18,659,688 | 18,833,396 (+0.93%) | **< 18,967,292** (`lk --n_nearest 10` median) and < 19,582,412 (`gls`) |

- Every Tier A instance: valid tour, finite cost, no timeout, and no worse than `2opt` (the
  original bar).
- dsj1000 wall time: report it. The docs may claim a time edge over `lk --n_nearest 10` only if
  the median wall is below 127 s; otherwise drop the time claim and keep the quality claim.
- Record min, median, and max on dsj1000 (the note's missing spread).
- A larger miss is investigated and explained in the PR, not recorded as the new target. The
  Rust port should not inherit the prototype's wall times as the expected cost.

**Equal-width comparison rerun.** In the same session as the Tier A run, rerun `lk --n_nearest
10` and `gls` on kroA100, a280, and dsj1000 (5 runs) so the published "tie up to n = 280, win on
dsj1000" claim rests on same-machine numbers. "Tie" means the `vns` median is within the
tolerance above of the better sibling median.

**Additional large instance.** Run `vns`, `gls`, `lk --n_nearest 10`, and `2opt` on att532
(`tests/fixtures/att532.tsp`, ATT, n = 532), 5 runs each, default options, 300 s budget.
Optionally d1291 from `data/tsplib/` (local only). Record medians, spread, and wall time in the
PR and append them to `docs/research-notes/vns.md`. Do **not** add att532 or d1291 to
`bench/matrix/tier-a.toml`; that changes Tier A comparability. If `vns` does not beat both
siblings on att532, the algorithm page limits the large-instance claim to dsj1000.

**Pipeline controls.** Run `pipeline(nn, vns)`, `pipeline(sfc, vns)`, and
`pipeline(insertion, vns)` on a280 and dsj1000 (5 runs). Report them; they are not gating. They
show the solver is not tied to the NN seed.

**`n_nearest` sweep.** Before freezing the default, run seeds 1-5 at `n_nearest` 10, 16, and 20
on kroA100, a280, and dsj1000 at the default budget (open question 2).

**Determinism evidence.** Five runs with `--seed 7` on berlin52, a280, and dsj1000 return
bit-identical tours. Record it in the `bench/solvers.json` `notes` and on the algorithm page.
`deterministic` stays `false` because the default is unseeded.

## 6. Rejected alternatives

- **VND-only (no shaking).** This is what the issue described, and it is VND, not VNS. It
  stalls in the first local optimum: VND-only is worse than the static pipeline on berlin52,
  kroA100, and a280, and 5.7% behind GVNS on dsj1000 (19,916,232 vs 18,833,396). A solver named
  `vns` must shake.
- **3-opt in the VND (`vnd-2opt-oropt-3opt`).** Analytically pruned: 2-opt and non-wrapping
  or-opt are subsets of 3-opt, so a 3-opt optimum is already 2-opt and or-opt optimal, and
  `3opt` times out on dsj1000. Not reopened without new evidence (lesson 12).
- **Always-double-bridge shake.** Rejected by C1: escalating reversals beat it by 1.48% on
  kroA100, 1.70% on a280 at 2000, and 1.62% / 0.89% on dsj1000. Without the escalating shake the
  solver is a double-bridge ILS over a 2-opt/or-opt VND, which is `lk`'s loop with a different
  local search (lessons 15 and 16).
- **Reduced VNS (`rvns`, random moves without descent).** Analytically pruned:
  `stochastic_hill` reaches +164% on a280 and +899% on dsj1000.
- **Skewed acceptance (`svns`) or other random acceptance.** Deferred by pruning rule 3: it adds
  an `alpha` knob and distance tracking before strict-better GVNS is proven. Strict
  improvement is the measured configuration.
- **Inline 2-opt polish or a static pipeline.** The composition control showed that no
  pipeline ordering (`nn,lk,or_opt`, `nn,or_opt,lk`, `nn,2opt,or_opt,lk`, repeated
  `2opt,or_opt`) matches GVNS; the or-opt benefit must sit inside the kick loop. A final
  `two_opt::solve` polish is also unnecessary because the VND already returns a 2-opt local
  optimum, and adding it would be a knob no benchmark asked for (lesson 10).
- **Calling `two_opt::solve` and `or_opt::solve` per shake.** They rebuild candidates and route
  positions on every call, `or_opt` still skips wrapping segments, and neither matches the
  measured first-improvement descent (`two_opt` is best-improvement on its candidate path and
  first-improvement on the full scan; it has covered the closing edge since #856, issue #852).
  The reusable findings in the note record this explicitly.
- **Iterated dynasearch, Or-3opt, and other compound-move variants.** Outside the scope of
  issue #842 and the research tree. They would be new candidates with their own research.
- **The `improve-lk` route (or-opt inside `lk` plus a wider `n_nearest`).** Unexplored and
  recorded as its own candidate in `docs/algorithm-candidates.md`. It is not a reason to block
  `vns`, and it is not bundled into this implementation. If it later closes the dsj1000 gap at
  equal time, the catalogue question is revisited then (lesson 16).

## 7. Open questions and recommended defaults

| # | Question | Recommended default |
| --- | --- | --- |
| 1 | Default shake budget and plateau stop? | `epochs = 2000`, `stagnation_epochs = 0`. 2000 is the only measured budget that wins on a280 and clears C1 there; dsj1000 was still improving at 2000 and finished in 79 s (prototype). The plateau stop was never measured, and enabling it changes results, so it stays opt-in. If the Rust dsj1000 run exceeds ~150 s, report it and keep 2000 unless it threatens the 300 s budget; do not add a wall-clock stop. |
| 2 | Default `n_nearest`? | `MIN_CANDIDATE_K` (16), the reviewer's condition. Change to 10 only if the 5-seed sweep (10/16/20 on kroA100, a280, dsj1000) shows 10 is no worse in median quality and faster. If 16 misses the section 5 target where 20 met it, report that in the PR and return to the reviewer; do not silently switch to 20. |
| 3 | Expose a time cap (`max_seconds`)? | No. A wall-clock stop breaks seeded bit-identity under load. The iteration budget is the stop. Revisit only if a benchmark shows the default budget breaches 300 s on a Tier A instance. |
| 4 | Or-opt segment limit? | Fixed at 1..3, forward and reversed, not configurable. This is the measured configuration and matches the existing `or_opt` and the SolverInfo description. |
| 5 | How to benchmark the large instance? | att532 from `tests/fixtures/` as a one-off 5-run comparison against `gls`, `lk --n_nearest 10`, and `2opt`, recorded in the PR and the research note; d1291 optional and local. Not added to Tier A. |
| 6 | Module file name? | `src/tsp/vns.rs`. Either name is fine; the canonical solver name stays `variable_neighborhood_search`. |
| 7 | Size guard or don't-look bits for very large n? | No guard: memory is O(n·k). Each iteration still sweeps the whole tour, so the default budget is sized for n up to a few thousand; the algorithm page says so and points to `sfc`/`popmusic` for larger inputs. Don't-look bits are a later, separately measured change (they alter results). |
| 8 | Move `double_bridge` to a shared module? | No. Reuse `lin_kernighan::double_bridge` as `pub(crate)`. A move is allowed only if the `lk` RNG sequence is unchanged. |
| 9 | Explainer? | Out of scope for this change. A VNS explainer (shake radius escalating, VND restoring) is a separate follow-up through `.agents/skills/explainer-workflow/SKILL.md`. |
| 10 | Progress reporting? | `PathUpdate` on every new best, and `Done` at the end. No per-city `CityChange` flood in the VND. |

**Separate follow-ups, not part of the `vns` implementation:**

- Fix the CLI `lk` default: `LKOptions::from_cli` spreads `HeuristicOptions::from_cli`, so the
  CLI runs `lk` at `n_nearest = 3` instead of `LKOptions::default()`'s 5. This is an `lk` bug
  with its own PR and page version bump.
- Fix `lk --plateau_epochs 0`: the loop increments `platoo` and then tests `platoo >= 0`, so `0`
  stops after the first non-improving kick instead of disabling the plateau stop.
- `improve-lk` is its own candidate in `docs/algorithm-candidates.md`.

## 8. Handoff

Run `openspec-propose` with this plan as input. The research decision is settled: do not
relitigate the GVNS design, the escalating shake (C1), the strict acceptance, or the claim in
section 1. The OpenSpec change should carry the reviewer's conditions from sections 2 and 3,
the acceptance target and benchmark protocol from section 5, and the open-question defaults
from section 7.
