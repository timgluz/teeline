# String Ruin and Recreate (one-route SISR): implementation plan

Candidate: `sisr-tsp`. Research note: [sisr-tsp.md](../sisr-tsp.md). Status: accepted, not
yet implemented. No research issue exists yet; the SD workshop opens one with this plan.

## 1. Decision and evidence

**Verdict:** `accept`. The scout's bar was met, the prototyper reported `prototype-passes`,
the evidence verifier reproduced every decisive row (verdict `discrepancy`, on the wall cap
only), and the reviewer voted `accept` with plan gates. The education reviewer advised
`proceed`, with an `explainer-now` verdict and a `marginal` novelty verdict. The consensus was
**accept** with no dissent, so no adjudicator was needed.

**Tier, stated plainly.** B1 is a teaching-tier `meta` solver, not a competitive one. `vns`,
`gls`, and `eax` dominate it on symmetric TSP: `gls` and `vns` beat it on every core instance
where they differ. It earns its slot because the catalogue has no ruin-and-recreate member,
and because it clears the `or_opt`/`popmusic` floor without a final 2-opt pass.

**Acceptance bar (written before the prototype, calibrated to `meta`; lessons 8, 14, 21, 24):**

- Competitive pass: five-seed median without a final uncrossing beats both `popmusic` and
  `or_opt` on at least 3 of 4 core instances (berlin52, kroA100, a280, dsj1000) at an equal
  per-seed cap (1 / 2 / 6 / 30 s), and beats the uniform-random removal control and the
  greedy-accept control on at least 2 of 4.
- Ceiling: report the gap to `vns` and `eax`; trailing them is not a failure.
- Runtime: `meta` family ceiling 300 s; the production solver stops on a deterministic
  iteration cap, not a wall clock (lesson 7).
- Determinism and degenerate inputs: bit-identical fixed-seed tours, finite costs, no NaN,
  valid Hamiltonian cycles on the core set and on `n = 0..7`, duplicate coordinates, collinear
  points, an all-zero `EXPLICIT` matrix, and an invalid `init_tour`.

**Measured evidence.** Throwaway dense full-scan Rust prototype at
`/tmp/opencode/research/sisr-tsp/`, built against `3d86b560`. Five seeds, one fixed iteration
count per instance, each calibrated to about 88% of its cap: berlin52 282,611, kroA100
310,577, a280 323,456, dsj1000 295,651. Five-seed medians (gap to optimum):

| arm | berlin52 | kroA100 | a280 | dsj1000 |
| --- | ---: | ---: | ---: | ---: |
| `B1` | 7,542 (0.00%) | 21,573 (+1.37%) | 2,670 (+3.53%) | 20,040,636 (+7.40%) |
| `B1-rand` (random removal) | 7,909 (+4.87%) | 22,534 (+5.88%) | 2,780 (+7.79%) | 21,283,976 (+14.06%) |
| `B1-greedy` (greedy accept) | 7,909 (+4.87%) | 22,109 (+3.89%) | 2,692 (+4.38%) | 20,415,952 (+9.41%) |
| `B1+2opt` | 7,542 (0.00%) | 21,282 (0.00%) | 2,643 (+2.48%) | 19,394,440 (+3.93%) |
| `or_opt` (floor, re-measured) | 8,098 (+7.37%) | 23,131 (+8.69%) | 2,843 (+10.24%) | 20,921,296 (+12.12%) |
| `popmusic` (floor) | 8,098 (+7.37%) | 23,498 (+10.41%) | 3,064 (+18.81%) | 23,391,160 (+25.35%) |
| `vns` (ceiling) | 7,542 (0.00%) | 21,282 (0.00%) | 2,583 (+0.16%) | 18,773,212 (+0.61%) |
| `eax` (ceiling) | 7,542 (0.00%) | 21,282 (0.00%) | 2,579 (0.00%) | 18,666,852 (+0.04%) |

