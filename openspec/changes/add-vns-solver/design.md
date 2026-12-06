# Design

## Context

See `proposal.md` for motivation and `docs/research-notes/vns.md` for the research evidence,
including the C1 shake ablation and the C2 equal-width `lk` control. The implementation plan
with the measured prototype numbers is `docs/research-notes/plans/vns.md`.

The solver lives in the root `teeline` crate and must follow the single dispatch path
(`Solvers` -> `solve_with_context`). Two existing modules matter:

- `src/tsp/candidate_list.rs` builds candidate lists either from city coordinates with a
  KD-tree or from a distance matrix, and defines `MIN_CANDIDATE_K = 16`, which the standalone
  solvers apply as a floor. The list builder itself only caps the width at `n - 1`; `vns` uses
  the requested width as given so the 10/16/20 sweep measures distinct configurations.
- `src/tsp/lin_kernighan.rs` owns `double_bridge`, `pub(crate)`, and the seeded `StdRng`
  pattern. `lk`'s results depend on its RNG call sequence.

`two_opt` and `or_opt` each rebuild candidates and route positions on every `solve` call.
`two_opt` is best-improvement on its candidate path (first-improvement on the full scan), scores
moves with the f64 `two_opt_move::delta` against `-1e-6`, and has evaluated the closing edge
since #856 (issue #852). `or_opt` is best-improvement with f32 deltas behind a `-1e-3` threshold
and skips segments that wrap position 0. The per-call rebuilds and the improvement strategy make
them a poor fit for an inner kernel of a shake loop.

## Goals / Non-Goals

**Goals:**

- A GVNS solver whose shake schedule is the measured configuration, with a minimal option
  surface.
- In-place descent kernels that make one iteration cheap enough for the 2000-shake default on
  n up to a few thousand.
- Seeded runs that are bit-identical, with no wall-clock stop.
- Uniform behaviour on coordinate metrics and EXPLICIT matrices, and on sparse city IDs.

**Non-Goals:**

- Don't-look bits, a dirty-region queue, or any adaptive stopping rule. They change results
  and were not measured.
- A configurable `k_max`, shake type, or or-opt segment length. C1 fixed the schedule.
- A time-cap option. It would break seeded bit-identity under load.
- A size guard. Memory is O(n·k); large instances stay with `sfc` and `popmusic`.
- A VNS explainer. That is a separate follow-up through the explainer workflow.

## Decisions

### GVNS with a VND, not VND-only and not a fixed double-bridge

The solver runs a variable-neighborhood descent over candidate-list 2-opt and or-opt, and
shakes the best tour with k = 1..3 disjoint reversals and a double-bridge at k = 4, resetting
k on strict improvement.

Alternatives considered:

- **VND only.** This is what the issue described, and it is not VNS. It stalls in the first
  local optimum: VND-only was 5.7% behind GVNS on dsj1000 and worse than the static pipeline on
  berlin52, kroA100, and a280.
- **Always double-bridge.** Rejected by C1: escalating shakes beat it by 1.48% on kroA100 and
  1.70% on a280 at 2000 shakes, and by 1.62% and 0.89% on dsj1000.
- **3-opt in the descent.** Analytically pruned: a 3-opt optimum is already 2-opt and or-opt
  optimal, and `3opt` times out on dsj1000.

### Dedicated in-place kernels instead of per-shake `solve` calls

The tour is a `Vec<usize>` of dense positions that is converted from and to city IDs once per
solve. The descent reverses and relocates in place, keeps an inverse position array
consistent, and scores moves in f64.

Alternatives considered:

- **Call `two_opt::solve` and `or_opt::solve` per shake.** Rejected: each call rebuilds
  candidates and positions, neither matches the measured first-improvement descent, and
  `or_opt` still skips wrapping segments.
- **drain/splice or-opt with a full position rebuild.** Acceptable but O(n) per move; the plan
  prefers expressing each relocation as a sequence of reversals through the existing
  `reverse_segment_with_pos` primitive.

### The descent treats the tour as cyclic

