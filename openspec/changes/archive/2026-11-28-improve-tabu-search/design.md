# Design

## Context

See `proposal.md` for the motivation. The current `src/tsp/tabu_search.rs` runs a random city
swap, accepts the first improving candidate, stores whole tours, and has no aspiration. The
replacement keeps the solver id, the `Solvers::TabuSearch` dispatch arm, and the `init_tour`
contract, but gives tabu its own `TabuOptions` because the generic `HeuristicOptions` defaults
(10,000 epochs, no stagnation stop) are the wrong control for a full-neighbourhood scan. The
algorithm page and the interactive explainer already animate 2-opt moves, so this design aligns
the Rust code with the published description.

The relevant constraints:

- The benchmark runs the default options with a 300-second `meta` budget and five runs per
  cell. The solver's internal deadline must return a tour before the harness kills the process.
- `DistanceSource` is a trait, so calling `distance_by_pos` inside an `O(n^2)` scan is too
  slow; the full-scan mode needs a local dense cache.
- City IDs and dense positions are different spaces; the solver must convert through
  `city_id2pos` and `pos2city_id` at the boundaries.
- `deterministic: false` stays in `bench/solvers.json`; the published result is a median with
  spread, not a single reproducible tour.
- The user rejected a fixed city cap. Large instances must still run.

### Relationship to the paper and the literature

The current implementation is not a misreading of Knox's variant. It does not contain Knox's
ingredients: no 2-opt move, no best-improvement selection, no edge attributes, no tenure, and
no aspiration. It also does not match the generic description on the algorithm page, which says
the solver selects the best non-tabu neighbour and ages entries out. The code is a random-swap
first-improvement hill climber with a whole-tour list, so the publication gap is an
implementation gap, not a subtle misreading. The replacement is a deliberate variant of the
general tabu framework, not a line-by-line reproduction of Knox.

| Design choice | Source | What the source says | Our use |
| --- | --- | --- | --- |
| 2-opt, best improvement | Knox 1994; Voudouris 1997, section 3.6.3 | The variant examines the 2-opt neighbourhood and takes the best move | Adopted |
| Edge attributes | Voudouris 1997, section 1.5.2; Glover 1989 | Recency memory stores the attributes a move changes; for 2-opt these are the removed and added edges | Adopted: the two removed edges |
| Either-added-edge rule | Voudouris 1997, section 1.5.2 | A move can be tabu when all or some of its attributes are tabu; disjunction is more restrictive than conjunction | Adopted, paired with a shorter tenure |
| Short randomized tenure, periodically redrawn | Taillard 1991 for dynamic tenure; prototype sweep for the range | Taillard changes a random tenure during the search; the QAP `[0.9N, 1.1N]` range did not transfer to 2-opt edge tabu, where it stalled | Adopted: `[0.2n, 0.3n]`, redrawn every `2 * tenure_max`; measured by the prototype |
| Aspiration on a new global best | Voudouris 1997, section 1.5.2; Glover & Laguna 1997 | The most commonly used aspiration accepts a tabu move that beats the best solution seen so far | Adopted |
| Both-added-edge conjunction, 3N edge list, per-edge aspiration | Knox 1994, as summarized in Voudouris 1997, section 3.6.3 | The paper's list holds 3N deleted edges (about 1.5N moves), uses the conjunction rule, and runs 200,000 scans | Rejected for this budget-driven run; the either-edge rule, `[0.2n, 0.3n]` tenure, global-best aspiration, and a time budget are the Pareto variant |
| 200,000 iterations | Voudouris 1997, section 3.6.3 | The paper's budget for the comparison table | Rejected; the solver runs to a 50k stagnation plateau inside a 280s deadline |

The key trade-off is explicit in the thesis: the conjunction rule is less restrictive, so Knox
pairs it with a longer tenure. Knox's `3N` list is about 1.5N moves, but it is paired with the
conjunction rule. The prototype shows that the either-edge disjunction needs a much shorter
tenure: `[0.9n, 1.1n]` stalls at +2.11% on eil51, while `[0.2n, 0.3n]` reaches 0.00% and is best
across the sweep. The bigger differences from Knox are the conjunction rule, the per-edge
aspiration values, and the 200,000-scan budget. This is why the design is a variant of the
framework rather than a transcription of Knox.

