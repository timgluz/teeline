# Design

## Context

See `proposal.md` for motivation and `docs/research-notes/guided-local-search.md` for the
research evidence. The solver lives in the root `teeline` crate and must follow the single
dispatch path (`Solvers` -> `solve_with_context`). The existing 2-opt solver is deterministic
and exposes reusable move primitives (`two_opt_move::delta`, `reverse_segment`). The distance
source exposes `city_id2pos` and `pos2city_id`, which is the only supported way to handle
sparse city IDs. Tier A's `meta` budget is 300 s. POPMUSIC is already a deterministic `meta`
solver, but it is a decomposition template; GLS is the first deterministic penalty-guided
trajectory metaheuristic.

## Goals / Non-Goals

**Goals:**

- A deterministic GLS solver with a small, single-parameter surface (`alpha`).
- Reuse the existing 2-opt move primitives and the final-polish pattern.
- Work uniformly on coordinate metrics and EXPLICIT matrices.
- Register on every surface and ship a benchmark page.

**Non-Goals:**

- A large-instance path. The O(n²) penalty array is capped, not extended; `sfc` remains the
  100k answer.
- A 3-opt, LK, or Fast Local Search substrate. The prototype showed 2-opt clears the bar.
- Per-instance lambda tuning or a threshold-utility variant.
- A new dependency or an ADR.

## Decisions

### Penalty keying: unordered city pair in a dense symmetric array

The penalty is attached to the edge, so a 2-opt reversal that keeps the edge keeps its
penalty. The array is `n * n` `u32`, updated symmetrically. At n=1000 that is 4 MB; at the
default 2,000 it is 16 MB, and a raised cap scales as n².

Alternatives considered:

- **Position-keyed penalty.** Rejected: a reversal relocates the edge and the penalty would
  stay on the old position pair. This is lesson 13.
- **Sparse `HashMap`.** Rejected: it only saves memory while few edges are penalized and
  grows toward O(n²); the dense array is simpler and bounded.

### Inner loop: a dedicated penalized 2-opt, plus an initial true-cost pass

The inner loop must minimize `h`, not `g`. It reuses `two_opt_move::delta` for the true-cost
part (already f64) and adds `lambda * (p(add1) + p(add2) - p(rm1) - p(rm2))` in f64.

Before the first penalty, the solver runs the same inner loop with `lambda = 0` to a true-cost
local optimum. This matters: the prototype starts from a 2-opt local optimum, so the first
penalty lands on local-optimum edges, not on the nearest-neighbour tour's long edges. Using
the same move set (a full scan including the wrap move) keeps the search path and the
measured targets aligned. It is not `two_opt::solve`: that solver uses a candidate list and
never tries the `j = n-1` wrap move.

Alternatives considered:

- **Call `two_opt::solve` for the initial pass.** Rejected: the move set differs from the
  prototype and the first penalty is applied to a different tour.
- **Call `two_opt::solve` as the inner loop.** Rejected: it minimizes the true cost, so
  penalties never bite. This is a correctness bug, not a shortcut.
- **Candidate-list pruning in the inner loop.** Rejected as the baseline: a penalized edge can
  connect far-apart cities under `g`, so a `g`-based candidate list can miss the move that
  removes it. The full O(n²) scan is the safe baseline; revisit only if the Rust benchmark
  misses the budget.

### Seed and pipeline

Respect a supplied `init_tour`; otherwise build a deterministic nearest-neighbour tour with
`nearest_neighbor::solve`, matching the POPMUSIC pattern. Register in `auto_expand_with_nn`,
not `auto_expand_with_shuffle`, so the CLI composes `pipeline(nn, guided_local_search)`.

### Final polish

Run the existing `two_opt::solve` on the best tour, the same pattern
`gravitational_search` uses. The polish is unpenalized and deterministic. Two differences from
the prototype are accepted: `two_opt::solve` uses a candidate list on coordinate metrics, and
it does not try the closing-edge move `j = n-1`. The polished cost is still no greater than
the best tour's cost, and the benchmark's one-point tolerance covers the difference.

