# Design

## Context

See `proposal.md` for motivation and `docs/research-notes/guided-local-search.md` for the
research evidence. The solver lives in the root `teeline` crate and must follow the single
dispatch path (`Solvers` -> `solve_with_context`). The existing 2-opt solver is deterministic
and already exposes reusable move primitives (`two_opt_move::delta`, `reverse_segment`). The
distance source exposes `city_id2pos` and `pos2city_id`, which is the only supported way to
handle sparse city IDs. Tier A's `meta` budget is 300 s. The closest precedent is `popmusic`:
a deterministic metaheuristic that reuses a shared primitive and adds its own options.

## Goals / Non-Goals

**Goals:**

- A deterministic GLS solver with a small, single-parameter surface (`alpha`).
- Reuse the existing 2-opt move primitives and the final-polish pattern.
- Work uniformly on coordinate metrics and EXPLICIT matrices.
- Register on every surface and ship a benchmark page.

**Non-Goals:**

- A large-instance path. O(n²) memory keeps GLS out of the 100k class; that remains `sfc`.
- A 3-opt, LK, or Fast Local Search substrate. The prototype showed 2-opt clears the bar.
- Per-instance lambda tuning or a threshold-utility variant.
- A new dependency or an ADR.

## Decisions

### Penalty keying: unordered city pair in a dense symmetric array

The penalty is attached to the edge, so a 2-opt reversal that keeps the edge keeps its
penalty. The array is `n * n` `u32`, updated symmetrically. At n=1000 that is 4 MB.

Alternatives considered:

- **Position-keyed penalty.** Rejected: a reversal relocates the edge and the penalty would
  stay on the old position pair. This is lesson 13 in `docs/research-notes/lessons.md`.
- **Sparse `HashMap`.** Rejected: it only saves memory while few edges are penalized and
  grows toward O(n²); the dense array is simpler and bounded.

### Inner loop: a dedicated penalized 2-opt, not `two_opt::solve`

The inner loop must minimize `h`, not `g`. It reuses `two_opt_move::delta` for the true-cost
part (already f64) and adds `lambda * (p(add1) + p(add2) - p(rm1) - p(rm2))` in f64.

Alternatives considered:

- **Call `two_opt::solve`.** Rejected: it minimizes the true cost, so penalties never bite.
  This is a correctness bug, not a shortcut.
- **Candidate-list pruning.** Rejected as the baseline: a penalized edge can connect far-apart
  cities under `g`, so a `g`-based candidate list can miss the move that removes it. The full
  O(n²) scan is the safe baseline; revisit only if the Rust benchmark misses the budget.

### Seed and pipeline

Respect a supplied `init_tour`; otherwise build a deterministic nearest-neighbour tour from
city 0 with the lowest-id tie-break. Register in `auto_expand_with_nn`, not
`auto_expand_with_shuffle`, so the CLI composes `pipeline(nn, guided_local_search)`.

### Final polish

Run the existing `two_opt::solve` on the best tour, the same pattern
`gravitational_search` uses. The polish is unpenalized and deterministic. It can only lower
the true cost.

### Options

`GlsOptions { heuristic: HeuristicOptions, alpha: f32 }`. Defaults: `alpha = 0.3`,
`epochs = 1000`, `stagnation_epochs = 200`. Reuse the existing `--alpha` CLI flag and add a
`[gls]` TOML table. Validate `alpha` as finite and in `(0, 1]`; `alpha = 0` would silently
degenerate to 2-opt.

Alternatives considered:

- **Per-instance tuning.** Rejected: `lambda = alpha * g(s) / n` already normalizes per
  instance, and the sweep showed every value clears the bar.
- **A second threshold parameter.** Rejected: no published gain and an extra knob.

### Determinism

No RNG. The NN seed, the `(i,j)` 2-opt tie-break, the tie-all maximum-utility rule, and
`alpha` are fixed. A caller-supplied `init_tour` makes the result deterministic for that
seed; the solver adds no hidden stochastic source. This is the property that separates GLS
from every current `meta` solver.

### Registration

Canonical name `guided_local_search`, aliases `gls` and `guided-local-search`, category
`Metaheuristic`, benchmark family `meta`, `deterministic: true`. Register in the same places
as the other solvers: the `Solvers` variant, `FromStr`, `variants()`, `all_meta()`,
`SOLVER_LIST`, `solve_with_context`, `auto_expand_with_nn`, and `pub mod`.

## Risks / Trade-offs

- **O(n²) memory and time.** GLS is not a large-instance solver. Mitigation: keep it off the
  100k path and measure the Tier A budget; `sfc` remains the large-instance answer.
- **The Rust final polish may differ from the Python prototype.** `two_opt::solve` uses a
  candidate list on coordinate metrics, while the prototype used a full scan. Mitigation: the
  benchmark target is the accepted gap within a small tolerance, and the page records the
  measured values if they differ.
- **`alpha` is not flat.** The sweep favored different values on berlin52 and a280.
  Mitigation: document `alpha = 0.3` as the published default, not as a flat-robustness claim
  (lesson 9).
- **Determinism is conditional on the seed.** A caller-supplied `init_tour` changes the
  result. Mitigation: state the seed policy in the algorithm page and the determinism
  evidence.
- **A weak final polish could mask a good GLS tour.** The polish is additive, never
  subtractive, so it cannot make the tour worse. Mitigation: unit-test that the polished cost
  is no greater than the best tour's cost.

## Migration Plan

No migration. The solver is additive. Rollback is removing the module, the registration
entries, the options, and the documentation. No data or schema changes.

## Open Questions

None that change the specs or the task breakdown. The plan's remaining choices (dense symmetric
array, reuse `--alpha`, `epochs = 1000`, `stagnation_epochs = 200`, `auto_expand_with_nn`) are
recorded as decisions above.