- B1 clears the floor 4/4 without a final 2-opt pass.
- B1 beats `B1-rand` 4/4 and `B1-greedy` 4/4: the contiguous-string rule and the SA layer
  both do work. `B1+2opt` beats `pipeline(nn, 2opt)` and `pipeline(B1-rand, 2opt)` 4/4.
- Fixed-seed runs are bit-identical on all four instances; the degenerate harness passes.
- The 120 s dsj1000 sensitivity arm reaches 19,924,864 (+6.78%), so the iteration cap is a
  budget, not a convergence point.

**Verifier discrepancy and the time-matched row.** The 30 s dsj1000 cap was a calibration
target, not an enforced limit: recorded B1 runs took 27.30 s, the verifier's rerun took
32.66 s under load (lesson 33). The verifier's near-time-matched diagnostic, B1 on dsj1000
seed 1 at 9,700 iterations, gave 20,337,032 in 1.08 s, beating `or_opt` (20,921,296 in about
1.04 s) by 584,264 (2.79%). That is a single seed, not a gate row; section 5 turns it into a
five-seed plan gate.

**Stale baseline.** The published Tier A `or_opt` row (20,754,002 in 95.9 s) predates the
candidate-list pruning in #670. The shipped `or_opt` gives 20,921,296 in about 1 s. Every
comparison in this plan uses a same-machine rerun of `or_opt`, never the published row.

## 2. Chosen design

**Algorithm.** The surviving `B1` branch, unchanged. No new variant is introduced here.

```text
procedure STRING_RUIN_RECREATE(seed tour s0, epochs E):
    s ← s0;  s_best ← s0
    T0 ← 0.2 · cost(s0) / n;   Tf ← 0.002 · cost(s0) / n
    for k in 0 .. E-1:
        T ← T0 · (Tf / T0)^(k / E)                  # exponential cooling
        l ← uniform in 1 ..= min(10, n - 3)
        start ← uniform in 0 .. n                   # wrapping string
        s' ← s with the l cities at start .. start+l-1 (mod n) removed
        shuffle the removed cities
        for each removed city c, in shuffled order:
            insert c at the cheapest edge of s', where each edge is independently
            skipped ("blinked") with probability 0.01; if every edge blinks, use the
            unblinked cheapest edge
        Δ ← cost(s') - cost(s)
        if Δ ≤ 0 or rand() < exp(-Δ / T):  s ← s'
        if cost(s) < cost(s_best):          s_best ← s
    return s_best
```

**Seed.** `init_tour` when the pipeline supplies one, otherwise a deterministic `nn` tour
(the `vns` pattern: `nearest_neighbor::solve` with default options). `T0` and `Tf` derive from
the cost of whichever seed is used, which is the measured semantics.

**Fixed constants (not options; lesson 10).**

| constant | value | source |
| --- | --- | --- |
| `MAX_STRING_LEN` | 10, clamped to `n - 3` | B1 fixed configuration |
| `BLINK_RATE` | 0.01, per edge | B1 fixed configuration (Christiaens and Vanden Berghe 2020) |
| `T0_FACTOR` | 0.2 (times `seed_cost / n`) | B1 fixed configuration |
| `TF_FACTOR` | 0.002 (times `seed_cost / n`) | B1 fixed configuration |

The `n - 3` clamp keeps at least three cities in the partial cycle, so the removal and every
insertion delta are defined. Each constant needs a why-comment that cites the measured
configuration, not a restatement of the value.

**Insertion scan: full O(n) scan in the first production version.** Every removed city is
scored against every edge of the partial cycle. This is the measured configuration, it is
exact on every metric including `EXPLICIT`, and it needs no candidate structure. Reviewer gate 2
governs any later move to `CandidateList`: a candidate-list insertion ships only if its
five-seed medians stay within about 0.5% of the dense full-scan medians at equal iterations on
all four core instances; otherwise the full scan stays. The plan does not ship the candidate
list on predicted quality, because the research did not measure it (lesson 9). See open
question 3.

**Data structures.**

