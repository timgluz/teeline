# Iterated Local Search with Double-Bridge Perturbation

Issue: [#840](https://github.com/timgluz/teeline/issues/840). Status: declined.

Declined on 2026-12-05. The proposed solver already ships as `lk`. Record PR:
[#847](https://github.com/timgluz/teeline/pull/847).

## What was proposed

Issue #840 proposes a separate `ils-double-bridge` solver: iterated local search that wraps
2-opt or LK, applies a non-sequential 4-opt double-bridge kick when the local search stalls,
and keeps the best tour. It argues that Teeline has `lk` and `eax` but lacks the canonical
single-trajectory ILS baseline between them. The issue also proposes an explainer that
highlights the four cut edges and the cross-reconnection.

## Premise check

The issue's central premise does not hold.

`src/tsp/lin_kernighan.rs` already implements the loop:

1. `solve` starts from the nearest-neighbour tour, or from `init_tour` when the pipeline
   provides one.
2. It runs `lk_pass` to a local optimum.
3. For up to `LKOptions::heuristic.epochs` (default 100) iterations it calls `double_bridge`,
   runs `lk_pass` on the kicked tour, and keeps the new tour only when `dist < best_dist`
   (strict better acceptance).
4. It stops early after `platoo_epochs` (default 10) non-improving kicks.

`double_bridge` at `src/tsp/lin_kernighan.rs:538` cuts the tour at three random positions and
reorders the four segments, which is the standard non-sequential 4-opt double-bridge move.

`lk --max-depth=1` is the 2-opt version of that loop. At `max_depth = 1`, `find_lk_chain`
performs one add/remove pair and stops, so the inner optimizer is depth-1 2-opt moves
restricted to the `n_nearest` candidate list (default 5). `docs/benchmarks.md` already
publishes depth-1 numbers and labels the row `--max-depth=1 (2-opt + ILS)`.

The explainer also already ships. `teeline-web/src/explainers/lk.ts` ports `double_bridge` and
`computeILSFrames`; `lk.tsx` draws the cut points as red dashed circles and labels the step
"Double-bridge kick applied". `docs/algorithms/lin-kernighan.md` has `hasExplainer: true` and
calls the solver "Lin-Kernighan ILS".

The issue asks for a solver and an explainer that exist. The ILS lives inside `lk`, so the
catalogue has no separate entry for it.

## Research tree

Root: add a separate `ils-double-bridge` solver. The acceptance bar was set before any
prototype: a new solver entry must strictly beat or meaningfully differ from `lk` (default and
`--max-depth=1`), `gls`, and `tabu` on the Tier A corpus, stay inside the 300 s local/meta
budget, return valid finite tours, and record determinism. The cheapest falsifier was
duplication of `lk`.

| id | parent | hypothesis | approach | expected quality | cost | cheapest falsifier | status | evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `ils-2opt` | root | A double-bridge ILS over 2-opt fills a missing canonical slot between `lk` and `eax`. | NN seed, 2-opt local search, double-bridge kick, 2-opt again, keep the best tour. | Trails depth-5 `lk`. The published berlin52 comparison is 0-3.7% for depth 1 and 0.0% for depth 5. | Low core (~120 LOC), high surface: `Solvers` variant, `FromStr`, dispatch, `all_meta`, CLI, TOML, API, WASM, docs, benchmarks. | Diff the proposal against `src/tsp/lin_kernighan.rs`. | `analytical-prune` | `lk --max-depth=1` already is NN + candidate-list 2-opt + `double_bridge` + better acceptance. `docs/benchmarks.md` labels it "2-opt + ILS". |
| `ils-3opt-or-lk` | root | A 3-opt or LK substrate improves quality enough to justify a separate solver. | Double-bridge ILS wrapping `three_opt` or `lin_kernighan`. | A 3-opt substrate is stronger than 2-opt, but `lk` already runs chained k-opt at lower cost. Wrapping `lk` is a self-loop. | Full 3-opt is O(n^3) per improving move, multiplied by every kick. | One timed run on a280 and dsj1000. | `analytical-prune` | Judged, not proven. `lk` depth 5 searches Regime A chains only, so it does not cover every 3-opt or or-opt reconnection. The right fix is widening `lk`'s move set, not a second ILS solver. |
| `ils-framework` | root | A configurable ILS meta-solver with selectable substrate and acceptance adds pedagogical value. | Generic orchestrator over `two_opt`, `three_opt`, and `or_opt`, with `better` or Metropolis acceptance. | At best matches `lk --max-depth=1` with 2-opt, or approaches `lk` with 3-opt at much higher runtime. No literature evidence that it beats `lk` or `eax`. | High plumbing cost across CLI, TOML, API, WASM, docs, and tests. | Check whether `pipeline` composition and the existing explainer already cover it. | `analytical-prune` | Multi-stage composition belongs in `pipeline` (lesson 10). The double-bridge explainer already exists. A new solver would duplicate the ILS loop. |
| `ils-det-kick` | root | A deterministic or adaptive kick schedule earns a spot as a deterministic metaheuristic. | Deterministic cut schedule or adaptive kick strength over 2-opt. | Likely trails `gls`, because blind kicks do not target the edges that lock a local optimum. | Low core LOC, high surface cost. | Compare with `gls` on a280 and dsj1000. | `analytical-prune` | `gls` already fills the deterministic 2-opt metaheuristic slot with published Tier A numbers. A kick schedule would be an `lk` option, not a solver. |
| `ils-acceptance` | root | An acceptance criterion other than strict better improves `lk`. | Expose better, restart, or LSMC-style annealing acceptance as an `lk` option. | The 1991 paper uses annealing-like acceptance at low temperature. No in-repo measurement exists. | Low as an `lk` option; high as a new solver. | Measure at equal wall time on Tier A. | `unexplored`, out of scope | This is the one branch with real literature behind it. It does not justify #840 because it would be an `lk` option, and lesson 10 requires a benchmark showing the knob matters. |

No prototype was run. The decision rests on the candidate already being implemented. The
reviewer checked the code line by line and confirmed that skipping the prototype is legitimate
here (lessons 1 and 11). A quality prototype could only compare the existing `lk`
configurations, not a new algorithm.

## Evidence

### Code

- `src/tsp/lin_kernighan.rs:30-111`: the NN seed, the first `lk_pass`, the ILS loop, the
  `double_bridge` call, the second `lk_pass`, and the strict `dist < best_dist` acceptance.
- `src/tsp/lin_kernighan.rs:538-552`: `double_bridge` cuts at three random positions and
  reorders the four segments. It returns the tour unchanged for `n < 8`.
- `src/tsp/mod.rs` (`LKOptions::default`): `epochs = 100`, `platoo_epochs = 10`,
  `n_nearest = 5`, `max_depth = 5`, `seed = None`.
- `src/tsp/two_opt.rs`: the standalone 2-opt solver uses best-improvement over the candidate
  list for coordinate metrics and first-improvement over all pairs for explicit matrices.
  `lk --max-depth=1` uses first-improvement over a candidate list on both.
- `src/tsp/memetic_eax.rs:13` already reuses `lin_kernighan::double_bridge` for population
  diversification.
- `bench/solvers.json` describes `lk` as "Iterated local search with double-bridge kicks".

### Published measurements

`docs/benchmarks.md` records the only published depth comparison, over 10 berlin52 runs:

| configuration | gap | mean cost | optimal runs |
| --- | ---: | ---: | ---: |
| `lk --max-depth=1` (2-opt + ILS) | 0-3.7% | 7,595 | 6/10 |
| `lk --max-depth=2` | 0-3.3% | 7,580 | 7/10 |
| `lk` default (`--max-depth=5`) | 0.0% | 7,544 | 10/10 |

The depth-1 configuration is the issue's proposed solver. The default `lk` is strictly better
on the only published comparison, at the same recorded wall time of 0.15 s.

### Existing explainer

`teeline-web/src/explainers/lk.ts` contains a port of `double_bridge` and `computeILSFrames`,
which runs NN, then 2-opt, then repeated kick, 2-opt, and accept/reject with a plateau counter.
`lk.tsx` draws `bridgePoints` as red dashed circles and shows the "Best tour" underlay. The
issue's proposed explainer is already implemented on the `lk` page.

### What the evidence does not show

- Only berlin52 has a published depth-1 versus depth-5 comparison. There is no Tier A
  measurement at a280 or dsj1000.
- There is no equal-wall-time comparison between `lk` and an ILS with don't-look bits.
- Alternative acceptance criteria have not been measured.
- The domination of a 3-opt or or-opt substrate is judged from the move set, not measured. The
  `lk` page's "full k-opt move space" claim overstates the Regime A chain search.

## Decision and reasons

**Declined.** The scout and the reviewer both returned `decline`. The prototyper was not
convened because no branch survived analytical pruning.

- The algorithm already ships inside `lk`, and `lk --max-depth=1` is the exact 2-opt ILS
  configuration proposed by the issue.
- The explainer already ships on the `lk` page.
- A separate `Solvers` variant would duplicate the loop and add CLI, TOML, API, WASM, docs, and
  benchmark surface. It would also be weaker than the default `lk` at the only published depth
  comparison. Constitution §4 forbids duplicating solver logic, and lessons 5 and 10 apply.
- The issue gives no quality bar that a new solver could clear (lesson 8). The relevant
  question is whether the algorithm is present, and it is.
- The reviewer's corrections do not change the verdict. `lk --max-depth=1` is not byte-identical
  to `two_opt::solve` plus kicks: it restricts the neighbourhood to the candidate list, uses
  first-improvement rescans, and wastes one orientation at depth 1. Those are implementation
  details inside `lk`, not a missing algorithm.

What would change the decision:

- A substrate `lk` cannot express, for example 3-opt or or-opt reconnections that the Regime A
  chain search misses, beats `lk` at equal wall time on Tier A. Then widen `lk`, not a new
  solver.
- A measured gain from restart or LSMC acceptance. Then add an `lk` option.
- New evidence can reopen a pruned branch (lesson 12). The name `ils-double-bridge` alone does
  not.

## Reusable findings

- **An algorithm can ship as a configuration of a sibling.** The solver list and the issue
  title both hid that `lk` was the double-bridge ILS. Check the perturbation and acceptance
  loops, the benchmark configuration names, and the explainer registry before accepting a
  "missing algorithm" premise.
- **The `lk` page has drifted from the code.** The pseudocode still calls
  `two_opt_with_candidate_list`, and the page says depth 5 enables "the full k-opt move space"
  while the chain search is Regime A only. That needs a separate page fix with a version bump.
- **The `lk` explainer's inner loop is plain 2-opt while the solver default is depth-5
  chains.** The explainer teaches the algorithm correctly, but it is not a frame-by-frame
  simulation of the default configuration.
- **Follow-ups, not part of this candidate:** don't-look bits in `lk_pass` with a reset at the
  kick endpoints; an acceptance-criterion option; an `ils` alias for `lk` if discoverability
  matters. The alias needs a decision because the default `lk` is LK-chain ILS, not 2-opt ILS.
- **Record the candidate even when the issue is wrong.** The row is what stops the next session
  from repeating the premise check.

## Review trail

- **Scout (Gemini 4 Hydrogen).** `decline`. Four branches, all analytically pruned. Cited
  lessons 1, 5, 8, 10, 12, and 14.
- **Reviewer (Opus 5.5).** `decline`. Confirmed the code and explainer claims. Corrections: the
  `ils-3opt-or-lk` domination is judged rather than proven; `lk --max-depth=1` differs from
  `two_opt` in its candidate list and search order; the missed acceptance-criterion branch is
  recorded as unexplored; the `lk` page drift and the explainer mismatch are recorded as
  follow-ups. Confirmed that skipping the prototype is legitimate (lessons 1 and 11). Cited
  lessons 1, 5, 8, 10, 11, 12, and 14.
- **Prototyper.** Not convened. No branch survived analytical pruning, and the candidate is
  already implemented. There was no new algorithm to measure.
- **Consensus.** 2/2 decline. No dissent, no adjudicator.
- **Issue.** Commented with the evidence and closed as not planned on 2026-12-05.

## References

- Martin, Otto & Felten, *Large-Step Markov Chains for the Traveling Salesman Problem*,
  Complex Systems 5(3):299-326, 1991.
  [Complex Systems abstract](https://www.complex-systems.com/abstracts/v05_i03_a03/)
- Martin, Otto & Felten, *Large-step Markov chains for the TSP incorporating local search
  heuristics*, Operations Research Letters 11(4):219-224, 1992.
  [Operations Research Letters DOI](https://doi.org/10.1016/0167-6377(92)90028-2)
- Lourenço, Martin & Stützle, *Iterated Local Search*, Handbook of Metaheuristics, Kluwer, 2003.
  [Handbook chapter DOI](https://doi.org/10.1007/0-306-48056-5_11)
