# Guided Local Search

Issue: [#814](https://github.com/timgluz/teeline/issues/814). Status: implemented.

Shipped in [#817](https://github.com/timgluz/teeline/pull/817). Algorithm page:
[guided-local-search](../algorithms/guided-local-search.md). Explainer follow-up:
[#818](https://github.com/timgluz/teeline/issues/818).

## What was proposed

Guided Local Search (GLS) is a metaheuristic that wraps a local search in a penalty field.
For TSP the features are edges, and the augmented objective is

```text
h(s) = g(s) + λ · Σ p_e · I_e
```

where `g` is the true tour cost, `p_e` is the penalty count of edge `e`, and `I_e` is 1 when
the edge is in the tour. After each local optimum of `h`, the edge with the highest utility
`c_e / (1 + p_e)` is penalized (`p_e += 1`), and the local search runs again. The solver
tracks and returns the best tour seen under the true cost `g`.

The candidate row was `proposed`, with the note "strong TSP results but penalty/λ parameters
need calibration; benchmark before adding another meta solver." The requester, reading
Voudouris's thesis, proposed it for its pedagogical value: short pseudo-code, one parameter,
and a mechanism close to `tabu` search.

## Research tree

Root: GLS over a local-search substrate. Acceptance bar: quality around `tabu`, no
catastrophic results, valid tour, within the 300 s `meta` budget, determinism recorded.

| id | parent | hypothesis | approach | expected quality (source) | cost | cheapest falsifier | status | evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a-2opt | root | GLS + 2-opt is the canonical, cheapest substrate and clears the bar | penalized 2-opt inner loop under the augmented cost | better than tabu; single-digit % on small/medium TSPLIB (Voudouris & Tsang 1999) | low (~200 LOC over `two_opt_move`) | penalized 2-opt on berlin52/a280, check gap and blow-up | promising | prototype: 0.00% berlin52, +1.86% a280 |
| a-3opt | a-2opt | 3-opt substrate improves quality enough to justify the cost | GLS + 3-opt | marginal over 2-opt; GLS already escapes 2-opt minima | high: O(n³) per move times many outer iterations | one timed 3-opt run on a280 exceeds the budget | analytical-prune | lesson 1: the meta-loop multiplies substrate cost; 3-opt is unnecessary for the bar |
| a-lk | a-2opt | LK substrate gives the best quality | GLS + LK | LK alone is 0–3%; GLS adds little and LK is non-deterministic | high; loses the determinism bonus | `lk` already dominates the quality target | analytical-prune | existing `lk` strictly dominates; determinism conflict |
| b-std | root | canonical utility is sufficient | `util_e = c_e/(1+p_e)`, penalize all max-utility edges | standard, robust | low | none | settled | Voudouris & Tsang; the prototype uses it |
| b-all | b-std | penalizing all features over a threshold diversifies better | penalize all with `util ≥ τ·max` | no published gain; adds a parameter | low but adds a knob | threshold sweep shows no gain | analytical-prune | pruning rule 3 (keep the simpler); lesson 10 |
| c-fixed | root | a fixed default λ (α≈0.3) is enough | `λ = α·g(local optimum)/n`, α=0.3 fixed | robust; published default (Tsang, Mills & Ford 2002) | zero extra | α sweep flatness | promising | the sweep is non-flat but every value clears the bar (see Evidence) |
| c-tuned | c-fixed | per-instance λ tuning is worth an option | expose `--alpha` as a GLS knob | marginal; the normalization already adapts λ | high (option plumbing on four surfaces) | the sweep shows λ does not change the decision | analytical-prune | lesson 10; α=0.3 clears the bar everywhere. Superseded by the 2026-11-28 plan review for CLI/TOML/API exposure (not WASM); see Review trail. |
| d-det | root | deterministic GLS is achievable and is the differentiator | deterministic tie-breaks, no RNG | deterministic for a deterministic substrate | zero | 5 runs byte-identical | promising | 5/5 byte-identical on six instances; no RNG in the prototype |
| d-rand | d-det | random restarts or tie-breaks improve quality | random restart or random tie-break | no gain; loses the bonus | low | none | analytical-prune | determinism is free here |
| e-reuse | root | reuse `two_opt::solve` as the GLS inner loop | call the existing 2-opt | wrong: it minimizes `g`, not `h`, so penalties never bite | looks free but is a correctness bug | unit test: 2-opt ignores a penalty that should force an edge out | analytical-prune | `two_opt` hardcodes the true cost |
| e-dedicated | e-reuse | a dedicated penalized 2-opt loop is required and cheap | `Δg + λ·Δpenalty` on `two_opt_move::delta`; reuse `reverse_segment` | required for correctness | low (~50–80 LOC) | none | promising | the prototype's inner loop is a thin delta extension |
| f-dense | root | a dense penalty array keyed by city pair is the right layout | dense `p[city_a][city_b]`, O(n²), symmetric updates | O(n²) memory: dsj1000 about 4 MB as `u32` | low | none | settled | dense works uniformly, including EXPLICIT |
| f-sparse | f-dense | a HashMap of penalized edges saves memory | `HashMap<(usize,usize),u32>` | only saves memory when few edges are penalized; grows toward O(n²) | low | none | analytical-prune | dense is simpler and bounded; pruning rule 3 |

The `f-dense` row was corrected after review. The penalty must be keyed by the unordered
**city pair** (the edge), not by tour position. A position key would leave the penalty behind
when a 2-opt reversal moves the edge. The prototype already keys by city ID; the scout's
"position" wording was the slip. The Rust port must map sparse city IDs to dense positions
through `IdIndex`, then key the penalty array by the position pair.

## Evidence

Prototype: `/tmp/opencode/research/guided-local-search/prototype/` (throwaway Python plus
numpy: `gls.py`, `run.py`, `results.json`). Canonical GLS over a dedicated penalized 2-opt
loop, NN seed (city 0, lowest-id tie-break), dense penalty array keyed by city pair, α=0.3,
max 1000 outer iterations, stagnation 200, final plain 2-opt polish. No production code was
written.

| instance | n | type | NN cost | NN gap | GLS cost | GLS gap | tabu gap | wall | outer | valid |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| burma14 | 14 | GEO | 4048 | +21.82% | 3323 | 0.00% | +0.69% | 0.09 s | 202 | yes |
| ulysses16 | 16 | GEO | 9988 | +45.62% | 6859 | 0.00% | +0.73% | 0.07 s | 203 | yes |
| berlin52 | 52 | EUC_2D | 8980 | +19.07% | 7542 | 0.00% | +17.22% | 0.13 s | 306 | yes |
| eil76 | 76 | EUC_2D | 642 | +19.33% | 538 | 0.00% | — | 0.15 s | 236 | yes |
| kroA100 | 100 | EUC_2D | 27807 | +30.66% | 21320 | +0.18% | — | 0.40 s | 513 | yes |
| a280 | 280 | EUC_2D | 3157 | +22.41% | 2627 | +1.86% | +22.22% | 4.64 s | 514 | yes |
| dsj1000 | 1000 | CEIL_2D | 24631468 | +32.00% | 19582411 | +4.95% | — | 86.96 s | 1000 (cap) | yes |

The NN seed reproduces Teeline's `nn` medians exactly (burma14 4048, ulysses16 9988,
berlin52 8980, a280 3157), which confirms the GEO and EUC_2D parsing. The reviewer re-ran the
prototype and reproduced berlin52 7542, a280 2627, and kroA100 21320. An independent check of
the `.opt.tour` files with the same distance functions matched ulysses16 6859, berlin52 7542,
eil76 538, kroA100 21282, and a280 2579. burma14 has no `.opt.tour` file (3323 is confirmed by
the repo's `3opt` and `or_opt` baselines); dsj1000 has no `.opt.tour` file (18659688 is the
standard TSPLIB optimum).

### Alpha sweep

| α | berlin52 gap | a280 gap |
| --- | --- | --- |
| 0.1 | +2.745% | +0.271% |
| 0.3 | 0.000% | +1.861% |
| 0.5 | 0.000% | +1.318% |

The sweep is not flat. α=0.3 is the published default and clears the bar everywhere, so it
stays as the fixed default. The α=0.1 run on a280 used the full 1000 outer iterations while
α=0.3 stopped at 514, so part of that difference is iteration budget, not λ alone. The plan
must document this as a default, not as a flat-robustness claim (lesson 9).

### Determinism

Five runs per instance, tours canonicalized (rotate to the minimum city, pick the
lexicographically smaller direction): all six instances byte-identical, identical costs. The
prototype contains no RNG. The stack is deterministic because the NN seed, the `(i,j)` 2-opt
tie-break, the tie-all max-utility penalization, and α are all fixed.

### Degenerate cases

| case | n | cost | valid | finite | note |
| --- | --- | --- | --- | --- | --- |
| triangle | 3 | 12 | yes | yes | no valid 2-opt move below n=4; returns the NN triangle |
| square | 4 | 14 | yes | yes | the 2-opt move set is correct at the n=4 boundary |
| duplicate points | 8 | 14 | yes | yes | reaches the square optimum despite duplicates |
| collinear | 6 | 10 | yes | yes | correct out-and-back tour, no NaN |
| all-duplicate | 3 | 0 | yes | yes | zero-length edges, no NaN |

### Limits

- dsj1000 reached the 1000 outer-iteration cap without stagnating, in 86.96 s and +4.95%. It
  stayed inside the 300 s `meta` budget, but the cap, not convergence, ended the run.
- The Python prototype recomputes an O(n²) move matrix per accepted move. The Rust port
  should be faster; it must re-measure against the 300 s budget rather than inherit this
  number.
- Dense penalties are O(n²) memory. GLS is not a large-instance path; `sfc` remains the 100k
  solver.
- α=0.3 is not the best value on a280 (α=0.1 is), but every value clears the bar. A fixed
  default keeps the option surface at one knob.

## Decision and reasons

**Accepted.** The verdict was unanimous: the scout returned `accept` (gated on the
prototype), the prototyper returned `accept`, and the reviewer returned `accept`.

- **Quality.** 0.00% on burma14, ulysses16, berlin52, and eil76; +0.18% on kroA100; +1.86% on
  a280; +4.95% on dsj1000. This is far better than the "around tabu" bar (tabu: +17.22% on
  berlin52, +22.22% on a280) and nowhere near the catastrophic floor. GLS cannot return a bad
  tour by construction because it always tracks the best true-cost tour.
- **Determinism.** The whole stack is deterministic. `popmusic` is already a deterministic
  `meta` solver, but it is a decomposition template. Every trajectory metaheuristic (`tabu`,
  `sa`, `ga`, `eax`, `gsa`, `pso`, `cs`, `fpa`, `aco`) is non-deterministic, and the strong
  local solver `lk` is too. GLS would be the first deterministic penalty-guided trajectory
  metaheuristic in the catalogue.
- **Repo fit and cost.** The inner loop is a thin `Δg + λ·Δpenalty` extension of
  `two_opt_move::delta` plus `reverse_segment`; the outer loop is about 100 to 150 LOC; the
  final polish reuses `two_opt::solve`, the same pattern `gravitational_search` uses. No new
  dependency.
- **Bar.** The prototype cleared the gate: gap well under 10%, no NaN or invalid tour,
  byte-identical over five runs, and a280 well inside 300 s. The measured numbers replace
  "around tabu" as the benchmark acceptance target.

Implementation plan: [plans/guided-local-search.md](plans/guided-local-search.md).

## Reusable findings

- **GLS cannot produce a catastrophic tour.** Tracking and returning the best true-cost tour
  makes the "no catastrophic result" floor hold by construction. This is the design property
  the spectral-fiedler readout lacked.
- **λ normalization is per-instance, not tuning.** `λ = α·g(s)/n` makes a fixed α portable
  across instance sizes. The α sweep is mildly non-flat, so record it as a default, not as a
  flat-robustness fact (lesson 9).
- **Do not reuse the unpenalized 2-opt as the inner loop.** It minimizes `g`, so the penalties
  never bite. The penalized inner loop is a thin delta extension; the unpenalized solver is
  reused only as the final polish.
- **Key penalty features by the semantic object, not the array index.** The edge is the
  feature; the penalty must follow the city pair through 2-opt reversals. A position-keyed
  penalty stays behind. This became lesson 13.
- **EXPLICIT matrices need no special penalty handling.** A dense city-pair array works
  uniformly for every `DistanceSource` backend, unlike the `is_coordinate_metric()` branch in
  `two_opt`.
- **The dense penalty array needs a good default size cap, overridable for faster hardware.**
  It is O(n²) memory, but the real limit is the O(n³) initial pass from an NN seed. The
  implementation defaults `max_cities` to 2,000 (16 MB of penalty counts) and rejects a larger
  problem before allocating. It is exposed through the CLI and TOML with no upper bound, so a
  user with a 128 GB machine can raise it; larger values scale as n² memory and take longer.
  The API and WASM keep the default because the API is shared.

## Review trail

- **Scout.** `accept` (provisional, gated on the prototype). Built a 13-branch tree and pruned
  seven branches analytically: 3-opt substrate, LK substrate, threshold utility, per-instance λ
  tuning, random tie-breaks, reuse of `two_opt::solve`, and sparse penalties. Cited lessons 1
  and 12.
- **Prototyper.** `accept`. Ran the canonical loop on seven instances, the α sweep, the
  determinism check, and the degenerate cases. Cited lessons 1 and 7.
- **Reviewer.** `accept`, no blockers. Two should-fix record corrections: the "position"
  keying wording (corrected to city-pair keying) and the "flat λ" claim (corrected to
  non-flat, every value clears the bar). Flagged the `init_tour` contract and the
  `auto_expand_with_nn` registration for the plan.
- **Dissent.** None on the verdict. The reviewer disagreed with two scout assumptions, both
  corrected in this note.
- **Consensus.** 3/3 accept. No adjudicator was needed.
- **Plan review (Opus, 2026-11-28).** `request-changes` on the OpenSpec plan, not on the
  research. The corrections were repo-fit and testability issues. The one research-level
  revisit: `alpha` is exposed on the CLI, TOML, and API for teaching, but not in the WASM
  bridge in v1. The `c-tuned` prune was about per-instance tuning; the fixed default remains
  0.3.

**Gate for the implementation plan:** edge-keyed penalties via `IdIndex`; a deterministic
stack (NN seed, `(i,j)` tie-break, tie-all penalization, no RNG) registered in
`auto_expand_with_nn`; fixed α=0.3 documented as non-flat; benchmark targets are the measured
numbers (0.00% to 4.95%, all under 300 s), with valid tour and no NaN as hard checks.

## References

- Voudouris & Tsang, *Guided local search and its application to the traveling salesman
  problem*, EJOR 113(2):469–499, 1999.
- Voudouris & Tsang, *Guided Local Search*, Handbook of Metaheuristics ch. 7, 185–218.
- Voudouris, *Guided local search for combinatorial optimisation problems*, PhD thesis,
  University of Essex, 1997.
- Tsang, Mills & Ford, *Guided local search*, 2002 (α=0.3 recommendation).

## Addendum (2026-11-28)

The tabu figures used as this note's comparison bar came from the pre-rewrite
`tabu_search`, a random-swap first-improvement hill climber with whole-tour memory. It was not
the 2-opt tabu search described on the algorithm page. The GLS numbers above are unchanged and
remain valid; the "far better than tabu" comparison should be read against that old
implementation. The replacement is `openspec/changes/improve-tabu-search`, with its evidence in
[`tabu-search.md`](tabu-search.md).