- Work in dense positions: convert seed city IDs once through `DistanceSource::city_id2pos`
  and back through `pos2city_id` at the end. Never assume `city_id == position`.
- `current: Vec<usize>` and `best: Vec<usize>`, plus one reusable `scratch: Vec<usize>` for
  the candidate tour and one reusable buffer of at most 10 removed cities. No per-iteration
  allocation.
- Distances come from the problem's `DistanceSource`. Do not port the prototype's dense `n*n`
  `f32` matrix: coordinate instances must stay O(n) memory. The verifier found that the
  prototype's `f32` matrix differs from repo-metric rescoring by one unit, which is not
  material.
- Costs and deltas accumulate in `f64` (the `vns` and `gls` convention). Track `cost(current)`
  incrementally from the removal delta plus the insertion deltas; the final `Solution`
  recomputes the cost through the distance source as usual.

**Moves.**

- Removal of the wrapping string `s_1 .. s_l` between predecessor `p` and successor `q`:
  `Δ_remove = d(p, q) - d(p, s_1) - Σ d(s_i, s_{i+1}) - d(s_l, q)`.
- Insertion of city `c` into edge `(a, b)`: `Δ_ins = d(a, c) + d(c, b) - d(a, b)`.
- Ties in the cheapest-edge scan resolve to the lowest edge index in the partial tour, so the
  scan order is part of the determinism contract.

**Complexity.**

- Per iteration: O(n) to copy and splice the tour, plus O(l · n) for the insertion scans and
  blink draws, with `l ≤ 10`. Total O(epochs · L_max · n) time.
- Memory: O(n) on coordinate instances; `EXPLICIT` instances already hold their matrix.
- `SolverInfo` complexity string: `O(epochs · L · n)`.

**Determinism.**

- One `StdRng` from `rng::seeded_rng(seed)`; `None` draws system entropy once.
- Fixed RNG consumption order per iteration: string length, start index, Fisher-Yates
  shuffle of the removed cities, one blink draw per edge in scan order for each insertion,
  and one acceptance draw only when `Δ > 0`. The SD workshop may not reorder these draws
  without re-running the determinism evidence.
- The stop is the iteration count. No wall-clock `break`, no `HashMap` iteration, no
  thread-dependent order. Progress messages never touch the RNG.
- Bit-identity is required within the production build. It is not required to match the
  prototype's routes, because the prototype used an `f32` dense matrix.

**Degenerate handling.**

| case | behaviour |
| --- | --- |
| `n = 0` | Return the empty `Solution` and send `Done` (the `vns` pattern). |
| `n = 1..3` | Return the seed unchanged: every order is the same cycle. |
| `n = 4..7` | Runs normally; `MAX_STRING_LEN` clamps to `n - 3` (1 at `n = 4`). |
| invalid `init_tour` (wrong length, duplicate, or unknown IDs) | Log a warning and fall back to the `nn` seed. This is the prototype behaviour the degenerate harness passed; returning the invalid seed would return an invalid tour. |
| duplicate coordinates | Zero-length edges are valid; no division by an edge length. |
| collinear points | Valid tour; ties resolve by edge index. |
| all-zero `EXPLICIT` matrix | `seed_cost = 0` gives `T0 = Tf = 0`. Treat `T ≤ 0` as greedy acceptance (`Δ ≤ 0`) so `exp(-Δ / 0)` is never evaluated. No NaN. |
| `EXPLICIT` instances (gr17) | Full scan through the distance source; no coordinate assumption. |

**Progress.** `PathUpdate` on every new best and `Done` at the end; no per-insertion messages.

## 3. Public surface

**Naming.** One-route SISR has no inter-route spatial slack, so what survives is classical
sequential string ruin plus blinked greedy insertion under SA acceptance (Schrimpf et al.
2000; Ruiz and Stützle 2007). Lesson 34 requires the name to describe the surviving mechanism.
The solver is therefore named for the ruin-and-recreate family, not for SISR. The candidate
ID stays `sisr-tsp` in `docs/algorithm-candidates.md` and in the research note.