### Options: expose `alpha` on CLI, TOML, and API; not in WASM v1

`GlsOptions { heuristic: HeuristicOptions, alpha: f32, max_cities: usize }`. Defaults:
`alpha = 0.3`, `epochs = 1000`, `stagnation_epochs = 200`, `max_cities = 2_000` (CLI/TOML
only; the API and WASM use the default). The research note pruned per-instance lambda tuning
(`c-tuned`), but the plan review
revisited that decision: `alpha` is exposed on the CLI, in `[gls]`, and in the API request
because it is the one pedagogical knob; the WASM bridge uses `GlsOptions::default()` in v1,
following POPMUSIC's no-parameters start. This is a deliberate, recorded revisit, not a
contradiction.

`epochs = 0` means no outer cap. If `stagnation_epochs = 0` too, validation rejects the
combination because the run could never stop. `GlsOptions::validate` rejects a non-finite or
out-of-range `alpha` and the no-termination combination.

### Instance size guard

`GlsOptions` carries `max_cities`, defaulting to `GLS_DEFAULT_MAX_CITIES = 2_000`. The guard
in `solve_with_context` rejects a larger problem before the penalty array is allocated, naming
the configured limit. The default is runtime-calibrated: the inner loop rescans O(n²) pairs
per accepted move and the first pass from an NN seed makes O(n) moves, so 10,000 cities would
tie up a worker for hours. At 2,000 the array is 16 MB and the worst case is minutes, not
hours. A user with faster hardware can raise `max_cities` through `--gls_max_cities` or
`[gls] max_cities`; there is no upper bound. The API and WASM surfaces always use the default
2,000: the API is shared and unauthenticated, so a caller-raised cap could pin a worker and
allocate gigabytes. The help text warns that larger values take longer.

### Determinism

No RNG. The NN seed, the `(i,j)` 2-opt tie-break, the tie-all maximum-utility rule, and
`alpha` are fixed. A caller-supplied `init_tour` makes the result deterministic for that
seed; the solver adds no hidden stochastic source. The tie-all rule is deterministic because
the same arithmetic runs every time, not because arbitrary weights are integers.

### Progress reporting

Send `PathUpdate` whenever a new best true-cost tour is found, `EpochUpdate` once per outer
iteration, and exactly one `Done`. The Qt engine waits for `Done`, and the stagnation tests
count `EpochUpdate`.

### Registration

Canonical name `guided_local_search`, aliases `gls` and `guided-local-search`, category
`Metaheuristic`, benchmark family `meta`, `deterministic: true` only after measurement.
Register in the same places as the other solvers: the `Solvers` variant, `FromStr`,
`variants()`, `all_meta()`, `SOLVER_LIST`, `solve_with_context`, `auto_expand_with_nn`, and
`pub mod`.

## Risks / Trade-offs

- **O(n²) memory and time.** The size guard prevents unbounded allocation, but the solver is
  still not suitable for very large instances. `sfc` remains the large-instance answer.
- **The Rust final polish may differ from the Python prototype.** `two_opt::solve` uses a
  candidate list and skips the wrap move. The benchmark bounds allow a one-point drift; a
  larger miss must be investigated, not silently recorded.
- **`alpha` is not flat.** The sweep favored different values on berlin52 and a280. The
  default stays 0.3; a different default would need a new measurement.
- **Determinism is conditional on the seed.** A caller-supplied `init_tour` changes the
  result. The algorithm page states the seed policy.
- **Benchmark comparability.** Registering GLS changes `src/tsp/mod.rs`, which trips the
  `benchmark-solver` skill's comparability guard. The PR records the new-solver, mixed-tree
  exception explicitly and runs the benchmark from a clean committed tree.

## Migration Plan

No migration. The solver is additive. Rollback is removing the module, the registration
entries, the options, and the documentation. No data or schema changes.

## Open Questions

None that change the specs or the task breakdown. The remaining choices (dense symmetric
array, `max_cities = 2_000` with no upper bound, `epochs = 1000`, `stagnation_epochs = 200`,
`auto_expand_with_nn`) are recorded as decisions above.
