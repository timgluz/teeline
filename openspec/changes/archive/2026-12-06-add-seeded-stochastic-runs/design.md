# Design

## Context

See `proposal.md` for the motivation and `specs/rng-seeding/spec.md` for the contract.

The current options model has three seed locations: `VnsOptions::seed`, `LKOptions::seed`, and `MemeticEaxOptions::seed`. Everything else that needs randomness calls `rand::rng()` inside `solve` or inside a helper. `HeuristicOptions` is the shared struct for PSO, GSA, stochastic hill, random shuffle, and the embedded heuristic block of SA, GA, CS, FPA, ACO, and Tabu. SOM has its own option struct. The CLI already has a global `--seed` flag, but only the three solvers above read it.

The main constraint is that `AppOptions` is the config container, while each solver function receives only its own option struct. A single top-level seed would therefore require changing every solver signature or adding a new context parameter. The shared heuristic struct is the narrowest existing seam.

Two build surfaces sit outside the Cargo workspace: `teeline-wasm` and `teeline-qt`. Both construct `HeuristicOptions` explicitly, so both need literal updates even though neither gets a user-facing seed option in this change.

## Goals / Non-Goals

**Goals:**

- One shared optional RNG seed field, plus a SOM-specific field, covering every solver that does not already have one.
- Deterministic replay for iteration-bounded runs, through the CLI, TOML, and API.
- Explicit RNG flow: no hidden thread-local or global generator.
- Default behaviour and benchmark rows unchanged.

**Non-Goals:**

- A seed UI in WASM or Qt. Both keep system entropy in this change.
- Removing or migrating the existing `VnsOptions`, `LKOptions`, or `MemeticEaxOptions` seed fields.
- Making wall-clock-bounded Tabu runs bit-identical. The deadline is a product feature and its stopping point is intentionally time-dependent.
- Reclassifying Fourier. It uses no RNG, so it stays out of scope; the CLI will still prepend a seeded `shuffle` stage when it auto-expands Fourier.
- Changing the `rand` dependency or promising stream stability across `rand` versions.

## Decisions

1. **Put the shared RNG seed on `HeuristicOptions` and add one to `SOMOptions`.** PSO, GSA, stochastic hill, and random shuffle use `HeuristicOptions` directly; SA, GA, CS, FPA, ACO, and Tabu embed it. SOM is the only stochastic solver that does not embed it, so it gets its own field.
   - Alternative considered: add a `seed` field to every solver option struct and add wrappers for the four solvers that use `HeuristicOptions` directly. Rejected: four new structs, four parser surfaces, and a larger dispatch change for one field.
   - Alternative considered: a top-level `AppOptions::seed` passed to every solver. Rejected: it changes every solver signature and duplicates the existing per-solver seed fields.

2. **Use one `StdRng` per solver run, created by a shared helper.** `seeded_rng(seed)` returns `StdRng::seed_from_u64(seed.unwrap_or_else(rand::random::<u64>))`. This matches the existing VNS, LK, and EAX implementation, so all seeded solvers use the same generator type and seed-to-stream mapping.
   - Alternative considered: `SmallRng`. Rejected: faster, but its algorithm and stream are not the project's existing choice.
   - Alternative considered: keep `rand::rng()` and seed the thread-local generator. Rejected: the library runs in parallel tests and a multi-threaded API, so thread-local state would be shared by unrelated runs and would make tests order-dependent.

3. **Thread `&mut impl Rng` explicitly through helpers.** `Route::shuffle`, `Route::random_successor`, the `random_position_pair` sampler, the GA population and mutation methods, the private `ordered_crossover`/`random_selection` helpers and the solve-loop `probability()` calls, the SA acceptance test, and the CS and Tabu inner functions currently create their own generators. Add `_with` variants for the public `Route`, `TspPopulation`, and `TspGenotype` methods and keep the existing entropy wrappers for callers that do not need seeding. Private helpers change signature directly.
   - Alternative considered: change the existing public method signatures. Rejected: source-breaking for external callers and unnecessary when an additive `_with` method is enough.
   - Alternative considered: seed only the solver's top-level RNG and leave nested helpers on `rand::rng()`. Rejected: that is not reproducible, and it is exactly the current bug.