| Surface | Value |
| --- | --- |
| Canonical name | `ruin_recreate` |
| Aliases | `ruin-recreate`, `rr` |
| Not an alias | `sisr` (open question 1) |
| Display name | String Ruin and Recreate |
| Benchmark id | `ruin_recreate` |
| Family | `meta` in `bench/solvers.json`; category `Metaheuristic` in `SolverInfo`; `SolverKind::Heuristic` in `all_meta()` |
| Docs page | id `ruin_recreate`, file `docs/algorithms/ruin-recreate.md`, route `/algorithms/ruin_recreate/` |
| WASM name | `ruin_recreate` / `rr`, category `Metaheuristic`, defaults only in v1 (no WIT change) |
| TOML section | `[ruin_recreate]` |
| Options type | `RuinRecreateOptions { heuristic: HeuristicOptions }` |
| Pipeline seeding | `auto_expand_with_nn` true, `auto_expand_with_shuffle` false |

The seeding choice follows the evidence: every measured run started from `nn`, and the
temperatures scale from the seed's cost. The SD workshop should update the doc comment on
`auto_expand_with_nn`, which currently describes the list as monotone hill-climbers and tabu.

**Options (minimal surface, lesson 10).**

| option | type | default | CLI flag (reused) | meaning |
| --- | --- | ---: | --- | --- |
| `epochs` | `usize` | 300,000 (open question 5) | `--epochs` | Ruin-and-recreate iterations; also the length of the cooling schedule. Must be `>= 1`; `0` is rejected because the schedule needs a finite length. |
| `seed` | `Option<u64>` | `None` | `--seed` | Fixed RNG seed; `None` uses system entropy. Read from `HeuristicOptions::seed`. |
| `verbose` | `bool` | `false` | `--verbose` | Existing `HeuristicOptions` field. |

- `stagnation_epochs`, `plateau_epochs`/`platoo_epochs`, and `n_nearest` are not read. The
  `[ruin_recreate]` TOML parser rejects them as unknown keys (the `vns` precedent) rather than
  accepting a silent no-op, and the algorithm page lists the CLI flags as ignored.
- `RuinRecreateOptions::from_cli` builds from `RuinRecreateOptions::default()` field by field
  (the `VnsOptions::from_cli` pattern), never through a `HeuristicOptions::from_cli` spread.
- `validate()` calls `HeuristicOptions::validate` and rejects `epochs == 0`.

## 4. Integration points

