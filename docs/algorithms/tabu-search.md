---
id: "tabu"
name: "Tabu Search"
typeBadge: "Heuristic — local search"
description: "2-opt tabu search with edge memory, best improvement, and new-best aspiration. Runs until a stagnation plateau or a wall-clock deadline."
hasExplainer: true
version: "2.1.0"
---

# Tabu Search

<!-- The #benchmarks anchor is rendered by AlgorithmBenchmarks, not by a heading in this file. -->
<!-- markdownlint-disable MD051 -->
| | |
| --- | --- |
| **Alias** | `tabu_search` |
| **Type** | Heuristic — local search |
| **Complexity** | O(epochs · n²) |
| **Auto-seeds from** | `nn` (nearest neighbor) |
| **Benchmarks** | [published results ↓](#benchmarks) |

## Description

Local search with short-term memory. Each iteration scans the 2-opt reversal neighbourhood,
chooses the best admissible move even when it worsens the current tour, and forbids re-adding
the edges removed by recent moves. The best tour seen under the true cost is returned.

The tabu memory is edge-based. An accepted move inserts its two removed edges with an expiry
stamp; a candidate is tabu when either of its added edges is still live. The tenure is drawn
from `[0.2n, 0.3n]` iterations and redrawn during the search. Aspiration allows a tabu move
when it produces a new global best.

The solver does not have a fixed total iteration budget by default. It stops when the best
tour has not improved for `stagnation_epochs`, when the optional `epochs` cap is reached, or
when `max_seconds` elapses. The 280-second deadline is a safety stop below the benchmark's
300-second budget; the plateau is the primary stop.

For large instances, the full scan uses a dense `n²` cache while it fits the surface budget:
256 MB for the CLI and benchmark, 64 MB when `max_seconds` is 30 seconds or less (API and
WASM). Above that budget the solver samples 256 random 2-opt moves per iteration, so the fallback
cost is `O(iterations · 256)`. The sampled path is a safety valve with near-NN quality, not
the measured path; a nearest-neighbour candidate list is future work.

Auto-expands to `pipeline(nn, tabu_search)`.

## Options

| Flag | Description | Default |
| --- | --- | --- |
| `--epochs` | Maximum iterations; 0 means no total cap | 0 |
| `--stagnation_epochs` | Stop after this many iterations without a new best; 0 disables | 50,000 |
| `--max-seconds` | Wall-clock deadline in seconds; 0 disables | 280 |
| `--plateau_epochs` | Accepted but ignored by tabu | 500 |
| `--n_nearest` | Accepted but ignored by tabu | 3 |
| `--seed` | Fixed RNG seed for reproducible runs; bit-identical only when no run reaches the deadline | system entropy |

The API uses a 10-second default and rejects values above 30 seconds. The Qt GUI uses the
library defaults, including the 280-second deadline; its cancel button stops progress updates
but the deadline is what bounds the solve. The WASM bridge uses a 5-second deadline.

A seeded run is bit-identical when no run reaches the deadline; `--max-seconds=0` plus an
iteration stop guarantees that. The API always uses a positive deadline, so seeded API Tabu
runs return a valid tour but are not promised to match.

## Usage

```bash
teeline solve tabu_search -i ./data/tsplib/berlin52.tsp
teeline solve tabu_search -i ./data/tsplib/berlin52.tsp --epochs=5000
teeline solve tabu_search -i ./data/tsplib/dsj1000.tsp --max-seconds=60

# reproducible when no deadline ends the run
teeline solve tabu_search -i ./data/tsplib/berlin52.tsp --seed 7 --max-seconds=0 --epochs=500
```

## Explainer

The interactive explainer uses tour-index memory and a sampled neighbourhood so the tabu list
stays visible on a small tour. The production solver uses edge memory and the full 2-opt scan
while the dense cache fits. The two share the move set, the aspiration rule, and the best-tour
tracking, not the exact memory implementation.

## References

- Glover, F. (1989) — “Tabu Search — Part I”, *ORSA Journal on Computing*, 1(3), 190–206
- Knox, J. (1994) — “Tabu search performance on the symmetric travelling salesman problem”,
  *Computers & Operations Research*, 21(8), 867–876
- Taillard, E. (1991) — “Robust taboo search for the quadratic assignment problem”,
  *Parallel Computing*, 17(4–5), 443–455
- Voudouris, C. (1997) — *Guided Local Search for Combinatorial Optimisation Problems*,
  PhD thesis, University of Essex, sections 1.5.2 and 3.6.3
- Voudouris, C., & Tsang, E. (1999) — “Guided local search and its application to the
  traveling salesman problem”, *European Journal of Operational Research*, 113(2), 469–499

## Benchmark notes

Tier A, release build, five runs per instance, measured at `33a8bfc6` on 2026-11-28. Median
gaps: burma14 0.00%, gr17 0.00%, ulysses16 0.00%, ulysses22 0.00%, att48 2.62%, berlin52
0.00%, eil76 0.00%, kroA100 0.07%, gr120 0.66%, ch150 0.72%, a280 1.32%, dsj1000 4.70%. The
slowest run was 271.7 s (dsj1000), inside the 300 s budget; the 280 s deadline did not fire and
the 50k plateau ended every run. Peak RSS was at most 20.1 MB. The benchmark measures the
auto-expanded `nn → tabu` pipeline.

## Changelog

| Date | Version | Change |
| --- | --- | --- |
| 2026-11-28 | 2.0.0 | Replaced the random-swap hill climber with a 2-opt edge-tabu search: best improvement, `[0.2n, 0.3n]` randomized tenure, new-best aspiration, and a 50k stagnation plateau with a 280 s deadline. Added `--max-seconds`; `plateau_epochs` and `n_nearest` are now ignored. Tier A medians 0.00%-4.70%, dsj1000 4.70% in 186 s. |
| 2026-12-06 | 2.1.0 | Added the shared RNG `--seed` option. Seeded runs are bit-identical when no run reaches the wall-clock deadline; the API deadline is always positive. |
