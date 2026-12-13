---
id: "ruin_recreate"
name: "String Ruin and Recreate"
version: "1.0.0"
typeBadge: "Heuristic - ruin-and-recreate metaheuristic"
description: "Removes one contiguous string of cities per iteration, shuffles them, and reinserts each at its cheapest edge with a 1% blink, under a scale-normalized exponentially cooled simulated annealing schedule."
---
# String Ruin and Recreate

<!-- The #benchmarks anchor is rendered by AlgorithmBenchmarks, not by a heading in this file. -->
<!-- markdownlint-disable MD051 -->
| | |
| --- | --- |
| **Aliases** | `ruin_recreate`, `ruin-recreate`, `rr` |
| **Type** | Heuristic - ruin-and-recreate metaheuristic |
| **Complexity** | O(epochs · L · n) |
| **Warm start** | Consumes the previous pipeline stage's tour; falls back to `nn` |
| **Benchmarks** | [published results ↓](#benchmarks) |

## Description

String Ruin and Recreate removes one contiguous wrapping string of cities from the current tour,
shuffles the removed cities, and reinserts each at its cheapest edge over a full O(n) scan. Each
edge is independently skipped with a 1% "blink", and when every edge blinks the city falls back to
the unblinked cheapest edge. The candidate is accepted under a scale-normalized exponentially
cooled simulated annealing schedule, and the best tour seen is returned.

### Lineage and tier

This is the one-route reduction of the slack induction by string removals (SISR) idea. SISR
removes adjacent customer strings across several vehicle routes so the induced spatial and
capacity slack lets customers migrate between routes. On a single TSP cycle there is no second
route and no capacity slack, so what survives collapses to classical sequential string ruin plus
blinked greedy insertion (Schrimpf et al. 2000; Ruiz and Stützle 2007), with Christiaens and
Vanden Berghe's 1% blink (2020) as insertion noise. It is **not** full multi-route SISR.

It is a teaching-tier `meta` solver, not a competitive one: `vns`, `gls`, and `eax` dominate it
on symmetric TSP. It earns its catalogue slot because no shipped solver teaches this move grammar,
and because it clears the `or_opt` and `popmusic` floor without a final 2-opt pass.

### Why a string, why simulated annealing

The two null controls from the research (recorded in
[`docs/research-notes/sisr-tsp.md`](https://github.com/timgluz/teeline/blob/master/docs/research-notes/sisr-tsp.md))
show what each piece does.
Removing the same number of cities uniformly at random (`B1-rand`) instead of as one contiguous
string lost on all four core instances, and accepting greedily (`B1-greedy`) instead of under the
annealing schedule lost on all four too. The contiguous string opens one localized gap whose
cities then scatter independently, and the annealing layer lets the walk leave a local optimum
long enough to find a better one.

### The blink

The 1% per-edge blink is insertion noise, not the active mechanism. A `gamma = 0` ablation on the
four core instances, five seeds each at 300,000 iterations, measured these medians:

| instance | gamma = 0 | gamma = 0.01 |
| --- | ---: | ---: |
| berlin52 | 7,542 | 7,542 |
| kroA100 | 21,573 | 21,742 |
| a280 | 2,666 | 2,691 |
| dsj1000 | 20,006,674 | 20,247,142 |

Zero blink wins three of four medians and ties the fourth, so the default stays 0.01 in this
release and [issue #925](https://github.com/timgluz/teeline/issues/925) tracks removing the blink
as a separate behaviour change.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `epochs` | `300000` | Ruin-and-recreate iterations. `0` is rejected; the schedule needs a finite length. |
| `seed` | unset | Fixed RNG seed. Unseeded runs draw from system entropy. |
| `stagnation_epochs` | ignored | Rejected in `[ruin_recreate]`; the solver has no stagnation stop. |
| `plateau_epochs` | ignored | Rejected in `[ruin_recreate]`; the solver has no plateau restart. |
| `n_nearest` | ignored | Rejected in `[ruin_recreate]`; the insertion is a full scan with no candidate list. |

String length (10, clamped to `n - 3`), blink rate (0.01), and the temperature factors
(`T0 = 0.2 * seed_cost / n`, `Tf = 0.002 * seed_cost / n`) are fixed constants, not options. The
stop is the iteration count only; there is no wall-clock or stagnation stop. The WASM bridge uses
the defaults and system entropy in this version.

## Usage

```bash
# auto-expands to pipeline(nn, ruin_recreate)
teeline solve ruin_recreate -i ./data/tsplib/berlin52.tsp

# explicit alias
teeline solve rr -i ./data/tsplib/berlin52.tsp

# reproducible run
teeline solve ruin_recreate --seed 7 -i ./data/tsplib/berlin52.tsp

# a shorter budget on a large instance
teeline solve ruin_recreate --epochs 20000 -i ./data/tsplib/dsj1000.tsp

# skip the automatic nearest-neighbour prefix
teeline solve ruin_recreate --no-seed -i ./data/tsplib/berlin52.tsp

# compose with a stronger constructive stage
teeline pipeline --steps=sfc,ruin_recreate -i ./data/tsplib/berlin52.tsp
```

Each iteration costs O(L · n) for the insertion scans, with `L <= 10`, so the run is
O(epochs · L · n) in time and O(n) in memory on coordinate instances. That is too slow for very
large inputs; `sfc` and `popmusic` remain the intended paths there.

## Benchmark notes

The acceptance gate ran on the Rust release build, one machine, one session, five seeds at the
default 300,000 iterations, under 10 s / 10 s / 20 s / 60 s caps. Same-machine reruns of `or_opt`
and `popmusic` used the same caps. Five-seed medians (cost):

| instance | ruin_recreate | or_opt | popmusic |
| --- | ---: | ---: | ---: |
| berlin52 | 7,542 | 8,098 | 8,098 |
| kroA100 | 21,742 | 23,131 | 23,498 |
| a280 | 2,691 | 2,843 | 3,064 |
| dsj1000 | 20,247,142 | 20,921,296 | 23,391,160 |

`ruin_recreate` beats both on all four instances, with no timeouts. The time-matched dsj1000 row
at 9,700 iterations (median wall about 1 s) gives a median of 20,443,042 against `or_opt`'s
20,921,296. These are the measured Rust-build rows; the official Tier A numbers are published
separately by `sd-benchmarker`.

Seeded runs are reproducible: five runs with `--seed 7` on berlin52, a280, and dsj1000 return
bit-identical tours. The default is unseeded, so `bench/solvers.json` keeps `deterministic: false`
with the seeded evidence recorded.

## References

- Schrimpf, G., Schneider, J., Stamm-Wilbrandt, H. & Dueck, G. (2000). "Record breaking
  optimization results using the ruin and recreate principle", *Journal of Computational
  Physics*, 159(2), 139-171. <https://doi.org/10.1006/jcph.1999.6413>
- Ruiz, R. & Stützle, T. (2007). "A simple and effective iterated greedy algorithm for the
  permutation flowshop scheduling problem", *European Journal of Operational Research*, 177(3),
  2033-2049. <https://doi.org/10.1016/j.ejor.2005.12.009>
- Christiaens, J. & Vanden Berghe, G. (2020). "Slack induction by string removals for vehicle
  routing problems", *Transportation Science*, 54(2), 417-433.
  <https://doi.org/10.1287/trsc.2019.0914>

## Changelog

| Date | Version | Change |
| --- | --- | --- |
| 2026-12-13 | 1.0.0 | Initial one-route string ruin and recreate metaheuristic: contiguous wrapping string removal, shuffled blinked cheapest insertion over a full O(n) scan, scale-normalized exponential simulated annealing, iteration-only stop, `epochs`/`seed` options, and `nn` auto-seed. |