### Pareto scope

The design keeps five mechanisms: 2-opt best improvement, edge memory, new-best aspiration,
dynamic tenure, and a budget stop. It leaves out the paper's both-added-edge conjunction,
per-edge aspiration values, and 200,000 fixed scans. Each kept mechanism has a direct quality
role; each dropped one is a parameter choice of the 1997 run. The result is a small algorithm
with the same qualitative behaviour as the literature variant, not a parameter-for-parameter
reproduction.

### Prototype evidence

The throwaway prototype (`/tmp/opencode/research/tabu/prototype`) used the NN seed, the full
2-opt scan, the either-edge rule, a `[0.2n, 0.3n]` tenure, 50k stagnation, and a 280s deadline.

| instance | n | prototype gap | `2opt` gap |
| --- | ---: | ---: | ---: |
| burma14 | 14 | 0.00% | 21.58% |
| gr17 | 17 | 0.00% | 0.00% |
| ulysses16 | 16 | 0.00% | 11.65% |
| ulysses22 | 22 | 0.00% | 11.51% |
| att48 | 48 | 2.62% | 3.11% |
| berlin52 | 52 | 0.00% | 11.18% |
| eil76 | 76 | 0.00% (5-run median) | 4.28% |
| kroA100 | 100 | 0.37% (5-run median) | 13.71% |
| gr120 | 120 | 0.65% | 15.15% |
| ch150 | 150 | 0.51% | 10.14% |
| a280 | 280 | 1.86% (5-run median, 1.63-3.88%) | 10.04% |
| dsj1000 | 1000 | 4.56% (155s, stagnation) | 13.43% |

The paper's instances with the same prototype settings: eil51 0.00%, eil101 0.00%, kroC100
1.26%, kroA150 1.18%, kroA200 1.02%, lin318 2.25%. dsj1000 ran 69,576 iterations at about
223M delta evaluations per second and stopped on the plateau, so the 280s deadline did not
fire. A 2,000-city synthetic measured about 170M evaluations per second and reached the 5s
deadline after 427 iterations; a full 50k plateau at that size would exceed 280s, so the
deadline is the guard there.

The tenure sweep that set the range:

| rule | tenure | eil51 | eil76 | kroA100 | a280 |
| --- | --- | ---: | ---: | ---: | ---: |
| either | `[0.9n, 1.1n]` | 2.11% | 2.60% | 2.99% | 6.20% |
| either | `[0.2n, 0.3n]` | 0.00% | 0.00% | 0.37% | 1.86% |

The near-n range is the wrong default for the either-edge rule: it finds a local optimum early
and then cannot leave it. The shorter range matches or beats the paper's small-instance results
and stays inside the budget.

## Goals / Non-Goals

**Goals:**

- Make `tabu_search` a real 2-opt tabu search that uses the 300-second budget.
- Use a stagnation plateau as the primary stop and a 280-second deadline as the safety stop.
- No instance regresses; every instance is at or below `2opt`; the seven large instances improve
  by at least 5 points and end below 10%.
- Keep the solver id, alias, page, pipeline seed, and non-deterministic metadata. Add the
  time-budget option and tabu-specific defaults.
- Run large instances without an input cap or an unbounded `O(n^2)` allocation.

**Non-Goals:**

- Reproducing the paper's 200,000-iteration Knox variant.
- New tenure or neighbourhood options; the tenure stays internal.
- Deterministic output or a second tabu solver.
- A nearest-neighbour candidate-list neighbourhood. The sampled fallback is the first
  large-instance mechanism.

## Decisions

### D1: Dense positions inside the solver

Convert the starting city IDs to dense positions once. The scan, the tabu keys, and the best
tour use positions. Convert the best tour back to city IDs only when sending progress and
building the `Solution`.

*Alternative rejected:* scanning in city-ID space. The IDs are not contiguous and would break
the dense arrays, and every delta would pay a lookup.

### D2: 2-opt delta over the full neighbourhood

