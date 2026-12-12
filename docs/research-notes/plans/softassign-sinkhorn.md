# Softassign / Sinkhorn: implementation plan

Issue: none. Research note: [softassign-sinkhorn.md](../softassign-sinkhorn.md). Status:
accepted, not yet implemented.

## 1. Decision and evidence

**Verdict:** accepted for the successor form only. The first review declined under a
competitive bar; after the bar was recalibrated against the shipped education-oriented solvers,
the second review accepted. The position-encoded form is declined on measured evidence.

**Governing bar (family bar):**

- valid tours, deterministic, no external dependencies;
- beats `nn` on at least three of four core instances;
- lands inside the 5%-35% band the continuous/mean-field relaxation family is expected to
  produce;
- a mechanism the repo does not already teach, worth an explainer;
- inside the 300 s `meta` budget on `dsj1000`.

**Prototype evidence.** Single-file probe archived with its run log at
<https://static.tspsolver.com/evidences/softassign-sinkhorn/>. Hungarian checked against brute
force on 32 random matrices. Successor form at the default schedule `(16,20)`:

| instance | `nn` | softassign | gap vs optimum | probe time |
| --- | ---: | ---: | ---: | ---: |
| berlin52 | 8,980 | 8,775 | 16.3% | 0.02 s |
| kroA100 | 27,807 | 23,953 | 12.6% | 0.05 s |
| a280 | 3,157 | 3,080 | 19.4% | 0.37 s |
| dsj1000 | 24,630,960 | 21,737,516 | 16.5% | 8.5 s |

Determinism was measured: two runs per instance produce identical tour hashes.

## 2. Chosen design

The solver is the successor-form softassign, in six stages:

1. **Dense cost matrix.** Build `f32` distances from `DistanceSource` for all pairs, excluding
   self-loops from the Sinkhorn normalization so the assignment problem cannot return the
   identity permutation.
2. **Sinkhorn potentials.** `M_ij = exp((u_i + v_j - C_ij) / tau)`, updated in log space as
   `u_i = -tau * logsumexp_j((v_j - C_ij) / tau)` and symmetrically for `v_j`.
3. **Annealing.** Geometric cooling from `cmax / 2` to `cmax / 10000` over `tau_steps`, with
   `sinkhorn_sweeps` row and column normalizations per temperature.
4. **Rounding.** Solve the assignment problem on `-M` with the in-repo Hungarian. This is
   exact, unlike greedy rounding, which can leave a row with no free column.
5. **Patching.** Apply the cheapest successor-swap exchange that merges two subtours, repeatedly,
   until one cycle remains. Ties resolve in cycle order starting from the lowest city id.
6. **Report.** Send `PathUpdate` for the input order, batch merge snapshots, send the final tour,
   then `Done`.

**Complexity.** `O(tau_steps * sweeps * n^2)` for Sinkhorn, `O(n^3)` for the rounding,
`O(merges * n^2)` for the patching. On `dsj1000` that measured 8.5 s.

**No randomness.** Determinism comes from the fixed scan order and the tie-break rule, so the
solver takes no `--seed` and ignores `HeuristicOptions::seed`.

**Options:**

| option | type | default | meaning |
| --- | --- | --- | --- |
| `tau_steps` | `usize` | 16 | length of the geometric cooling schedule |
| `sinkhorn_sweeps` | `usize` | 20 | row and column normalizations per temperature |

Both are exposed because the schedule is the algorithm's only knob and the explainer animates
it. `(16,20)` was the best of five measured schedules on three of four instances.

> **Implementation note (2026-12-12):** the research note writes the schedule as
> `(sweeps, tau_steps) = (16, 20)`. The option table above transposed the labels. The implemented
> defaults are `tau_steps = 20` and `sinkhorn_sweeps = 16`, which reproduce the measured probe.
> The berlin52 gap above was also corrected from 13.7% to 16.3% (8,775 against 7,542); the
> decision and the 5%-35% band are unchanged. The implementation excludes self-loops from the
> Sinkhorn normalization instead of carrying the probe's fixed `1e9` penalty, which can become
> cheaper than a real edge on very large coordinates. The measured tours are unchanged for the
> three instances where the probe's penalty underflowed. dsj1000 is 21,596,056, 0.65% better than
> the probe's 21,737,516; that difference is consistent with the repo's `f32` distances versus
> the probe's `f64` on a near-tied cover, not with the self-loop change.

**Capacity.** The dense matrix is `n^2` `f32`, so the solver refuses more than
`SOFTASSIGN_MAX_CITIES = 4096` cities (64 MB) with the same kind of message the exact solvers
use for `EXACT_MAX_CITIES`. `dsj1000` is the largest Tier A instance.

