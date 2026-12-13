# Design

## Context

See proposal.md for why. The accepted plan, `docs/research-notes/plans/sisr-tsp.md`, fixes the
algorithm, constants, seeding, option surface, and gates. This design records how those
decisions land in the codebase. It does not reopen them.

Current state that shapes the approach:

- `vns` (#862, archived as `2026-12-06-add-vns-solver`) is the registration reference. It
  touched more than the four points in `docs/patterns.md`: `variants()`, `SOLVER_LIST` (now
  sized 29), `auto_expand_with_nn`, `src/config.rs`, the CLI, the API, WASM, the web nav, and
  `bench/solvers.json`.
- `HeuristicOptions` already carries `epochs`, `seed`, and `verbose`, and the CLI already has
  `--epochs`, `--seed`, and `--no-seed`. No new flag is needed.
- `DistanceSource` exposes `city_id2pos` and `pos2city_id`. City IDs are not positions.
- The published Tier A `or_opt` row (20,754,002 in 95.9 s) predates #670. The shipped `or_opt`
  gives 20,921,296 in about 1 s. Every comparison here uses a same-machine rerun.
- dsj1000 lives only in git-ignored `data/tsplib/`, so it can appear in benchmark runs and
  ignored, env-gated harnesses but never in a CI test.

## Goals / Non-Goals

**Goals:**

- A production solver that is mechanically the prototype's `B1` on the repo's distance source.
- Bit-identical seeded runs under load, from an iteration-only stop and a fixed RNG draw order.
- Gate evidence (gate 1, the blink ablation, determinism) produced from the Rust build before
  the Tier A publish.

**Non-Goals:**

- Matching the prototype's routes bit for bit. The prototype used a dense `f32` matrix that
  differs by one unit from repo-metric rescoring.
- Beating `vns`, `gls`, or `eax`. Their gap is reported, not targeted.
- A candidate-list insertion. Gate 2 governs a later change, not this one.

## Decisions

### D1. Algorithm and constants are fixed as measured

The loop is the plan's `STRING_RUIN_RECREATE` pseudocode. Four module constants carry
why-comments that cite the measured `B1` configuration: `MAX_STRING_LEN = 10` (clamped to
`n - 3`, which keeps at least three cities so every insertion delta is defined),
`BLINK_RATE = 0.01`, `T0_FACTOR = 0.2`, and `TF_FACTOR = 0.002`. Cooling is
`T = T0 * (Tf / T0)^(k / epochs)`, computed only when `T0 > 0`.

*Alternatives rejected by the research:* making any of these options (lesson 10), the `B2`
two-string removal, the `B3` hybrid with uncrossing, `B4` ALNS, uniform-random removal (lost
4/4), and greedy acceptance (lost 4/4).

### D2. Full O(n) insertion scan through `DistanceSource`

Every removed city is scored against every edge of the partial cycle with
`d(a, c) + d(c, b) - d(a, b)`, in edge-index order, through the problem's distance source.
This is exact on every metric including `EXPLICIT` and needs no candidate structure. Memory
stays O(n) on coordinate instances.

*Alternatives:* a `CandidateList` insertion (deferred behind gate 2) and the prototype's dense
`n * n` `f32` matrix (O(n²) memory for no measured gain).

### D3. Dense-position working state with no per-iteration allocation

Convert the seed once to positions, hold `current`, `best`, one `scratch` tour, and one
removed-city buffer of capacity 10, and convert back with `pos2city_id` at the end. Track
`cost(current)` in `f64` from the removal delta plus the insertion deltas. The final
`Solution` recomputes the total through the distance source as usual.

### D4. RNG draw order is part of the contract

One `StdRng` from `rng::seeded_rng(seed)`. Per iteration, in this order: string length, start
index, Fisher-Yates shuffle of the removed cities, one blink draw per edge in scan order for
each insertion, and one acceptance draw only when `delta > 0`. Progress messages never touch
the RNG. Reordering these draws requires re-running the determinism evidence.

### D5. Seeding and degenerate handling

- The pipeline's `init_tour` is validated with `validate_tour`. An invalid tour logs a warning
  and falls back to `nearest_neighbor::solve` with default options. A supplied valid tour sets
  `seed_cost`.
- `n = 0` returns the empty `Solution` and sends `Done` (the `vns` pattern). `n = 1..3`
  returns the seed. `n = 4..7` runs with the clamped string length.
- An all-zero `EXPLICIT` matrix gives `T0 = Tf = 0`. Any `T <= 0` uses greedy acceptance, so
  `exp(-delta / 0)` and `(Tf / T0)` with `T0 = 0` are never evaluated.

### D6. Option surface

`RuinRecreateOptions { heuristic: HeuristicOptions }` with `Default` setting `epochs = 300_000`.
`validate()` calls `HeuristicOptions::validate` and rejects `epochs == 0`. `from_cli` builds
from `RuinRecreateOptions::default()` field by field, never from a `HeuristicOptions::from_cli`
spread, so the generic defaults do not leak in. The `[ruin_recreate]` TOML table accepts
`epochs`, `seed`, and `verbose` and rejects the others as unknown keys, including the legacy
`platoo_epochs` spelling. The API exposes a flat `RuinRecreateConfig { epochs, seed }`, and
omitted fields keep the defaults. The WASM bridge uses the defaults with seed `None` and needs
no WIT change.

**API work bound.** `make_app_options` rejects a `ruin_recreate` request whose resolved
`epochs` is outside `1..=MAX_API_EPOCHS`, with `MAX_API_EPOCHS = 300_000`. The error message is
`ruin_recreate.epochs must be in 1..=300000 (got N)`. This follows the `memetic_eax` pattern in
`teeline-api/src/services/tsp_service.rs`, which bounds `epochs <= 100_000`. `softassign`
bounds its schedule work, `tabu` bounds `max_seconds <= 30.0`, and `gls` freezes `max_cities`
at the default. All of them follow the same rule: the API has no solve timeout, so
client-supplied work is bounded where the options are built.

- The cap equals the CLI and TOML default, so an omitted field and the largest accepted value
  run the same measured budget, about 30 s per stage on dsj1000 in the prototype. Clients may
  lower the budget but not raise it. A separate, lower API default (the `tabu` pattern) is not
  used, because no budget other than 300,000 was measured and the API would then publish
  results at an unmeasured setting.
- The cap is a separate constant in `tsp_service.rs`, not derived from
  `RuinRecreateOptions::default()`. If gate 1 raises the library default, a unit test
  (`ruin_recreate_api_cap_matches_default`) fails until the cap is reviewed and moved in the
  same PR. The cap therefore never silently diverges from the measured default.
- The bound is on iterations only. Work also scales with `n`, and the API has no city cap for
  any solver. That cross-solver gap is pre-existing and out of scope here.

### D7. Test-only blink hook, no public blink option

The `gamma = 0` ablation and the zero/one-blink unit tests need to vary the blink rate. They
do it through a private `solve_inner(..., blink_rate: f64)` used by `solve` with `BLINK_RATE`.
A `#[cfg(test)]` unit test can reach it. The ablation harness is an `#[ignore]`d unit test in
`src/tsp/ruin_recreate.rs` (`blink_ablation`). It reads instance paths from the
`TEELINE_RR_ABLATION_INSTANCES` environment variable and prints one row per instance, arm, and
seed. It skips when the variable is unset, so CI never reads `data/`.

*Why not a cargo example or a `#[doc(hidden)] pub fn`:* both would add a second public entry
point to a solver, which conflicts with the constitution's one-dispatch rule.

### D8. Registration and seeding classification

`ruin_recreate` joins `auto_expand_with_nn`, not `auto_expand_with_shuffle`. Every measured run
started from `nn`, and the temperatures scale from the seed. The doc comment on
`auto_expand_with_nn`, which now describes monotone hill-climbers and tabu, is updated to admit
a warm-started annealing metaheuristic. `SOLVER_LIST` grows from 29 to 30. The solver gets no
`preflight_solver_size` guard.

### D9. Gate execution

Gate 1, the blink ablation, and determinism run on the committed implementation branch from
`cargo build -p teeline-cli --release`, on one machine in one session, under explicit
`timeout` caps (10 s berlin52 and kroA100, 20 s a280, 60 s dsj1000). Each row logs the command,
exit status, wall, and cost. The logs go into the PR and are appended to the research note
after merge. The Tier A publish follows `.agents/skills/benchmark-solver/SKILL.md` with the
new-solver mixed-tree exception recorded, because registration changes `src/tsp/mod.rs`.

### Decisions fixed from the plan's open questions

| # | Question | Fixed answer |
| --- | --- | --- |
| 1 | Name and aliases | `ruin_recreate`; aliases `ruin-recreate`, `rr`; display "String Ruin and Recreate"; no `sisr` alias; candidate ID stays `sisr-tsp`. |
| 2 | Maximum string length | Constant 10, clamped to `n - 3`; not an option. A length sweep is a follow-up only if Tier A suggests it. |
| 3 | Insertion scan | Full O(n) scan for all `n`. A candidate list is a later change behind gate 2. |
| 4 | Blink | Constant 0.01. The ablation decides only the page claim. A removal is a follow-up behaviour change with a page version bump. |
| 5 | Default budget | `epochs = 300,000`, fixed, independent of `n`. Gate 1 may raise it if the 3 of 4 floor fails, keeping dsj1000 well inside 300 s, with no wall-clock stop and no `n`-scaled formula. No Tier A gap is claimed before measurement. |
| 6 | Explainer | Separate PR after the solver merges and Tier A is published. |
| 7 | `init_tour` exposure | Consumed from the pipeline only; no separate API or WASM field; invalid falls back to `nn`. |
| 8 | Stagnation or plateau stop | None. |
| 9 | Temperatures for non-`nn` seeds | Scale from the supplied seed's cost; report `sfc` and `insertion` pipeline costs in the PR. |
| 10 | Size guard | None. The page states `O(epochs · L · n)` and points to `sfc` and `popmusic` for very large inputs. |
| 11 | Module file | `src/tsp/ruin_recreate.rs`. |

## Risks / Trade-offs

- [The 300,000 default was never measured as one fixed production value on the Rust build] →
  Gate 1 measures it before the publish. It may raise the fixed default within the `meta`
  budget, and a miss is investigated in the PR, not recorded as the target.
- [The about-1 s dsj1000 row loses to `or_opt` on the Rust build] → Stop and return to research.
  The budget is not raised to rescue the row.
- [Rust-build wall time differs from the prototype, so 9,700 iterations is not about 1 s] →
  Recalibrate the iteration count on the Rust build so the median wall is about 1 s, and record
  the calibrated count with the row.
- [dsj1000 at 300,000 epochs runs near 30 s and slows under load] → The stop is iterations, so
  results stay bit-identical. The 60 s gate timeout and the 300 s Tier A budget leave headroom.
  Log the actual wall.
- [The 1% blink turns out not to help] → The default stays 0.01 in this change. If
  `gamma = 0` wins at least 3 of 4 medians, open a follow-up behaviour change.
- [Publishing one solver after `src/tsp/mod.rs` changed mixes builds in the tree] → Record the
  new-solver exception and get `sd-build-reviewer` approval before `sd-publisher` uploads.
- [An API client pins a worker with a huge `epochs`] → `make_app_options` rejects `epochs`
  above 300,000 (D6), and a unit test covers the rejection.
- [`f64` incremental cost drifts from the recomputed tour length] → A unit test checks the
  drift after many iterations, and the final `Solution` always recomputes its cost.

## Migration Plan

Additive. No existing solver, option, or output changes. Rollback is a revert of the
implementation PR and removal of the `ruin_recreate` shard from the published tree.