4. **The CLI's global `--seed` applies to every stage that honours it.** The automatic `shuffle` prefix is a real stage, so it inherits the same seed. TOML and API stages can set different seeds per stage. This makes `teeline solve pso --seed 7` reproducible end to end, not just from the PSO stage onward. The `pipeline --config` path is different: it builds stages from the config, so it uses only per-stage seeds and rejects a global `--seed` rather than silently ignoring it.
   - Alternative considered: derive per-stage seeds from one run seed with a counter. Rejected: more machinery than the problem needs, and per-stage config already covers the advanced case.
   - Alternative considered: domain-separate the auto-inserted shuffle seed (`seed ^ const`) to avoid correlated streams. Rejected for this change: the same seed on two stages is still reproducible, and the correlation is not a correctness bug. It stays a documented risk.

5. **Give LK a defined precedence rule and keep VNS flat.** LK keeps its solver-level `seed`; the solver uses `seed` first and falls back to `heuristic.seed` where the interface exposes both. If both are set to different values, `validate()` rejects the configuration and names both fields. In the API, `LkConfig` exposes the flat `seed` and the `heuristic` block. In TOML, `[stage.heuristic]` is rejected for LK by `src/config.rs`, so the flat `[lk].seed` remains the only TOML input; the fallback is an API and library rule. VNS keeps only its flat solver-level `seed` in its public CLI, TOML, and API surfaces, so there is no shared-seed fallback or conflict to expose there.
   - Alternative considered: migrate VNS and LK to `heuristic.seed` and delete their fields. Rejected for source compatibility. A later cleanup can still do it.
   - Alternative considered: add a nested `[stage.heuristic]` input for VNS and LK. Rejected: the pipeline loader deliberately rejects that table for both, and their TOML parsers use flat fields.

6. **Exclude wall-clock deadlines from the bit-identical guarantee.** A seeded Tabu run fixes the tie-break and tenure stream, but `max_seconds` decides how many iterations run. The guarantee is therefore conditional: a seeded run is bit-identical when no run reaches its deadline, and `max_seconds = 0` guarantees that. Two runs that both stop on `stagnation_epochs` or `epochs` before the deadline follow the same trajectory and match. The API always caps Tabu at a positive deadline, so seeded API Tabu is not promised to match. Tests use `max_seconds = 0` plus an iteration stop.
   - Alternative considered: replace the deadline with an iteration budget. Rejected: the wall-clock budget is a deliberate product feature for unpredictable instance sizes.

7. **Add the API fields where the config surfaces already exist.** `HeuristicConfig` gains `seed`, `SomConfig` gains `seed`, and `LkConfig` gains a flat `seed` alias. The LK mapping resolves the flat seed first and then `heuristic.seed`, matching the solver's precedence. A new flat `RandomShuffleConfig { seed }` exposes the seed without offering heuristic fields that shuffle ignores. `VnsConfig` and `MemeticEaxConfig` keep their existing flat fields. The API mapping copies `seed` through `map_heuristic_onto` and the manual VNS, SOM, LK, and shuffle mappings, and `make_app_options` must recognise both `shuffle` and `random_shuffle`.
   - Alternative considered: expose the seed only on the CLI and TOML. Rejected: the project's option model is symmetric across surfaces, and the API already exposes the other solver options.
   - Alternative considered: give `RandomShuffleConfig` a full `heuristic` block. Rejected: it would expose fields the solver ignores.

8. **Keep the unseeded path on system entropy.** `seed = None` resolves one entropy value and then uses the same `StdRng` for the whole run. This preserves the current non-deterministic behaviour and quality guarantees without changing any default.
   - No benchmark rebaseline is needed because no default code path changes its algorithm.