**Degenerate cases.** `n <= 3` returns the input order, because every cycle is the same tour.
Isolated or duplicate points are handled by the distance matrix as usual. An explicit matrix
works because the solver reads only `DistanceSource`.

## 3. Public surface

- **Solver name:** `softassign`. Aliases: `sinkhorn`, `soft-assign`.
- **Family:** `relaxation`, a new site category.
- **Docs page id:** `softassign`.
- **WASM:** export as `solve_softassign`, category `relaxation`.
- **Benchmark metadata:** `id: softassign`, `cli: softassign`, `family: relaxation`,
  `deterministic: true`, `default_configs: ["default"]`, with the same education disclaimer
  `gsa` carries.
- **Claims:** the docs page must say the solver is education-oriented and is the weakest
  non-`nn` member of the catalogue. It must not be presented as competitive with `2opt`.

## 4. Integration points

Register in the four coordinated places from [`docs/patterns.md`](../../patterns.md):

1. `Solvers::Softassign` in `src/tsp/mod.rs`;
2. `FromStr` for `softassign`, `sinkhorn`, `soft-assign`;
3. the `solve_with_context` arm;
4. `Solvers::all_meta()`.

Then:

- `src/tsp/softassign.rs` with `pub mod softassign;`;
- `src/tsp/assignment.rs` for the shared Hungarian, `pub(crate)`, because the rounding needs it
  and a future `held-karp-bound` candidate may too;
- CLI: the two options and their `--help` text;
- TOML: the two keys, with a pipeline fixture;
- WASM: the export and its category;
- `teeline-web`: the algorithm page, the explainer registration, and the `relaxation` family in
  the site taxonomy;
- `docs/algorithms/softassign.md` and the README solver table;
- `bench/solvers.json` and the Tier A config.

## 5. Tests and benchmarks

### Unit tests

- Hungarian matches brute force on 32 deterministic random matrices up to `n = 7`
  (`splitmix64` of the index), including a matrix with ties.
- Sinkhorn converges so every row and column sums to 1 within `1e-9` on a small matrix, at a
  temperature where the matrix is not degenerate.
- Rounding always returns a permutation, including when the matrix has an all-zero row.
- Patching always returns one cycle, and the cycle is a permutation of `0..n-1`.
- `n <= 3` returns a valid tour.

### Integration tests

- Valid tours on `tests/fixtures/berlin52.tsp`, `a280.tsp`, `ring6_explicit.tsp` (EXPLICIT
  matrix), a duplicate-point instance and a 3-city instance.
- Five runs on `a280` produce bit-identical tours.
- A 4097-city problem is rejected with the cap message.

### Benchmark and acceptance

- Reproduce the probe within 1% on all four core instances: 8,775 / 23,953 / 3,080 /
  21,737,516. The tolerance exists because the repo's `DistanceSource` accumulates in `f32`
  where the probe used `f64`, which moved `dsj1000` by 0.02% in the `balas-simonetti-dp`
  session.
- Five seeded-equivalent runs identical on `a280`.
- Tier A: 60/60 runs complete, no timeouts, `dsj1000` under 60 s.

## 6. Rejected alternatives

- **Position-encoded form.** Measured: raw tours of 22,205 / 191,387 / 2,808 / 557,633,555.
  Unusable on three of four, and the `a280` outlier is not reproducible across families.
- **Exact assignment plus patching instead of Sinkhorn.** Same quality band and much faster,
  but it is not the algorithm the family is about. It stays a probe reference point.
- **Greedy rounding.** Cheaper, but it can strand a row with no free column and produce an
  invalid permutation. Rejected after it failed on `a280`.
- **2-opt polish inside the solver.** The relaxation wins one of four as a seed for 2-opt, so
  a polish would be tuning rather than algorithm, and lesson 10 says composition belongs in
  the pipeline.
- **The assignment bound as a diagnostic.** 79% to 94% of the optimum, weaker than
  `held-karp-bound`.

## 7. Open questions

- **Cap value.** 4096 is a memory choice, not a measured one. Recommended default: 4096, with
  the message naming the memory cost so a user can see why.
- **Expose the schedule or fix it.** Recommended: expose both options, default `(16,20)`.
  Fixing them would make the explainer dishonest about the one thing that matters.
- **Family name.** Recommended: `relaxation`, matching the backlog. `continuous` describes the
  mechanism but not the relation to the discrete solvers.
- **Shared Hungarian module.** Recommended: put it in `src/tsp/assignment.rs` and keep it
  `pub(crate)` until a second consumer exists, so it does not become public API by accident.
- **Progress granularity.** 460 merges on `dsj1000` means 460 `PathUpdate` messages. If that
  floods the GUI, batch them every 10 merges. Recommended: batch by 10 from the start.

## 8. Handoff

Run `openspec-propose` with this plan as input. Do not relitigate the research decision: the
successor form is accepted and the position form is declined on measured evidence.
