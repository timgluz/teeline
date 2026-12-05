# Design

## Context

See `proposal.md` for the user story and the measured behavior. PSO and GSA take
`HeuristicOptions` directly; FPA and GLS embed it as `opts.heuristic`. All four end their solve
with `two_opt::solve` over the best tour. The CLI and TOML parsers for `HeuristicOptions` are
shared; FPA and GLS duplicate the heuristic fields in their own table parsers. The API and WASM
build solver options through adapters over the same structs.

## Goals / Non-Goals

**Goals:**

- One opt-out that disables the final 2-opt polish in the four affected solvers.
- Default `true`; existing results and benchmarks unchanged.
- The flag is available on CLI, TOML, and API; the pipeline can use it per stage.
- Tests prove the raw result is returned when disabled and the polished result is unchanged by
  default.

**Non-Goals:**

- Disabling `memetic_eax`'s internal 2-opt polish, which is part of its algorithm.
- Changing `two_opt` itself or the explicit `2opt` stage.
- A per-solver flag on every solver; the shared heuristic option is enough.
- A WASM flag in v1; WASM keeps the default.

## Decisions

1. **Put `polish` on `HeuristicOptions`, default `true`.** PSO and GSA already pass
   `HeuristicOptions`; FPA and GLS embed it. One field avoids four copies and follows the
   existing option model. Other solvers accept the field but ignore it; the docs state that it
   only affects the four final-polish solvers.
   - Alternative considered: add `polish` to `FPAOptions` and `GlsOptions` and introduce
     `PSOOptions`/`GSAOptions` wrappers. Rejected: four parsers and four surfaces for one flag.

2. **Only gate the final `two_opt::solve` call.** In each solver, when `polish` is false, build
   the `Solution` from the pre-polish best tour and send the same `PathUpdate` and `Done`
   progress messages. Do not touch the search loop, seeding, or epoch behavior.
   - GLS stores positions; convert through the city-ID map before constructing the `Solution`.
   - The `pre_polish_gbest` trace fields already exist in FPA and GSA; use them as the record.

3. **Use the common `--no-polish` flag and the `polish` TOML key.** Add `Arg::new("no_polish")`
   with `ArgAction::SetTrue` to the shared heuristic arguments; `HeuristicOptions::from_cli`
   sets `polish = !args.get_flag("no_polish")`. `HeuristicOptions::from_toml` accepts `polish`;
   FPA and GLS `from_toml` add the same key because they parse heuristic fields directly. The
   API config adapter maps the same field. The pipeline's per-stage TOML tables inherit the
   parser.
   - Alternative considered: a top-level `AppOptions` flag. Rejected: the dispatch would need a
     new context parameter, and a per-stage toggle is more precise.

4. **Keep the default path bit-identical.** No search code changes when `polish` is true. The
   existing benchmark rows and pages stay valid; no rebaseline is required.

5. **Test the gate, not just the parser.** Use GLS for a deterministic polished-vs-unpolished
   assertion. For PSO, GSA, and FPA, seed the solver and compare the two modes; assert the
   unpolished result is the pre-polish best and is not the polished result. Add CLI/TOML/API
   parsing tests and a pipeline test that shows an explicit `2opt` stage is the only polish.
   - A small fixture where the final polish improves a crossed tour is enough; the solver-level
     tests can use the existing small-instance helper.

6. **Document the scope and the pipeline use case.** PSO, GSA, FPA, and GLS pages get the flag
   and an example `pipeline(nn, pso, 2opt)` with `polish = false`. The pipeline docs explain
   that the implicit polish is now opt-out and that the explicit stage is the auditable option.
   `memetic_eax` and `two_opt` pages state that the flag does not apply.

## Risks / Trade-offs

- **A shared flag that some solvers ignore.** [Risk] Users may expect `--no-polish` to change
  every solver. [Mitigation] The docs and CLI help say it applies to the four final-polish
  solvers; other solvers accept it as a no-op.
- **Struct literal updates.** [Risk] `HeuristicOptions` has many explicit literals; adding a
  field can break them. [Mitigation] Add `polish: true` or use `..Default::default()` in each
  literal; the compiler catches every miss.
- **FPA/GLS duplicate parser drift.** [Risk] Their table parsers can forget the new key.
  [Mitigation] Add `polish` to both parsers and a test for each.
- **API compatibility.** [Risk] A new API field could be required for older clients.
  [Mitigation] Optional with default `true`; absent means polished.
- **GLS progress/cost mismatch.** [Risk] Returning positions as city IDs can produce an invalid
  tour if the conversion is wrong. [Mitigation] Use the existing `to_city_ids` helper and add a
  valid-permutation test.

## Migration Plan

1. Add the field and parsers, then the per-solver gates.
2. Add the tests and docs in the same change.
3. No data migration. Default behavior is unchanged; release notes describe the opt-out.

## Open Questions

- Should WASM expose `polish` in v1? Recommended: no; keep the default and add it later if the
  web client needs it.
- Should `memetic_eax` get a separate polish switch? Recommended: no; its polish is part of the
  crossover algorithm and is out of scope.
- Should the flag be named `--no-polish` or `--disable-polish`? Recommended: `--no-polish`,
  matching `--no-seed`.