`docs/patterns.md` lists four registration points; the real list is larger. Use the `vns`
registration (#862) as the reference.

- **`src/tsp/ruin_recreate.rs`** (new): `pub fn solve(problem, &RuinRecreateOptions,
  progress_tx, init_tour) -> Solution`, the removal and insertion kernels, and the unit tests.
- **`src/tsp/mod.rs`:**
  - `pub mod ruin_recreate;`
  - `Solvers::RuinRecreate` variant;
  - `FromStr` arms for `ruin_recreate`, `ruin-recreate`, `rr`;
  - `Solvers::variants()` entries;
  - `Solvers::all_meta()` entry (`name: "ruin_recreate"`, `alias: Some("rr")`,
    `SolverKind::Heuristic`);
  - `SOLVER_LIST` entry (`category: "Metaheuristic"`, `alias: "rr"`, `has_options: true`,
    `exact: false`) and the array length from 29 to 30;
  - `solve_with_context` arm: read `opts.ruin_recreate`, `validate()`, call
    `ruin_recreate::solve`;
  - `auto_expand_with_nn` returns true, with the doc-comment update from section 3;
  - `AppOptions.ruin_recreate: Option<RuinRecreateOptions>` and the `AppOptions` literals;
  - `RuinRecreateOptions` with `Default`, `validate`, `from_toml`, `from_cli`;
  - no `preflight_solver_size` guard (O(n) memory; open question 10).
- **`src/config.rs`:** the `[ruin_recreate]` `TomlTableProvider` arm, the valid-keys error
  strings (top level and stage), the stage-ownership guard, and the `heuristic` exclusion list,
  so `[stage.heuristic]` on a `ruin_recreate` stage is rejected.
- **`teeline-cli/src/main.rs`:** the `CliArgsProvider` arm, and `ruin_recreate` in the solve
  about-string list of solvers that auto-expand to `pipeline(nn, ...)`. Existing flags only.
- **`teeline-api`:** `RuinRecreateConfig` in `models/request.rs` (`epochs`, `seed`),
  `SolverConfigs.ruin_recreate`, the `make_app_options` mapping that keeps the defaults for
  omitted fields, the `AppOptions` literal in `tsp_service.rs`, and the OpenAPI schema in
  `openapi.rs`.
- **`teeline-wasm`:** a `build_opts` arm with `RuinRecreateOptions::default()` (seed `None`;
  browsers use system entropy), a `params_for_solver` entry with no parameters, a
  `recommendation_for` hint that calls it a teaching-tier ruin-and-recreate solver, the
  algorithm count from 29 to 30 in `tests/wasm_component.rs`, the name list in that test, a
  `run_solver("ruin_recreate")` component test, and the `Cargo.toml` version bump.
- **`teeline-web/src/nav-data.ts`:** `SOLVER_META.ruin_recreate` and the metaheuristics entry
  in `SOLVER_GROUPS`. `solver-index.ts` reads `bench/solvers.json` and needs no list.
- **`bench/solvers.json`:**

  ```json
  {
    "id": "ruin_recreate",
    "cli": "ruin_recreate",
    "name": "String Ruin and Recreate",
    "family": "meta",
    "deterministic": false,
    "doc": "ruin-recreate",
    "notes": "One-route reduction of SISR: remove one contiguous string of up to 10 cities, reinsert each at its cheapest edge with a 1% per-edge blink, accept with simulated annealing. Teaching-tier; vns, gls and eax dominate it. The CLI auto-expands to pipeline(nn, ruin_recreate). Unseeded by default, so Tier A reports a spread; with --seed, runs are bit-identical.",
    "determinism_evidence": null,
    "default_configs": ["default"]
  }
  ```

  `deterministic` stays `false`: the default is unseeded. Fill `determinism_evidence` once the
  seeded five-run check in section 5 exists.
- **`docs/algorithms/ruin-recreate.md`:** algorithm page, frontmatter `id: "ruin_recreate"`,
  version `1.0.0`. It must state: the lineage (one-route SISR collapses to sequential string
  ruin plus blinked greedy insertion; Schrimpf et al. 2000; Ruiz and Stützle 2007; Christiaens
  and Vanden Berghe 2020); that `vns`, `gls`, and `eax` dominate it and that it is a
  teaching-tier `meta` solver; the B1-rand and B1-greedy controls as the "why a string, why SA"
  explanation; the `gamma = 0` ablation result before any claim about the blink; the options
  table with the ignored flags; usage; benchmark notes; references; and a changelog row.
- **`README.md`** algorithms table; **`docs/wasm.md`** solver table.
- **`docs/patterns.md`** pipeline-seeding table: add `ruin_recreate` to the warm-started row.
- **`docs/research-notes/sisr-tsp.md`:** append the gate results and the Tier A outcome
  (`sd-publisher` does this after merge).
- **`docs/algorithm-candidates.md`:** already `accepted`; flip to `implemented` only when the
  solver ships.
- **`graphify update .`** after the code lands.

## 5. Tests and benchmarks

**Unit tests (`#[cfg(test)]` in `ruin_recreate.rs`).**

- `removal_delta_matches_recomputed_cost`, including a string that wraps position 0.
- `insertion_delta_matches_recomputed_cost` for every insertion on a small fixture.
- `incremental_cost_matches_tour_length` after many iterations, within `f64` tolerance.
- `string_length_never_exceeds_n_minus_3` and `string_length_never_exceeds_ten`.
- `blink_fallback_uses_unblinked_minimum`: with a blink rate forced to 1.0 in a test-only
  hook, the insertion still picks the unblinked cheapest edge.
- `zero_blink_insertion_is_cheapest_insertion`: with the blink forced to 0, every insertion
  matches a brute-force cheapest edge with the lowest-index tie-break.
- `returns_best_not_last`: the returned cost equals the minimum cost seen.
- `never_worse_than_seed` and `respects_init_tour`.
- `same_seed_same_tour` and `different_seeds_can_differ`.
- Degenerate: `empty_input`, `tiny_n_returns_seed` (`n = 1..3`), `small_n_runs` (`n = 4..7`),
  `duplicate_points_no_nan`, `collinear_points_valid`, `all_zero_explicit_no_nan`,
  `invalid_init_tour_falls_back_to_nn`.
- `validate_rejects_zero_epochs`; TOML rejects `stagnation_epochs`, `plateau_epochs`, and
  `n_nearest` in `[ruin_recreate]`.

**Integration tests (`tests/ruin_recreate_test.rs`).**

- Every alias resolves through `FromStr`; the existing `all_meta`/`SOLVER_LIST`/`variants()`
  round-trip tests in `mod.rs` pass.
- `improves_nn_on_berlin52`: `tests/fixtures/berlin52.tsp`, seeded, valid permutation, cost
  below the `nn` seed.
- `is_deterministic_with_seed`: two seeded runs on `tests/fixtures/kroA100.tsp` return
  identical tours.
- `handles_explicit_gr17`: `tests/fixtures/gr17.tsp`, seeded, valid tour.
- `pipeline(nn, ruin_recreate)`, `pipeline(sfc, ruin_recreate)`, and
  `pipeline(insertion, ruin_recreate)` return valid tours no worse than their seed; this
  proves `init_tour` is consumed.
- `auto_expands_with_nn`; catalogue entry with category `Metaheuristic`.
- Config: `[ruin_recreate]` parses; `[stage.ruin_recreate]` on an `nn` stage errors;
  `[stage.heuristic]` on a `ruin_recreate` stage errors.
- API: `make_app_options("ruin_recreate", ...)` keeps the default `epochs` when omitted.

Fixtures come from `tests/fixtures/` only (`burma14`, `gr17`, `berlin52`, `kroA100`, `a280`,
`att532`). dsj1000 lives in the git-ignored `data/` tree, so it appears only in benchmark
runs, never in a test.

**CLI e2e (BATS, `tests/e2e/solve.bats`).**

- `teeline solve ruin_recreate -i tests/fixtures/gr17.tsp` exits 0.
- `teeline solve rr --no-seed -i tests/fixtures/berlin52.tsp` exits 0.
- `teeline solve ruin_recreate --seed 7 -i tests/fixtures/berlin52.tsp` twice gives identical
  output.
- `teeline solve ruin_recreate --epochs 0 -i ...` fails validation.

**Plan gate 1: equal-budget and time-matched rerun (blocking).** Run before the Tier A
publish, from the Rust build, on the same machine:

- `ruin_recreate` at the production default `epochs` (300,000), seeds 1 to 5, on berlin52,
  kroA100, a280, and dsj1000. This default sits inside the prototype's calibrated range
  (282,611 to 323,456), so on dsj1000 the 60 s timeout leaves headroom over the recorded
  27.30 s and the rerun's 32.66 s at 295,651 iterations; log the actual wall anyway.
- `ruin_recreate` on dsj1000, seeds 1 to 5, at a fixed iteration count calibrated so the
  median wall is about 1 s, matching the shipped `or_opt` runtime. The prototype's
  9,700-iteration diagnostic is the starting point; recalibrate on the Rust build.
- Same-machine reruns of `or_opt` and `popmusic` on the same four instances.
- Every row runs under an explicit `timeout` (10 s berlin52 and kroA100, 20 s a280, 60 s
  dsj1000) and logs the command, exit status, and actual wall (lessons 30, 33).

Pass: the five-seed median beats both `or_opt` and `popmusic` on at least 3 of 4 instances at
the default budget. **If the about-1 s dsj1000 median loses to the `or_opt` median, stop and
return to research**; do not raise the budget to rescue the row. If the default-budget rows
fail the 3 of 4 floor, gate 1 may raise the fixed default and rerun, as long as dsj1000 stays
well inside the 300 s `meta` budget; it may not add a wall-clock stop or an `n`-scaled formula
(open question 5).

**Plan gate 2: candidate-list quality (only if a candidate list is proposed).** Five seeds at
equal iterations on all four core instances, candidate-list insertion versus the dense full
scan. The candidate list ships only if each median is within about 0.5% of the full-scan
median; otherwise the full scan stays for `n <= 1000`. The first production version does not
need this gate because it ships the full scan (section 2).

**Blink ablation (required before any docs claim about the blink).** `gamma = 0` versus
`gamma = 0.01`, five seeds, the default `epochs`, all four core instances, through a test-only
or bench-only hook rather than a public option. The result goes on the algorithm page. The
default stays 0.01 in this change; if `gamma = 0` beats it on at least 3 of 4 medians, open a
follow-up to remove the blink as a separate behaviour change with a page version bump.

**Benchmark (Tier A, `meta` family).** Use the `benchmark-solver` skill from a clean committed
tree: five unseeded runs per cell, 300 s budget, default options. Registering the solver
changes `src/tsp/mod.rs`, so record the new-solver mixed-tree exception in the PR (the `gls`
and `vns` precedent). Targets:

- valid tours, finite costs, and no timeouts on every Tier A instance;
- medians beat the same-session `or_opt` and `popmusic` medians on at least 3 of 4 core
  instances (gate 1 restated on the published run);
- report the gap to `vns`, `gls`, and `eax`, and min, median, and max on dsj1000.

No numeric gap target is set. The 300,000 default is close to the prototype's calibrated
counts, but those runs used the prototype's dense `f32` matrix and one count per instance,
not a single fixed production default on the Rust build. This plan does not claim a Tier A gap
at 300,000 before the Tier A run measures it. A miss against gate 1 is investigated in the PR, not recorded as the new
target.

**Determinism evidence.** Five runs with `--seed 7` on berlin52, a280, and dsj1000 return
bit-identical tours. Record them in `bench/solvers.json` `determinism_evidence` and on the page.

**Optional follow-up (not blocking).** The reviewer's Or-opt-SA control: SA acceptance over
plain Or-opt moves at equal iterations, to separate string scattering from segment relocation.
Record the result in the research note if it is run.

## 6. Rejected alternatives

- **`B2`, split-string or two-string removal.** Deferred, not rejected on evidence. It was
  never prototyped, and B1 passed without it. It is a later experiment that must beat B1 and a
  uniform-random two-string control at equal removed count and equal wall on a280 and
  dsj1000. It is not part of the first production version.
- **`B3`, the full 2024 hybrid (VS or GSA plus subtour SISR plus a final uncrossing loop).**
  Analytically pruned. The best published hybrid after uncrossing (3.25% kroA100, 3.92% a280)
  trails `vns` and barely matches plain `2opt` (3.12% and 6.86%), and the pre-uncrossing a280
  gap (7.95%) shows the final pass does the work `2opt` already owns (lessons 16, 23).
- **`B4`, ALNS with adaptive operator weights and regret-k insertion.** Pruned by scope and
  lesson 10: many operators and weight schedules before a single operator proved the family.
  Revisit only as a separate candidate.
- **Full multi-route SISR and fleet minimization.** Out of scope: the TSP has one route, so
  there is no fleet to minimize and no inter-route slack to exploit.
- **A final 2-opt polish inside the solver.** B1 clears the floor without it, and
  `pipeline(ruin_recreate, 2opt)` already composes it (lesson 10).
- **Uniform-random city removal.** The `B1-rand` control lost 4/4; it is the null, not a
  design option.
- **Greedy acceptance.** The `B1-greedy` control lost 4/4.
- **A wall-clock stop or time option.** Breaks seeded bit-identity under load (lessons 7, 33).
- **Porting the prototype's dense `f32` matrix.** O(n²) memory on coordinate instances for
  no measured gain.

## 7. Open questions and recommended defaults

| # | Question | Recommended default |
| --- | --- | --- |
| 1 | Solver name and aliases? | Canonical `ruin_recreate`, aliases `ruin-recreate` and `rr`, display name "String Ruin and Recreate". Do not register `sisr`: the one-route case is not SISR (lesson 34). The page's lineage section names SISR so a search still finds it. The candidate ID stays `sisr-tsp`. |
| 2 | Maximum string length? | Fixed constant 10, clamped to `n - 3`, not an option. It is the only measured value. A length sweep is a separate follow-up, run only if the Tier A run suggests the string is too short on dsj1000. |
| 3 | Candidate-list insertion or full scan? | Full O(n) scan for all `n` in the first production version. A candidate list is a later change gated by plan gate 2 (within about 0.5% of the dense medians at equal iterations); if it fails, the full scan stays for `n <= 1000`. |
| 4 | Blink as a constant or an option? | Constant 0.01, not an option. The `gamma = 0` ablation decides only the docs claim in this change; a removal is a follow-up behaviour change. |
| 5 | Default iteration budget? | The per-instance counts are measured and recorded in the note: berlin52 282,611, kroA100 310,577, a280 323,456, and dsj1000 295,651, each calibrated to about 88% of its cap. A single fixed production default and its Tier A gaps were never measured. Recommended `epochs = 300,000`, a fixed constant independent of `n` that sits inside the measured 282,611 to 323,456 range. Plan gate 1 is the measurement that confirms or tunes it. Gate 1 may raise the fixed default, provided dsj1000 stays well inside the 300 s `meta` budget, but it must not add a wall-clock stop or an `n`-scaled formula that was never measured. The 9,700-iteration dsj1000 run is the time-matched fairness row for gate 1, not a default. No Tier A gap is claimed at 300,000 until the Tier A run measures it. |
| 6 | Explainer timing? | `explainer-now` is conditional on shipping. Start it after the solver merges and the Tier A run is published, as a separate PR through `.agents/skills/explainer-workflow/SKILL.md`, using the education review's objective, misconception, and three concepts. Not part of the solver PR. |
| 7 | Expose `init_tour`? | Consume the pipeline's seed like every warm-started solver; add no separate API or WASM field. An invalid seed falls back to `nn` with a warning. |
| 8 | Expose a stagnation or plateau stop? | No. The cooling schedule spans `epochs`, so an early stop would truncate the schedule, and it was never measured. |
| 9 | Temperature source for non-`nn` seeds? | Scale `T0` and `Tf` from the supplied seed's cost (the measured semantics). The `pipeline(sfc, ...)` and `pipeline(insertion, ...)` integration tests check validity only; report their costs in the PR. |
| 10 | Size guard? | None: memory is O(n). The page states the cost is O(epochs · L · n) and points to `sfc` and `popmusic` for very large inputs. |
| 11 | Module file name? | `src/tsp/ruin_recreate.rs`, matching the canonical name. |

**Separate follow-ups, not part of this implementation:**

- Open an `or_opt` Tier A rebaseline issue: the published dsj1000 row predates #670.
- Upload the evidence bundle to `https://static.tspsolver.com/evidences/sisr-tsp/` and extend
  `manifest.json` with the binaries, fixtures, and `Cargo.lock`.
- The optional Or-opt-SA control from section 5.
- `B2` as a separate experiment against B1.

## 8. Handoff

Run `openspec-propose` with this plan as input. The research decision is settled: do not
relitigate the B1 design, the fixed constants, the SA schedule, the `nn` seed, or the
teaching-tier positioning. The OpenSpec change should carry the naming and option surface from
section 3, the full registration list from section 4, plan gates 1 and 2 and the blink
ablation from section 5, and the open-question defaults from section 7.