For a tour `t` of length `n`, let `next(i) = (i + 1) % n`. A move `(i, j)` with
`0 <= i < j < n` reverses `t[i + 1..=j]` and replaces the edges

```text
(t[i], t[i+1]) and (t[j], t[j+1])
with
(t[i], t[j])   and (t[i+1], t[j+1]).
```

The delta is

```text
d[t[i]][t[j]] + d[t[i+1]][t[j+1]] - d[t[i]][t[i+1]] - d[t[j]][t[j+1]].
```

Each iteration precomputes `edge_len[k] = d[t[k]][t[(k+1) % n]]` in `O(n)`, so the delta needs
two cache lookups and the two current-edge lengths. The scan skips `j == i + 1` (a single-city
reversal, no change) and `i == 0, j == n - 1` (reversing the whole tour, no change in cost).
Every other pair is examined, including moves with a positive delta. Best improvement over the
2-opt neighbourhood is the move rule Knox's variant uses (Voudouris 1997, section 3.6.3).

The tabu check is lazy: a candidate's tabu status matters only if its delta beats the best
admissible delta found so far. The scan computes the delta first and checks the two edges only
when the candidate could win, which roughly halves the cache lookups on typical instances.

*Alternative rejected:* first-improvement 2-opt. It is cheaper per iteration but gives up the
best move that makes tabu search effective.

*Alternative rejected:* reusing `two_opt::solve` as the inner loop. It only accepts improving
moves, so it cannot perform the worsening step that lets tabu escape a local optimum.

### D3: Edge tabu with a short randomized tenure

On an accepted move, insert the two removed edges with expiry `iter + tenure`. A candidate is
tabu when either of its added edges is still in the list. The tenure is drawn from
`[0.2n, 0.3n]`, clamped to at least 4, and redrawn every `2 * tenure_max` iterations.
Taillard's robust tabu search changes a random tenure during the search, and Voudouris (1997,
section 1.5.2) cites dynamic tenure as a robust form of search. The range is measured by the
prototype, because Taillard's QAP `[0.9N, 1.1N]` range did not transfer to 2-opt edge tabu. The
periodic redraw keeps the published `deterministic: false` honest and diversifies the five
benchmark runs.

The either-edge rule is the disjunction the thesis calls more restrictive. Knox uses the
conjunction of both added edges, which forbids fewer moves and is paired with a longer tenure.
The prototype confirms that the disjunction needs a much shorter tenure: `[0.9n, 1.1n]` stalls
at 2.11% on eil51, while `[0.2n, 0.3n]` reaches 0.00%. The shorter tenure is the measured choice,
not a guess.

The key is the unordered pair of **dense city indices**, never the tour indices. Lesson 13
records why: a tour-index key would leave the memory behind when a reversal changes positions.

The full-scan mode uses a dense `Vec<u64>` of expiry stamps, logically one per unordered city
pair, stored in a square `n * n` array for O(1) indexing (12 bytes per cell with the `f32`
distance cache). The sampled mode uses a `HashMap<u64, u64>` with the same expiry semantics,
pruned of expired entries every `tenure_max` iterations, so it stays bounded by about
`4 * tenure_max` live entries rather than growing with the run length.

*Alternative rejected:* Knox 1994's both-added-edges conjunction with the `3N` edge list and
per-edge aspiration values. It is faithful to the paper but tuned for 200,000 full scans; the
Pareto design keeps the ideas that carry the quality and drops the paper-specific parameter
choices. It remains a
candidate for a later paper-reproduction comparison, not this change.

*Alternative rejected:* tour-index tabu, as the explainer uses. Tour-index memory is less robust
because the same reversal can appear at different indices after other moves.

### D4: Aspiration on a new global best

A tabu move is allowed when its resulting tour is strictly shorter than the best tour seen so
far. Voudouris (1997, section 1.5.2) calls this the most commonly used aspiration criterion.
The candidate cost is computed from the current cost plus the delta for ranking; when a move is
accepted as a new best, the full tour length is recomputed as an `f64` sum of the `f32` edge
lengths.