9. **Treat the release as a minor version, not a major.** Adding a public field to `HeuristicOptions` and `SOMOptions` is source-breaking for exhaustive literals, but the project's precedent treats new option fields as minor releases (for example `stagnation_epochs`). The release note should call out the source break and the CLI behaviour change (`--seed` is now parsed by every solver). Do not add a `!` commit by reflex.

10. **Validate the CLI seed once, before solver-specific parsing.** The `--seed` value is global, so the non-config `solve` path parses it once and returns an error for a negative or non-integer value before dispatch. This covers deterministic branches such as GLS, SFC, and insertion that bypass `HeuristicOptions::from_cli`. A valid seed remains a no-op for deterministic solvers. This keeps the validation requirement independent of whether a solver consumes randomness.

## Risks / Trade-offs

- **[Risk] Threading the generator through GA, SA, and the `Route` helpers touches many call sites.** → The compiler catches every missed call, and each solver gets a same-seed test before the next one is converted.
- **[Risk] Adding a public field to `HeuristicOptions` or `SOMOptions` breaks exhaustive struct literals outside the workspace.** → Update `teeline-qt` and `teeline-wasm` explicitly, mark the change as source-breaking, and use `..Default::default()` in tests. The CLI, TOML, and JSON surfaces otherwise add fields only.
- **[Risk] `cargo check --workspace` does not build `teeline-qt` or `teeline-wasm`.** → Add `task qt:check` and `task build:wasm` to the verification steps, not just the workspace check.
- **[Risk] The same seed on two pipeline stages correlates their random streams.** → Each stage still consumes its own generator, and TOML/API stages can set different seeds. Correlation is not a correctness problem, and the CLI's single-seed behaviour is the simpler default.
- **[Risk] Tabu with a deadline looks seeded but is not bit-reproducible.** → The spec, docs, and tests state the conditional guarantee, the test path uses `max_seconds = 0`, and the Tabu page records the API caveat.
- **[Risk] `pipeline --config` silently ignores the global `--seed`.** → The CLI rejects the combination before running any stage, the patterns section states the rule, and the task list covers the error path.
- **[Risk] `StdRng`'s stream can change with a `rand` major-version bump.** → Reproducibility is promised within a build and dependency set, matching the existing VNS, LK, and EAX docs. No cross-version promise is made.
- **[Risk] Seeding the automatic `shuffle` prefix with the same value as the solver changes the warm-start tour compared with an unseeded run.** → This is opt-in. Unseeded runs keep the current random stream.
- **[Risk] Fourier is classified stochastic for auto-expansion but uses no RNG.** → The seeded shuffle prefix makes `solve fourier --seed 7` reproducible even though the Fourier stage ignores its input. Log the classification in the backlog rather than changing it here.
- **[Risk] The WASM and Qt bridges stay unseeded while the CLI and API gain the option.** → Document both gaps and keep the clients on entropy; adding a seed UI is a separate change.
- **[Risk] TOML cannot express seeds above `i64::MAX`.** → The spec states the range, and the parser tests use `i64::MAX`.

## Migration Plan

1. Add `seed` to `HeuristicOptions` and `SOMOptions`, add the shared `seeded_rng` helper, and update every struct literal in the root crate, CLI, API, Qt, and WASM. Verify the workspace, `task qt:check`, and `task build:wasm`.
2. Wire the CLI, TOML, and API surfaces, including the LK precedence and conflict validation, solver-independent CLI seed validation, the flat `RandomShuffleConfig`, and the `LkConfig.seed` alias.
3. Convert the solvers in increasing order of refactor size: PSO, GSA, FPA, random shuffle, ACO, SOM, stochastic hill, CS, SA, Tabu, GA.
4. Add per-solver same-seed tests, the pipeline propagation test, the deterministic-solver ignore test, and invalid-seed tests for the deterministic branches that bypass the heuristic parser.
5. Update the algorithm pages, `docs/patterns.md`, `docs/wasm.md`, `README.md`, the CLI help, and the Fourier backlog note.
6. No data migration. Rollback is a revert of the field and wiring; unseeded behaviour is unaffected because the default is `None`.
7. This change lands as one PR. The task groups are implementation order, not separately releasable slices.
