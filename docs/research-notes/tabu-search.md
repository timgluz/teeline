# Tabu Search Rewrite

OpenSpec: `improve-tabu-search`. Status: implemented. PR: [#820](https://github.com/timgluz/teeline/pull/820).

## What was proposed

The published `tabu_search` solver is worse than plain `2opt` on nine of the twelve Tier A
instances. It samples random city swaps, accepts the first improving candidate, and stores whole
tours in the tabu list, so it is a stochastic hill climber rather than a 2-opt tabu search. It
also does not implement the Knox 1994 variant used as the comparison baseline by Voudouris and
Tsang.

The rewrite replaces the inner loop with a 2-opt best-improvement tabu search, keeps the solver
id, alias, page, and NN pipeline seed, and gives tabu its own `TabuOptions`. The design is a
Pareto variant of the literature: it keeps 2-opt best improvement, edge memory, new-best
aspiration, and dynamic tenure, and leaves out Knox's both-added-edge conjunction, per-edge
aspiration values, and 200,000-scan budget.

The review also found that the GLS research note used the old random-swap tabu as its comparison
bar. GLS's absolute numbers remain valid, but its "far better than tabu" claim is a comparison
against the broken implementation and needs a dated addendum.

## Research tree

| id | hypothesis | status | evidence |
| --- | --- | --- | --- |
| a-2opt | 2-opt best improvement is the right move set | settled | The prototype clears the bar on every instance; first-improvement and random swaps are strictly weaker |
| b-either | the either-added-edge rule is the right tabu restriction | settled | The prototype's best results use it |
| b-both | Knox's both-added-edge conjunction is better at this budget | prototype-prune | Both-rule runs at `[0.9n, 1.1n]` were worse on eil76 and kroA100 than the either rule at `[0.2n, 0.3n]` |
| c-tall | Taillard's QAP `[0.9N, 1.1N]` tenure transfers to 2-opt edge tabu | prototype-prune | eil51 2.11%, eil76 2.60%, kroA100 2.99%, a280 6.20%; the search finds a local optimum early and cannot leave it |
| c-tshort | a short tenure around `[0.2n, 0.3n]` is the right range for the either rule | settled | eil51 0.00%, eil76 0.00%, kroA100 0.37%, a280 1.86% (5-run median) |
| d-global | global-best aspiration is enough | settled | The prototype clears the bar without per-edge aspiration values |
| d-per-edge | Knox's per-edge aspiration values add quality at this budget | analytical-prune | Extra O(n^2) state and a harder rule; no measured need |
| e-200k | the paper's 200k fixed scans are needed | analytical-prune | The 50k plateau reaches single digits; the deadline is the guard for larger instances |
| e-budget | a 50k plateau plus a 280s deadline uses the modern CPU budget | settled | dsj1000 stopped on stagnation at 69,576 iterations in 155s, 4.56% |
| f-dense | a dense `n^2` cache is the right full-scan layout | settled | The prototype runs at 170M to 260M delta evaluations per second |
| f-sample | a bounded sample is an acceptable large-instance fallback | settled as a safety valve | It is near-NN quality; the page must say so |
| g-deterministic | the rewrite should publish deterministic output | rejected by the user | The solver stays non-deterministic; randomized tenure and tie-break keep the spread honest |

## Evidence

Prototype: `/tmp/opencode/research/tabu/prototype/` (throwaway Rust, no production code). It uses
the repo library for TSPLIB parsing and distances, the NN seed, a full 2-opt scan, the
either-edge tabu rule, a `[0.2n, 0.3n]` tenure, global-best aspiration, a 50k stagnation stop,
and a 280s deadline. The prototype's RNG is a xorshift seeded per run; the production solver
uses `rand`.

### Tier A

| instance | n | old tabu gap | prototype gap | `2opt` gap |
| --- | ---: | ---: | ---: | ---: |
| burma14 | 14 | 0.00% | 0.00% | 21.58% |
| gr17 | 17 | 0.48% | 0.00% | 0.00% |
| ulysses16 | 16 | 0.09% | 0.00% | 11.65% |
| ulysses22 | 22 | 1.74% | 0.00% | 11.51% |
| att48 | 48 | 15.55% | 2.62% | 3.11% |
| berlin52 | 52 | 18.50% | 0.00% | 11.18% |
| eil76 | 76 | 18.77% | 0.00% | 4.28% |
| kroA100 | 100 | 28.94% | 0.37% | 13.71% |
| gr120 | 120 | 33.42% | 0.65% | 15.15% |
| ch150 | 150 | 24.53% | 0.51% | 10.14% |
| a280 | 280 | 21.48% | 1.86% | 10.04% |
| dsj1000 | 1000 | 31.91% | 4.56% | 13.43% |

The eil76, kroA100 and a280 figures are five-run medians. The a280 spread was 1.63% to 3.88%.
The other figures are single prototype runs. The old tabu and `2opt` figures come from the live
shard (`bench/baseline/tabu-pre-rewrite.jsonl` for the old rows).

### Paper instances

| instance | n | prototype gap | paper tabu mean |
| --- | ---: | ---: | ---: |
| eil51 | 51 | 0.00% | 0.0% |
| eil76 | 76 | 0.00% | 0.0% |
| eil101 | 101 | 0.00% | 0.0% |
| kroA100 | 100 | 0.37% | 0.0% |
| kroC100 | 100 | 1.26% | 0.25% |
| kroA150 | 150 | 1.18% | 0.03% |
| kroA200 | 200 | 1.02% | 0.72% |
| lin318 | 318 | 2.25% | 1.31% |

The paper's mean-excess values are from Voudouris 1997, Table 3.4. The prototype is not a
line-by-line reproduction, so a small gap on the larger instances is expected. The small
instances match.

### Tenure sweep

The first prototype run used the design's original `[0.9n, 1.1n]` range and stalled at 2.11% on
eil51 after 9 iterations. The sweep that followed:

| rule | tenure | eil51 | eil76 | kroA100 | a280 |
| --- | --- | ---: | ---: | ---: | ---: |
| either | `[0.9n, 1.1n]` | 2.11% | 2.60% | 2.99% | 6.20% |
| either | `[0.2n, 0.3n]` | 0.00% | 0.00% | 0.37% | 1.86% |
| both | `[0.9n, 1.1n]` | 0.00% | 0.37% | 0.69% | 2.21% |

The `[0.2n, 0.3n]` either-rule row is the design's choice. It is the best row on three of the
four instances and ties on eil51. The both-rule row is close but was not better overall; it is
the paper's rule and remains a candidate for a later comparison.

### Budget and delta rate

| measurement | value |
| --- | --- |
| dsj1000 | 4.56%, 69,576 iterations, 155.4s, stopped by stagnation |
| dsj1000 delta rate | about 223M evaluations/s |
| 2,000-city synthetic, 5s deadline | 427 iterations, about 170M evaluations/s |
| 2,000-city synthetic cache | 48 MB, fits the 64 MB short-budget surface limit |
| a280 five-run spread | 1.63% to 3.88% |

The 50k plateau stops dsj1000 inside 280s. The 2,000-city synthetic cannot finish a 50k plateau
inside 280s, so the deadline ends it; that is the intended safety-valve behavior. The 256 MB
cache limit is about 4,720 cities; the 64 MB short-budget limit is about 2,365.

### Production Tier A

The production solver ran the Tier A matrix at commit `33a8bfc6`, release build, five runs per
instance. The regression checker and the acceptance table both pass.

| instance | n | old gap | new gap | `2opt` gap | median wall | median RSS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| burma14 | 14 | 0.00% | 0.00% | 21.58% | 0.1s | 7.3 MB |
| gr17 | 17 | 0.48% | 0.00% | 0.00% | 0.1s | 7.2 MB |
| ulysses16 | 16 | 0.09% | 0.00% | 11.65% | 0.1s | 7.5 MB |
| ulysses22 | 22 | 1.74% | 0.00% | 11.51% | 0.1s | 7.4 MB |
| att48 | 48 | 15.55% | 2.62% | 3.11% | 0.3s | 7.1 MB |
| berlin52 | 52 | 18.50% | 0.00% | 11.18% | 0.4s | 7.0 MB |
| eil76 | 76 | 18.77% | 0.00% | 4.28% | 0.8s | 7.1 MB |
| kroA100 | 100 | 28.94% | 0.07% | 13.71% | 1.9s | 7.2 MB |
| gr120 | 120 | 33.42% | 0.66% | 15.15% | 2.7s | 7.3 MB |
| ch150 | 150 | 24.53% | 0.72% | 10.14% | 2.8s | 7.3 MB |
| a280 | 280 | 21.48% | 1.32% | 10.04% | 12.8s | 7.8 MB |
| dsj1000 | 1000 | 31.91% | 4.70% | 13.43% | 185.7s | 20.1 MB |

All 60 runs are `ok`; there are no timeouts or errors. The slowest single run was 271.7 s on
dsj1000, below both the 280 s internal deadline and the 300 s harness limit. The 280 s deadline
did not fire: the 50k plateau ended every run. Peak RSS was at most 20.1 MB. Every gap is at or
below `2opt`, the seven large instances are below 10%, and each of them improves by at least 5
points over the old baseline. The regression checker passes, including the +0.1 point and +256
MB allowances.

### Limits

- The prototype is Rust release code, not the production solver. The final Tier A measurement
  is the authority.
- Only eil76, kroA100 and a280 have five-run medians. The rest are single runs.
- The prototype's RNG is a xorshift, not the production `rand`; the quality should be
  representative, not identical.
- The paper's instances were run once, not five times.
- The prototype does not implement the API, WASM, Qt, or sampled-mode pruning; those are
  production tasks. The production run supersedes the prototype's single-run gaps and medians:
  all 12 instances now have five runs.
- The WASM component test could not run locally because the WASI SDK is missing; the host
  `cargo check` passes. The Qt build was verified with `task qt:check` after setting `QMAKE`.

## Decision and reasons

**Accepted.** The prototype and the production Tier A run clear the asymmetric bar:

- Every instance is at or below `2opt`.
- The nine instances where the old solver loses are all improved. The seven large instances
  move from 18.5-33.4% to 0.00-4.56%.
- The five-run medians stay inside single digits on every instance.
- dsj1000 finishes in 155s (prototype) and 186s median (production), inside the 280s deadline.
- The quality is close to the paper on the small instances and within 2.25% on the paper's
  largest.

The design's original tenure range was wrong for the either-edge rule. The prototype found the
shorter range; the design and spec now carry `[0.2n, 0.3n]`. This is the main measured change
from the plan.

The user chose a non-deterministic solver, a 50k plateau, and a 280s deadline. The prototype
supports those choices. The CPU and memory regression policy remains in place: quality must
improve, every run must finish before 300s, and peak RSS must stay at or below 512 MB and at
most 256 MB above the baseline.

## Reusable findings

- **Taillard's QAP tenure range does not transfer to 2-opt edge tabu.** The `[0.9N, 1.1N]` range
  is for QAP swaps; with the either-edge rule it stalls. The prototype's `[0.2n, 0.3n]` is the
  measured range.
- **The admission rule and the tenure are coupled.** Knox's both-added-edge conjunction pairs
  with a long list; the either-edge disjunction needs a short tenure. Do not mix a restrictive
  admission rule with a long tenure.
- **A random-swap hill climber is not a tabu search.** The old whole-tour list had no steering
  effect and the fallback ignored it. The label on the page and the solver behaviour were
  different algorithms.
- **The GLS comparison bar was an unverified sibling.** The new lesson is in `lessons.md`.
- **The dense full scan fits the 300s budget at dsj1000.** The measured 223M evaluations/s leaves
  enough room for the 50k plateau; the 280s deadline is the guard for larger instances. In the
  production run the plateau ended every Tier A run; the deadline did not fire, and the slowest
  period was 271.7s.

## Review trail

- **Opus plan review, pass 1.** `request-changes`: the 5-point rule failed on the tiny
  instances, three baseline claims were false, the API had a 280s default, the mode formula
  broke when a stop was 0, and several integration points were missing.
- **Opus plan review, pass 2.** `request-changes`: a bare API request still fell through to the
  280s default, the Qt arm could reintroduce the 10k default, the web complexity string was
  missed, and the regression script scope and ordering differed.
- **Opus plan review, pass 3.** `accept`. The remaining notes were folded into tasks 6.5 to 6.7
  and the design.
- **Prototype review.** The tenure finding was measured, not assumed. The design, spec, and
  tasks were updated from `[0.9n, 1.1n]` to `[0.2n, 0.3n]`.
- **Implementation and benchmark.** `33a8bfc6`: 60 `ok`, 0 timeouts, 0 errors. The regression
  checker passes and the acceptance table passes. The Qt build check passes with `QMAKE`; the
  WASM component test is blocked by the missing WASI SDK.

## References

- Glover, F. (1989). Tabu Search, Part I. *ORSA Journal on Computing*, 1(3), 190-206.
- Glover, F., & Laguna, M. (1997). *Tabu Search*. Kluwer.
- Knox, J. (1994). Tabu search performance on the symmetric travelling salesman problem.
  *Computers & Operations Research*, 21(8), 867-876.
- Taillard, E. (1991). Robust taboo search for the quadratic assignment problem.
  *Parallel Computing*, 17(4-5), 443-455.
- Voudouris, C. (1997). *Guided Local Search for Combinatorial Optimisation Problems*. PhD
  thesis, University of Essex. Section 1.5.2, section 3.6.3, and Table 3.4.
- Voudouris, C., & Tsang, E. (1999). Guided local search and its application to the traveling
  salesman problem. *European Journal of Operational Research*, 113(2), 469-499.