The solver keeps `current_cost` and `best_cost` as `f64`. A new best requires
`new_cost < best_cost - eps`, with `eps = 1e-9 * best_cost.max(1.0)`. The epsilon prevents
floating-point noise on duplicate or collinear inputs from registering as endless new bests,
which would reset the plateau, admit noise through aspiration, and push the run to the deadline.
The `Solution` still reports the problem's `tour_length`, but the search decisions use the
`f64` cost.

If every move in the neighbourhood is tabu and none aspirates, the solver applies the best move
anyway. Stopping would waste the remaining budget and is not a valid tabu step.

*Alternative rejected:* per-edge aspiration values, as in Knox. They add an `O(n^2)` array and
a rule that is harder to explain, with no measured benefit at this budget.

### D5: Random tie-break

Equal-best moves are resolved by reservoir sampling: the first best move is stored, and each
later tie replaces it with probability `1 / tie_count`. The scan order stays deterministic; the
random choice only affects exact ties.

*Alternative rejected:* fixed `(i, j)` tie-break. It would make the solver deterministic,
which conflicts with the chosen non-deterministic contract and removes a free source of
diversification.

### D6: Full scan versus bounded sample

The solver chooses the mode from memory, not from an estimated iteration count:

```text
cache_budget = if max_seconds > 0 and max_seconds <= 30 { 64 MB } else { 256 MB }
full scan when n * n * 12 bytes <= cache_budget   (about 4,720 cities at 256 MB)
otherwise sample 256 random (i, j) moves per iteration
```

The 12 bytes are the `f32` distance cache plus the `u64` expiry stamp. The surface budget keeps
the API and WASM from allocating 256 MB for a 5-to-30-second run; the CLI and benchmark keep the
larger budget. The deadline bounds the time, so there is no work-budget cliff. The full-scan
per-iteration cost at n = 2,000 is a few milliseconds on a modern CPU; the prototype measures
the actual rate. Above the cache limit the sampled path takes the best of 256 random moves out
of a much larger neighbourhood; from an NN start that is close to a random walk, so the page
must say plainly that this is a safety valve and the result is near-NN quality. A
nearest-neighbour candidate list is future work.

*Alternative rejected:* an unconditional dense cache. At n = 50,000 it needs 30 GB and would
crash. The memory budget solves the same problem without rejecting the input.

*Alternative rejected:* a work-budget estimate based on the plateau. The plateau is a lower
bound, not an estimate, and the formula chose the sampled path at n = 2,000 even though the full
scan was affordable. The deadline is the correct time guard.

### D7: Non-determinism

Randomness comes from the tie-break, the periodic tenure draws, and the wall-clock deadline.
The starting tour is the supplied warm start or the identity order; the pipeline supplies the
deterministic NN tour. The solver therefore has a reproducible input but not a reproducible
trajectory, which matches `deterministic: false`.

### D8: Budget options and termination

`TabuOptions` embeds `HeuristicOptions` and adds `max_seconds`:

| Field | Default | Role |
| --- | --- | --- |
| `epochs` | `0` | No total iteration cap. A positive value is an optional hard cap. |
| `stagnation_epochs` | `50_000` | Primary stop: no new best for this many iterations. |
| `max_seconds` | `280.0` | Safety stop below the 300-second harness limit. Checked every iteration. |

The solver stops on the first of: a new-best plateau, the optional epoch cap, or the deadline.
`epochs = 0` keeps the unbounded meaning. The breaking rewrite drops the legacy `epochs + 1`
admission bug, so a positive `epochs` means exactly that many iterations. `TabuOptions::validate`
rejects a negative, NaN, or infinite `max_seconds`, and rejects the combination `epochs = 0`,
`stagnation_epochs = 0`, `max_seconds = 0` because the run would never stop.

The deadline is checked every iteration. An `Instant::now()` read is negligible next to an
`O(n^2)` scan, and checking every 64 iterations could overshoot the 5-second WASM budget by
seconds at large n. The iteration counter and expiry stamps are `u64`, so a deadline-only run
on a tiny instance cannot wrap a `u32` after `u32::MAX` iterations.

Instances with `n <= 3` have no 2-opt move; the solver returns the starting tour immediately
rather than relying on the plateau to discover that.

### D9: Tabu-specific options and surfaces