The 2-opt move set includes the closing edge `(tour[n-1], tour[0])`, and or-opt segments may
straddle position 0. The closing edge is not a fix: `two_opt` has covered it since issue #852
(PR #856), and the `vns` kernel has to match that move set rather than the prototype's.
Wrapping or-opt segments are still skipped by the standalone `or_opt`; the `vns` kernel indexes
segments modulo `n`, and closing that gap in `or_opt` is a follow-up outside this change.

### Candidate lists built once per solve

Coordinates use `CandidateList::build` (KD-tree); EXPLICIT instances use
`build_from_distances`. A scratch buffer turns a city's candidates into route positions.

The KD-tree ranks candidates by raw Euclidean distance, which is approximate for GEO, ATT, and
CEIL_2D; every move is still scored with exact distances. Building once removes the prototype's
O(n²) matrix copy and O(n² log n) neighbour sort on coordinate instances.

### Determinism through a single seeded generator and an iteration stop

One `StdRng` seeded from `seed` or from system entropy drives the shakes only. The search
order is deterministic: candidate rows are sorted and deduped, scanning is by ascending route
position, and no hash iteration or thread scheduling affects the result. Acceptance compares
incremental f64 costs against `EPS = 1e-9`, and the final `Solution` recomputes the cost
through the distance source.

The stop is iteration-based on purpose. `deterministic` in `bench/solvers.json` stays `false`
because the default is unseeded; the seeded evidence is recorded in `notes`.

### Minimal option surface

`VnsOptions` carries `epochs` (2000), `stagnation_epochs` (0), `n_nearest` (10, applied as
given with no floor), and `seed: Option<u64>`. Validation rejects `n_nearest = 0` and a run
with both stops at zero.
`[vns]` rejects `plateau_epochs` and `platoo_epochs` as unknown keys rather than accepting a
silent no-op, and the algorithm page documents `--plateau_epochs` as ignored. This is a
deliberate departure from the other solver tables, which all accept both keys; a key that is
accepted but never read is worse than a parse error. The CLI keeps the current behaviour: the
flag is global and shared by every solver, so rejecting it only for `vns` would special-case
the argument parser and break command lines copied between solvers. The TOML table is
per-solver, so an unknown key there is unambiguous.

`VnsOptions::from_cli` builds from `VnsOptions::default()` field by field, following
`GlsOptions::from_cli`. A struct-update spread over `HeuristicOptions::from_cli` is what puts
the CLI `lk` path at `n_nearest = 3`; that bug gets its own PR.

### Registration path and module name

The solver is `Solvers::VariableNeighborhoodSearch` in `src/tsp/vns.rs`, registered through
every surface in `docs/patterns.md`: `FromStr`, `variants()`, `all_meta()`, `SOLVER_LIST`
(27 to 28 entries), `solve_with_context`, `auto_expand_with_nn`, `[vns]` TOML, CLI, API,
WASM, web index, and benchmark metadata. The canonical name is
`variable_neighborhood_search`; the module stays short.

### Evidence protocol for the accepted claim

The benchmark is not just a gap table. It is the agreed protocol from the plan:

- Tier A `meta` cells at the default options, 5 unseeded runs, 300 s budget.
- A rerun of `lk --n_nearest 10` and `gls` on kroA100, a280, and dsj1000 on the same machine,
  so the published comparison is not cross-machine.
- An `n_nearest` sweep (10, 16, 20) before the default is frozen, with the default changed
  only if 10 is no worse in median quality and faster.
- att532 as a one-off comparison, outside Tier A.
- The dsj1000 wall time decides whether a time claim is allowed at all (only below a 127 s
  median). The earlier "beats `lk` by about 6%" figure came from the CLI `n_nearest = 3`
  default and must not be quoted.

## Risks / Trade-offs

- **The kernels duplicate move logic that already exists in `two_opt` and `or_opt`.** → The
  kernels exist only to serve the shake loop; tests assert incremental deltas equal recomputed
  cost, and the cyclic move-set tests pin the intended differences (first-improvement, and
  wrapping or-opt segments).
- **A narrower width could lose quality.** → Resolved by the sweep: 10 was no worse in median
  quality and faster than 16 and 20 on kroA100, a280, and dsj1000, so it is the default. If a
  later benchmark contradicts it, report that and return to the reviewer rather than silently
  switching.
- **dsj1000 may exceed the 150 s mark in Rust.** → Report the measurement and keep the
  iteration budget; do not add a wall-clock stop.
- **The KD-tree ranking is approximate on GEO, ATT, and CEIL_2D.** → Exact distances score every
  move, and att532 verifies the effect on an ATT instance.
- **Moving `double_bridge` to a shared module would change `lk`.** → Reuse it in place as
  `pub(crate)`; a move is allowed only if the `lk` RNG sequence is unchanged.
- **Two kernels with f64 deltas can accumulate error over 2000 shakes.** → Costs are recomputed
  through the distance source for the returned solution, and the delta tests bound the drift.

## Migration Plan

- Additive change: a new solver variant and a new `[vns]` table; no existing option, config
  key, or response shape changes.
- `teeline-wasm` takes a version bump for the new algorithm and its component test.
- Rollback is a revert of the implementation PR; no persisted data or published schema depends
  on it.
- Documentation ships in the same PR: the algorithm page starts at version 1.0.0, the README
  and `docs/wasm.md` rows are added, and `docs/algorithm-candidates.md` moves `vns` from
  `accepted` to `implemented` after the merge.

## Open Questions

None that affect the specs, the approach, or the task breakdown. The plan's deferrals
(don't-look bits, `improve-lk`, the `lk` CLI default bug, the explainer) are tracked as
follow-ups outside this change.
