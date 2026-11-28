# Proposal

## Why

The published `tabu_search` solver is worse than plain `2opt` on nine of the twelve Tier A
instances: att48 is +15.55% against +3.11%, berlin52 +18.50% against +11.18%, eil76 +18.77%
against +4.28%, kroA100 +28.94% against +13.71%, gr120 +33.42% against +15.15%, ch150 +24.53%
against +10.14%, a280 +21.48% against +10.04%, dsj1000 +31.91% against +13.43%, and gr17 +0.48%
against 0.00%. The three exceptions are burma14, ulysses16 and ulysses22, where the old solver
already beats `2opt` and sits at 0.00%, 0.09% and 1.74%. Its inner loop samples random city
swaps, accepts the first improving candidate, and keeps whole tours in the tabu list, so it is a
stochastic hill climber rather than a 2-opt tabu search. It does not implement the paper's Knox
1994 variant either: there is no 2-opt move, best-improvement selection, edge memory, tenure, or
aspiration. The interactive explainer already animates 2-opt moves and the page describes the
textbook tabu search, and the Knox variant used as the comparison baseline by Voudouris and Tsang reaches
0.0% to 1.31% on comparable instances (Voudouris 1997, section 3.6.3 and Table 3.4). The gap is
the implementation, not the algorithm.

The rewrite makes the published numbers credible and makes the solver match its own page and
explainer. The bar is asymmetric:

- **Quality must improve.** No median gap may regress by more than 0.1 points. Every instance
  must be at or below `2opt`. The seven large instances where the old gaps are 18.5% to 33.4%
  (berlin52, eil76, kroA100, gr120, ch150, a280, dsj1000) must improve by at least 5 points and
  end below 10%.
- **CPU and memory may regress inside the envelope.** Every run must finish before 300 seconds,
  and peak RSS must stay at or below 512 MB and at most 256 MB above the pre-change baseline for
  that instance.

The design keeps the Pareto set of tabu ideas: 2-opt best improvement, edge memory, new-best
aspiration, and dynamic tenure. It leaves out the paper's both-added-edge conjunction, per-edge
aspiration values, and 200,000 fixed scans. The 50,000-iteration stagnation plateau is the
primary stop; the 280-second internal deadline returns the best tour before the 300-second
harness limit.

## What Changes

- **BREAKING** Replace the `tabu_search` inner loop with a full 2-opt best-improvement tabu
  search:
  - scan every `i < j` reversal move and choose the best admissible move even when it worsens
    the current tour;
  - keep the two removed edges in tabu memory; a candidate is tabu when either added edge is
    tabu;
  - use a tenure of about `0.2n` to `0.3n` iterations, randomized and periodically redrawn
    during the search;
  - allow a tabu move when it produces a new global best;
  - break equal-best ties at random;
  - track and return the best tour seen under the true cost, with an `f64` cost and a
    floating-point epsilon.
- Add `TabuOptions` with tabu-specific defaults: `epochs = 0` (no total iteration cap),
  `stagnation_epochs = 50_000` (primary stop), and `max_seconds = 280.0` (safety stop below the
  300-second harness limit). Expose `max_seconds` through the CLI, a `[tabu]` TOML table, and
  the API. The API applies a 10-second default to every tabu request, including a bare request
  with no `configs`, and rejects values above 30 seconds; the WASM bridge uses 5 seconds; the Qt
  GUI gets a tabu options arm.
- Keep the solver id `tabu_search`, its alias, its page, and the nearest-neighbour pipeline
  seed.
- Remove the proposed fixed 10,000-city guard. Use a dense cache and the full scan while the
  cache fits the surface budget: 256 MB for the CLI and benchmark, 64 MB for a deadline of 30
  seconds or less (API and WASM). The CLI/benchmark limit is about 4,700 cities with the `f32`
  distance and `u64` expiry arrays. Switch to a bounded 256-move sample above the budget, and
  document that the sampled path is a safety valve with near-NN quality.
- Update the algorithm page: version 2.0.0, a changelog row, the corrected complexity, the
  options and defaults, the ignored `plateau_epochs` and `n_nearest`, the sampled fallback, and
  the Qt/WASM budget notes.
- Add `bench/baseline/tabu-pre-rewrite.jsonl` and `scripts/check-benchmark-regression.py`. The
  script checks quality, CPU, and memory against the pre-change baseline; its thresholds are
  arguments and its synthetic fixtures are committed.
- Add a cheap throwaway prototype and the research note before the production code, so the
  plateau, deadline, and delta-rate constants are measured rather than assumed.
- Add a dated addendum to the GLS note, a lessons entry, and an ADR for the first wall-clock
  budget in the solver library.
- Re-run and publish the Tier A benchmark for tabu, keeping `deterministic: false` and recording
  the mixed-tree exception required by the benchmark-solver guard.

Not in scope: the paper's 200,000-iteration deep run, deterministic output, a second tabu
solver, a nearest-neighbour candidate-list neighbourhood, and new tenure or neighbourhood
options.

## Capabilities

### New Capabilities

- `tabu-search`: the symmetric-TSP tabu solver's move set, memory and aspiration, seeding,
  budget and time limit, large-instance fallback, non-determinism, options, resources,
  registration, and Tier A quality.

### Modified Capabilities

None.

## Impact

- Root `teeline` crate: `src/tsp/tabu_search.rs` (inner loop, distance cache, tabu memory,
  clock, tests), `src/tsp/mod.rs` (`TabuOptions`, `SolverInfo`, `AppOptions::tabu`, the dispatch
  arm), and `src/config.rs` (`[tabu]`, the config guard).
- `teeline-cli`: `--max-seconds` and the `CliArgsProvider` arm.
- `teeline-api`: `TabuConfig.max_seconds`, a 10-second default and 30-second cap, removal from
  the top-level heuristic match, and the OpenAPI schema.
- `teeline-wasm`: a 5-second tabu `build_opts` arm, a tabu `params_for_solver` entry, and the
  version bump.
- `teeline-qt`: a `TabuSearch` arm in `build_app_options` and tabu defaults in `Main.qml`.
- `teeline-web`: the `SOLVER_META.tabu.complexity` string in `nav-data.ts`.
- `bench/baseline/tabu-pre-rewrite.jsonl`, `scripts/check-benchmark-regression.py`, and
  `bench/solvers.json` notes; the published shard is the deliverable, while
  `bench/runs/tier-a.jsonl` is git-ignored.
- `docs/algorithms/tabu-search.md`: version, description, options, complexity, changelog.
- `docs/research-notes/tabu-search.md`, the GLS addendum, `docs/research-notes/lessons.md`, and
  the wall-clock ADR.
- No `teeline-web` explainer change, because it already animates 2-opt moves; the solver-index
  complexity string does change.
