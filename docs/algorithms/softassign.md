---
id: "softassign"
name: "Softassign"
version: "1.0.0"
typeBadge: "Heuristic - relaxation"
description: "Anneals a Sinkhorn relaxation of the permutation matrix, rounds it to a cycle cover with an exact assignment, and patches the subtours into one tour."
hasExplainer: true
---
# Softassign

<!-- The #benchmarks anchor is rendered by AlgorithmBenchmarks, not by a heading in this file. -->
<!-- markdownlint-disable MD051 -->
| | |
| --- | --- |
| **Aliases** | `softassign`, `sinkhorn`, `soft-assign` |
| **Type** | Heuristic - relaxation |
| **Complexity** | $O(\tau_{\text{steps}} \cdot \text{sweeps} \cdot n^2) + O(n^3)$ |
| **Warm start** | Constructive: ignores a pipeline warm start |
| **Benchmarks** | [published results ↓](#benchmarks) |

## Description

Softassign is the first member of the `relaxation` family. It replaces the discrete tour with a
doubly stochastic matrix, optimizes that relaxation, and then repairs the result into a tour.

```text
procedure Softassign(cities, tau_steps, sweeps):
    C ← dense distances; self-loops excluded from normalization
    cmax ← largest off-diagonal cost
    u, v ← 0
    for tau in geometric(cmax/2, cmax/10000, tau_steps):
        repeat sweeps:
            u[i] ← -tau · logsumexp_j((v[j] - C[i,j]) / tau)
            v[j] ← -tau · logsumexp_i((u[i] - C[i,j]) / tau)
    M[i,j] ← exp((u[i] + v[j] - C[i,j]) / tau_final)
    succ ← Hungarian(-M)
    while succ has more than one cycle:
        swap the successors of the cheapest pair from different cycles
    return the single cycle
```

Excluding self-loops is what makes the assignment problem non-trivial. If the normalization
included the diagonal, the cheapest cycle cover would be the identity permutation at cost zero
and the patcher would have nothing to merge. The row and column log-sum-exp updates skip the
diagonal, and rounding forbids it explicitly, so a row whose scores all underflow cannot fall
back to a self-loop. Keeping the exclusion inside the normalization also makes the solver
independent of the distance scale: a fixed penalty can become cheaper than a real edge on very
large coordinates.

Rounding uses an exact assignment rather than a greedy rule. Greedy rounding can leave a row with
no free column and return an invalid permutation; the exact assignment costs `O(n³)` once and
always returns a permutation. The patcher then applies the cheapest successor-swap exchange that
merges two subtours, repeating until one cycle remains. It only tries the reconnection a successor array
can express, so it cannot reverse a segment. That makes it weaker than a full patcher and makes
the patched tour order-dependent; both facts are part of the algorithm's honest description.

The solver is deterministic on a given platform and build. The scan order is fixed, patching ties
resolve in cycle order starting from the cycle containing the lowest city id, and no random number
generator is used, so there is no seed to set. `exp`, `ln`, and `powf` are libm calls, so native
and WASM builds can differ in the last ulp. The reported cost is recomputed from
the problem's distance source. Coordinate metrics and symmetric `EXPLICIT` matrices both work.

Softassign is **education-oriented**. It is the weakest non-`nn` solver in the catalogue on every
core instance, and it ships without a 2-opt polish. The relaxation wins one of four core instances
as a seed for 2-opt, so a polish would be tuning rather than algorithm. Use it to learn how a
continuous relaxation becomes a tour, and use `2opt`, `lk`, or the metaheuristics when quality is
the goal.

Standalone runs do not auto-expand with `nn` or `shuffle`: the solver builds its own tour from
the distance matrix. A pipeline stage before it has no effect. The dense matrix costs `n²` `f32`
values, so the solver rejects more than 4096 cities before allocating it.

The 4096-city cap is a memory guard, not a time guarantee. At the cap the `f32` matrix is 64 MiB
and the in-place `f64` rounding buffer is another 128 MiB, so the solver needs about 192 MiB
before the problem's own distance source. The `O(n³)` rounding and `O(merges · n²)` patching were
measured only up to 1,000 cities; a run near the cap can be much slower than the 8.74 s
`dsj1000` result.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `tau_steps` | `20` | Length of the geometric cooling schedule from `cmax / 2` to `cmax / 10000`. `0` is rejected. |
| `sinkhorn_sweeps` | `16` | Row and column normalizations per temperature. `0` is rejected. |

The schedule is the algorithm's only knob. The research note writes it as
`(sweeps, tau_steps) = (16, 20)`, which was the best of five measured schedules on three of four
core instances. `tau_steps = 1` means one normalization at the cold end, `cmax / 10000`, not at
`cmax / 2`. The WASM bridge uses the defaults in this version; the API exposes both fields.

## Usage

```bash
# standalone: constructive, no automatic prefix
teeline solve softassign -i ./data/tsplib/berlin52.tsp

# aliases
teeline solve sinkhorn -i ./data/tsplib/berlin52.tsp
teeline solve soft-assign -i ./data/tsplib/berlin52.tsp

# a longer schedule
teeline solve softassign --tau_steps 24 --sinkhorn_sweeps 30 -i ./data/tsplib/a280.tsp

# pipeline stage: the previous tour is ignored
teeline pipeline --steps=nn,softassign -i ./data/tsplib/a280.tsp
```

## Benchmark notes

Tier A, release build, five runs per instance, 300 s `relaxation` budget. All 60 runs are valid,
with no timeouts; the slowest run is `dsj1000` at 8.74 s. berlin52 8,775 (16.3%), kroA100 23,953
(12.6%), a280 3,080 (19.4%), and dsj1000 21,596,056 (15.7%). The five runs are bit-identical on
every instance on the same platform and build because the solver uses no RNG.

The measured costs match the accepted prototype on berlin52, kroA100, and a280, and `dsj1000` is
0.65% better. The dsj1000 difference is consistent with the repo's `f32` distances versus the
probe's `f64`, which can flip near-tied cover choices; it is not a schedule change. Every core gap is inside the family's 5% to 35% band, and all four beat `nn` (8,980 /
27,807 / 3,157 / 24,630,960). The full Tier A corpus is valid as well, from `burma14` at +1.8% to
`a280` at +19.4%.

## References

- Gold, S. & Rangarajan, A. (1996). "Softmax to Softassign: Neural Network Algorithms for
  Combinatorial Optimization". *Journal of Artificial Neural Networks*, 2(4), 381–399.
  [Preprint](https://cise.ufl.edu/~anand/pdf/jannsub.pdf).
- Gold, S. & Rangarajan, A. (1995). "Softassign versus Softmax: Benchmarks in Combinatorial
  Optimization". *Advances in Neural Information Processing Systems 8 (NIPS 1995)*, 626–632.
  <https://papers.nips.cc/paper/1995/hash/b1563a78ec59337587f6ab6397699afc-Abstract.html>
- Rangarajan, A., Gold, S. & Mjolsness, E. (1996). "A Novel Optimizing Network Architecture with
  Applications". *Neural Computation*, 8(5), 1041–1060.
  <https://doi.org/10.1162/neco.1996.8.5.1041>
- Rangarajan, A. & Mjolsness, E. (1996). "A Lagrangian Relaxation Network for Graph Matching".
  *IEEE Transactions on Neural Networks*, 7(6), 1365–1381.
  <https://doi.org/10.1109/72.548165>

## Changelog

| Date | Version | Change |
| --- | --- | --- |
| 2026-12-12 | 1.0.0 | Initial relaxation solver: dense cost matrix with self-loop exclusion, annealed log-space Sinkhorn normalization, exact Hungarian rounding, greedy subtour patching, `tau_steps`/`sinkhorn_sweeps` options, and a 4096-city cap. |
