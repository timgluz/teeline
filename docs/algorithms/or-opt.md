---
id: "or_opt"
name: "Or-opt"
typeBadge: "Heuristic / local search"
description: "Local search algorithm that relocates segments of 1, 2, or 3 consecutive cities to a better position elsewhere in the tour."
hasExplainer: true
---
# Or-opt

<!-- The #benchmarks anchor is rendered by AlgorithmBenchmarks, not by a heading in this file. -->
<!-- markdownlint-disable MD051 -->
| | |
| --- | --- |
| **Alias** | `or_opt`, `or-opt` |
| **Type** | Heuristic / local search |
| **Complexity** | O(n²) / pass full scan; O(n·k log k) / pass candidate list |
| **Auto-seeds from** | `nn` (nearest neighbor) |
| **Benchmarks** | [published results ↓](#benchmarks) |

## Description

Or-opt is a local search algorithm that relocates *segments* of 1, 2, or 3 consecutive cities to a better position elsewhere in the tour.

The name comes from **İlhan Or**, who introduced the move in his 1976 Northwestern dissertation — despite the coincidence, the "Or" here is a surname, not the logical *OR*.

This is a *relocation* move, as opposed to the *reversal* move used by 2-opt and 3-opt, so the two strategies find different local optima and are complementary.

Or-opt is a restricted form of 3-opt: 3-opt may cut any three edges and reconnect them freely, whereas Or-opt always removes one contiguous segment and reinserts it — intact or reversed — keeping the rest of the tour untouched. It explores a smaller, cheaper-to-evaluate neighbourhood.

A relocation only touches a handful of edges, so its cost is computed locally: the length change is `-remove_gain + insert_cost`, where `remove_gain` is the saving from splicing the segment out of its position and `insert_cost` is the extra length from reattaching it at the destination. No full-tour recomputation is needed. A full scan over every insertion position costs O(n²) per pass; the default candidate-list path costs O(n·k log k) per pass for width k.

On coordinate-metric inputs, Or-opt prunes insertion sites with a KD-tree candidate list by default. The width is `k = max(n_nearest, 16)`: the generic `n_nearest` default is 3, and Or-opt raises it to a minimum of 16. For each segment, the solver only tries insertion positions next to the k nearest neighbours of either segment endpoint, and every candidate move is still scored with the exact distance source. EXPLICIT matrices skip the candidate list and keep the full scan because their distances do not come from coordinates, even when the file supplies display coordinates. An input whose k already covers every other city also keeps the full scan, since there is nothing to prune; if the candidate list cannot be built, the solver warns and falls back to the full scan. The pruned path searches a smaller neighbourhood, so it can stop at a candidate-list local optimum rather than a full Or-opt local optimum.

Auto-expands to `pipeline(nn, or_opt)`: the nearest-neighbour tour seeds the search so the local optimizer starts in a good region.

### Move structure

Every Or-opt move cuts three edges and reconnects three: the two edges binding the segment to its original neighbours, plus the one edge at the insertion site.

```text
Or-1 — relocate a single city:
  Before:  ... A → [B] → C ...  X → Y ...
  After:   ... A → C ...  X → [B] → Y ...
  Removed: A→B, B→C, X→Y    Added: A→C, X→B, B→Y

Or-2 — relocate an adjacent pair:
  Before:  ... A → [B → C] → D ...  X → Y ...
  After:   ... A → D ...  X → [B → C] → Y ...
  Removed: A→B, C→D, X→Y    Added: A→D, X→B, C→Y

Or-3 — relocate a triple:
  Before:  ... A → [B → C → D] → E ...  X → Y ...
  After:   ... A → E ...  X → [B → C → D] → Y ...
  Removed: A→B, D→E, X→Y    Added: A→E, X→B, D→Y
```

For Or-2 and Or-3 the segment may also be inserted in reverse (swapping which end meets X and Y).

### How it works

Each pass scans relocations across all three segment sizes, keeps track of the single best-improving move, and applies it; this repeats until no relocation shortens the searched tour (best-improvement strategy). With a candidate list, only insertion positions next to the segment endpoints' candidate neighbours are scanned; without one (EXPLICIT input, or a width covering every other city), the pass scans every valid insertion position.

```text
procedure OrOpt(tour):
    k ← max(n_nearest, 16)
    if coordinate metric and k < n - 1:
        candidates ← k-nearest-neighbour lists of width k
    else:
        candidates ← none
    loop:
        best_delta ← 0
        best_move ← none
        for segment_len in {1, 2, 3}:
            for each segment S of length segment_len in tour:
                for each insertion position p searched for S:
                    # candidate list: positions next to either endpoint's candidates
                    # full scan: every valid position
                    new_tour ← remove_and_insert(tour, S, p)
                    delta ← length(new_tour) - length(tour)
                    if delta < best_delta:
                        best_delta ← delta
                        best_move ← (S, p)
        if best_move is none:
            return tour
        tour ← remove_and_insert(tour, best_move.S, best_move.p)
```

### When to use

Or-opt works well as a post-processing step after any constructive or metaheuristic solver. Because it catches improvements that 2-opt misses (and vice versa), combining them via the pipeline is more effective than either alone:

```bash
teeline pipeline --steps=nn,2opt,or_opt -i ./data/tsplib/berlin52.tsp
```

## Options

| Flag          | Description                                                                                                                                          | Default          |
|---------------|------------------------------------------------------------------------------------------------------------------------------------------------------|------------------|
| `--epochs`    | Maximum passes (0 = until convergence)                                                                                                               | 0                |
| `--n_nearest` | Candidate-list width for coordinate-metric inputs, raised to a minimum of 16; EXPLICIT inputs and widths covering every other city use the full scan | 3 (effective 16) |

## Usage

```bash
# auto-expands to pipeline(nn, or_opt)
teeline solve or_opt -i ./data/tsplib/berlin52.tsp

# explicit alias
teeline solve or-opt -i ./data/tsplib/berlin52.tsp

# skip seeding — start from input city order
teeline solve or_opt --no-seed -i ./data/tsplib/berlin52.tsp

# combine with 2-opt for deeper local search
teeline pipeline --steps=nn,2opt,or_opt -i ./data/tsplib/berlin52.tsp
```

## References

- Or, I. (1976) — *Traveling Salesman-Type Combinatorial Problems and Their Relation to the Logistics of Regional Blood Banking*, Ph.D. dissertation, Northwestern University, Evanston, IL (Or-opt originally proposed here)
- Golden, B. L. & Stewart, W. R. (1985) — "Empirical Analysis of Heuristics", in E. L. Lawler, J. K. Lenstra, A. H. G. Rinnooy Kan & D. B. Shmoys (Eds.), *The Traveling Salesman Problem: A Guided Tour of Combinatorial Optimization*, John Wiley & Sons, pp. 207–249 (popularized Or-opt)
- Applegate, D. L., Bixby, R. E., Chvátal, V. & Cook, W. J. (2006) — *The Traveling Salesman Problem: A Computational Study*, Princeton University Press. <https://doi.org/10.1515/9781400841103>
