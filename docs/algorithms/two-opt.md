---
id: "2opt"
name: "2-opt"
version: "1.1.0"
typeBadge: "Heuristic — local search"
description: "Local search that iteratively improves a tour by reversing the segment between two removed edges. Full-scan mode reaches a 2-opt local optimum; candidate-list mode always evaluates the closing-edge move."
hasExplainer: true
---

# 2-opt

<!-- The #benchmarks anchor is rendered by AlgorithmBenchmarks, not by a heading in this file. -->
<!-- markdownlint-disable MD051 -->
| | |
| --- | --- |
| **Alias** | `2opt`, `two_opt` |
| **Type** | Heuristic — local search |
| **Complexity** | O(n²) / pass |
| **Auto-seeds from** | `nn` (nearest neighbor) |
| **Benchmarks** | [published results ↓](#benchmarks) |

## Description

Local search algorithm that iteratively improves a tour by removing two edges and reconnecting the resulting segments in the only other valid way (reversing the segment between the two removed edges). Repeats until no improving swap exists in the searched neighborhood. The full-scan path is a true 2-opt local optimum; the candidate-list path always evaluates the closing-edge move and prunes other non-candidate moves.

Auto-expands to `pipeline(nn, 2opt)`: the nearest-neighbor tour seeds the search so the local optimizer starts in a good region rather than wasting iterations escaping a random tour.

```text
procedure TwoOpt(tour):
    improved ← true
    while improved:
        improved ← false
        for each pair (i, j) with i < j:
            new_tour ← reverse_segment(tour, i, j)
            if length(new_tour) < length(tour):
                tour ← new_tour
                improved ← true
    return tour
```

## Usage

```bash
# auto-expands to pipeline(nn, 2opt)
teeline solve 2opt -i ./data/tsplib/berlin52.tsp
teeline solve two_opt -i ./data/tsplib/berlin52.tsp --verbose

# skip seeding: start from input city order
teeline solve 2opt --no-seed -i ./data/tsplib/berlin52.tsp
```

## Benchmark notes

Tier A results are published under the benchmark contract in
[`docs/benchmarks/schema.md`](../benchmarks/schema.md). The 2026-12-05 closing-edge medians are
recorded in the [changelog](#changelog) and in `bench/solvers.json`.

## References

- [Section 20.4: The 2-OPT Heuristic (YouTube)](https://youtu.be/dYEWqrp-mho)
- [2-opt (Wikipedia)](https://en.wikipedia.org/wiki/2-opt)
- Johnson, D. S. & McGeoch, L. A. (1997) — [*The Traveling Salesman Problem: A Case Study in Local Optimization*](https://www.cs.ubc.ca/~hutter/previous-earg/EmpAlgReadingGroup/TSP-JohMcg97.pdf)

## Changelog

| Date | Version | Change |
| --- | --- | --- |
| 2026-12-05 | 1.1.0 | Include the closing-edge 2-opt move (#852). Tier A medians: berlin52 7,842 (was 8,385), kroA100 21,946 (24,200), a280 2,756 (2,838), dsj1000 20,529,572 (21,166,232). att48 +0.47% and eil76 +0.18% are small trajectory regressions. |