`TabuOptions` follows the `GlsOptions` and `AcoOptions` pattern: the solver owns its defaults,
and the CLI, TOML, API, and WASM layers map their input onto it. `from_cli` and `from_toml` live
in `src/tsp/mod.rs`, as GLS's do, and they start from `TabuOptions::default()` field by field
rather than `HeuristicOptions::from_cli`, which would reintroduce the generic 10k default.

The CLI keeps `--epochs` and `--stagnation_epochs` and adds `--max-seconds` (default 280). The
TOML input is `[tabu] max_seconds`. `plateau_epochs` and `n_nearest` are accepted but ignored and
must be documented as such.

The API default is 10 seconds and a value above 30 seconds is rejected; `max_seconds = 0` is
rejected by the API mapping. The service has no solve timeout, and a pipeline can hold up to 20
stages, so a 280-second default would allow a request to run for over an hour. The API maps
`TabuConfig` onto `TabuOptions::default()` rather than the generic heuristic, and it applies the
API defaults whenever the solver is tabu, including a request with no `configs` and a request
whose `configs` has no `tabu` entry.

The WASM bridge starts from `TabuOptions::default()` (including the 50,000 plateau), overrides
`max_seconds` to 5 seconds, and feeds the existing `epochs` control into
`TabuOptions.heuristic.epochs` as the cap; `plateau_epochs` and `n_nearest` are removed from the
tabu `params_for_solver` list or documented as ignored.

The Qt GUI gets a `TabuSearch` arm in `build_app_options`, built field by field from
`TabuOptions::default()` rather than `build_heuristic` (which would reintroduce 10,000 epochs and
zero stagnation). The GUI gets tabu defaults and a `max_seconds` field, and its `epochs`
default must allow 0. The page notes that the GUI cancel button stops updates but the deadline
is what bounds the solve.

*Alternative rejected:* passing the budget only through the benchmark config. It would leave
`teeline solve tabu_search` on the weak generic 10k default and make the published result a
special case rather than the solver's normal behaviour.

*Alternative rejected:* a global `HeuristicOptions` time limit. It would change every solver's
contract for one solver's budget model.

## Regression policy

The rewrite is expected to trade CPU and memory for substantially lower gaps. The gate is
asymmetric: quality must improve, resources may regress within a bounded envelope.

| Dimension | Baseline | Required | Hard failure |
| --- | --- | --- | --- |
| Quality | Current published tabu medians | No median gap worse than baseline + 0.1 points; the seven named large instances improve by at least 5 points; every median gap at or below `2opt`; the seven below 10% | Any violation |
| CPU | Current tabu wall times | Increase allowed up to the 280-second internal deadline | Any run at or above 300 seconds, any timeout, or any non-ok row |
| Memory | Current tabu peak RSS | Increase allowed up to +256 MB per instance | Any run above 512 MB peak RSS, or more than +256 MB over the baseline |

The seven named instances are berlin52, eil76, kroA100, gr120, ch150, a280 and dsj1000. The
old solver is worse than `2opt` on nine of the twelve Tier A instances; the three exceptions are
burma14, ulysses16 and ulysses22, where it already beats `2opt` and is at 0.00%, 0.09% and 1.74%.
Those three are covered by the no-regression and `2opt` gates, not the 5-point rule.

The baseline is captured as `bench/baseline/tabu-pre-rewrite.jsonl` before any benchmark run. If
a future machine lacks the local run log, rebuild the baseline from the live shard's per-instance
medians. `scripts/check-benchmark-regression.py` reads the baseline and the fresh JSONL, uses the
same optima as the publisher, and exits non-zero on the baseline-relative hard failures (gap,
5-point, wall, RSS, status, row count). Its thresholds are command line arguments, and its
synthetic fixtures are committed. The `2opt` and single-digit gates are checked separately in
task 6.4. The research note records the per-instance gap, wall, and peak-RSS deltas.

The quality side is strict because the old solver is worse than plain `2opt` on nine of twelve
instances; a regression would mean the rewrite missed its own baseline. The CPU and memory side is
loose because the old solver is fast and small only because it does almost no work.

## Risks / Trade-offs

- **Full scan is slow near the memory limit.** The prototype measured about 170M delta
  evaluations per second at n = 2,000, so a 4,700-city scan is about 0.07s per iteration and the
  deadline ends the run after a few hundred iterations. That is still a real tabu run, and the
  deadline returns the best tour.
- **Wall-clock dependence.** The deadline makes the result depend on CPU speed and machine
  load. The plateau is the primary stop, the benchmark records the environment and wall time,
  and the published number is a five-run median with spread. Do not present it as a
  cross-machine reproducible tour.
- **The sampled fallback is weak.** Above the surface cache limit (about 4,700 cities for the
  CLI and benchmark, about 2,300 for a short API/WASM budget) it takes the best of 256 random
  moves, which is close to a random walk from the NN seed. The page must say so; a
  nearest-neighbour candidate list is future work.
- **Long benchmark runs.** dsj1000 may run near 280 seconds, so five runs take about 23
  minutes. That is the cost of using the agreed 300-second budget; record the wall time and do
  not quietly shorten the deadline to make the run faster.
- **Five runs produce a noisy median.** The tenure and the deadline are nondeterministic, so
  the spread is real. Publish the spread, not the median alone.
- **The tiny instances are already good.** burma14 is at 0.00%, ulysses16 at 0.09%, ulysses22
  at 1.74%, and gr17 at 0.48%. The no-regression and `2opt` gates are binding there;
  `2opt` is not optimal on burma14 (the old tabu is).
- **Dense memory is O(n^2).** The surface cache budget caps the full-scan path at about 4,700
  cities for the CLI and benchmark and about 2,300 for a short API/WASM budget; above it the
  sampled path has `O(n)` live memory because the map is pruned.
- **The GLS note comparison becomes stale.** Its tabu baseline was the old random-swap
  implementation. Add a dated addendum instead of rewriting the historical evidence.

## Migration Plan

The solver id, alias, and dispatch path stay the same. The options change is additive:
`--max-seconds` is new, the tabu defaults differ from the generic defaults, and the API caps the
value. No data migration. Rollback is a revert of `src/tsp/tabu_search.rs`, `src/tsp/mod.rs`,
the CLI/API/WASM/Qt option arms, and the docs page; the published benchmark data must then be
regenerated from the reverted binary.

## Open Questions

- The 50,000 plateau and the 280-second deadline are the initial budget defaults. If the Tier A
  run shows the deadline dominates on small or medium instances, lower the plateau so it fires
  first. If the runs stagnate early, raise it. These numbers are in the spec and the page
  contract, so a change to either must update the spec, task 2.1, and the page options in the
  same change; it is not a plan-only detail.
- The 256 MB (long budget) and 64 MB (short budget) cache limits are the hard allocation guards.
  The prototype measures the delta rate and the full-scan wall time before the production code;
  adjust the limits only if the measured rate makes the full scan impractical below them.
- The tenure range `[0.2n, 0.3n]` and the `2 * tenure_max` redraw interval are the prototype's
  measured defaults. The 5-run medians were eil76 0.00%, kroA100 0.37%, and a280 1.86% with a
  1.63-3.88% spread. If the Tier A spread is too wide, narrow the range; if the gaps miss the
  bar, widen it before considering a new option.

## References

- Glover, F. (1989). Tabu Search, Part I. *ORSA Journal on Computing*, 1(3), 190-206.
- Glover, F., & Laguna, M. (1997). *Tabu Search*. Kluwer.
- Knox, J. (1994). Tabu search performance on the symmetric travelling salesman problem.
  *Computers & Operations Research*, 21(8), 867-876.
- Taillard, E. (1991). Robust taboo search for the quadratic assignment problem.
  *Parallel Computing*, 17(4-5), 443-455.
- Voudouris, C. (1997). *Guided Local Search for Combinatorial Optimisation Problems*. PhD
  thesis, University of Essex. Section 1.5.2 (recency memory, tenure, aspiration),
  section 3.6.3 (the Knox tabu variant), and Table 3.4 (the comparison results).
- Voudouris, C., & Tsang, E. (1999). Guided local search and its application to the traveling
  salesman problem. *European Journal of Operational Research*, 113(2), 469-499.
