---
id: "vns"
name: "Variable Neighborhood Search"
version: "1.0.0"
typeBadge: "Heuristic - variable-neighborhood metaheuristic"
description: "Alternates a 2-opt and or-opt descent with escalating shakes, resetting the radius on improvement and widening it on failure."
---

# Variable Neighborhood Search

<!-- The #benchmarks anchor is rendered by AlgorithmBenchmarks, not by a heading in this file. -->
<!-- markdownlint-disable MD051 -->
| | |
| --- | --- |
| **Aliases** | `vns`, `variable_neighborhood_search`, `variable-neighborhood-search` |
| **Type** | Heuristic - variable-neighborhood metaheuristic |
| **Complexity** | O(epochs · n · k) |
| **Warm start** | Consumes the previous pipeline stage's tour; falls back to `nn` |
| **Benchmarks** | [published results ↓](#benchmarks) |

## Description

Variable Neighborhood Search changes the size of the perturbation instead of the acceptance
rule. Each iteration shakes the best tour, improves the result with a variable-neighborhood
descent (VND), and accepts the result only when it is strictly better.

```text
procedure GVNS(seed):
    best ← VND(seed)                    # 2-opt and or-opt, to convergence
    k ← 1
    repeat:
        current ← Shake(best, k)        # k = 1..3 disjoint reversals
        current ← VND(current)          # k = 4: double-bridge
        if cost(current) < cost(best):
            best ← current
            k ← 1
        else:
            k ← min(k + 1, 4)
    until epochs or stagnation
    return best
```

The descent alternates candidate-list 2-opt and or-opt, both first-improvement, until neither
neighborhood improves. Treating the tour as cyclic matters: the closing edge is a cut
candidate, and an or-opt segment may straddle position 0. Candidate lists are built once per
solve; the descent runs in place on dense positions, so a shake does not pay for a rebuild.

The shake schedule is the measured configuration. k = 1..3 applies up to k pairwise disjoint
segment reversals with a bounded sampling pass, and k = 4 is a double-bridge. The research
ablation compared this escalation with an always-double-bridge control: the escalating shake
won by 1.48% on kroA100 and 1.70% on a280 at 2000 shakes, and by 1.62% and 0.89% on dsj1000.
A VND without shaking is not VNS and stalls in the first local optimum, which is why the
shake layer is part of the solver rather than a pipeline stage.

The solver is stochastic by default and seeded on request. One seeded generator drives the
shakes only; the descent order is fixed by route position, so the same problem, options,
seed, and starting tour give a bit-identical tour. There is no wall-clock stop: the iteration
budget is the stop, which keeps seeded runs reproducible under load. The reported cost is
recomputed from the problem's distance source. Symmetric `EXPLICIT` matrices work unchanged.

Standalone runs consume the pipeline warm start when one exists and otherwise start from a
nearest-neighbour tour. The CLI auto-expands a standalone run to
`pipeline(nn, variable_neighborhood_search)`; `--no-seed` skips that automatic prefix, but
with no warm start the solver still builds its own nearest-neighbour tour.

Calibrate the cost with `epochs` and `n_nearest`. Each iteration sweeps the whole tour, so the
default budget suits instances up to a few thousand cities; `sfc` and `popmusic` remain the
larger-input paths. Memory is O(n · k) for the candidate list plus O(n) working arrays.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `epochs` | `2000` | Shake budget. `0` disables the epoch cap and requires `stagnation_epochs > 0`. |
| `stagnation_epochs` | `0` | Stop after this many consecutive non-improving shakes. `0` disables the stop. |
| `n_nearest` | `10` | Candidate-list width. Used as given; `6` stays `6`, so a width sweep measures distinct configurations. The default was chosen by the 10/16/20 sweep. |
| `seed` | unset | Fixed RNG seed. Unseeded runs draw from system entropy. |
| `plateau_epochs` | ignored | Rejected in `[vns]` and documented as ignored on the CLI; the solver has no plateau restart. |

The WASM bridge exposes no VNS-specific parameters in this version and uses the defaults.
The API exposes `epochs`, `stagnation_epochs`, `n_nearest`, and `seed`.

## Usage

```bash
# auto-expands to pipeline(nn, variable_neighborhood_search)
teeline solve vns -i ./data/tsplib/berlin52.tsp

# explicit alias
teeline solve variable_neighborhood_search -i ./data/tsplib/berlin52.tsp

# reproducible run
teeline solve vns --seed 7 -i ./data/tsplib/berlin52.tsp

# narrower candidate lists and a longer budget
teeline solve vns --n_nearest 8 --epochs 4000 -i ./data/tsplib/dsj1000.tsp

# skip the automatic nearest-neighbour prefix
teeline solve vns --no-seed -i ./data/tsplib/berlin52.tsp

# compose with a stronger constructive stage
teeline pipeline --steps=sfc,vns -i ./data/tsplib/berlin52.tsp
```

## Benchmark notes

Tier A, release build, five unseeded runs per instance, 300 s `meta` budget, measured through
the CLI's `nn → vns` prefix. All 60 runs are valid, with no timeouts. berlin52 7,542 (0.00%),
kroA100 21,282 (0.00%), a280 2,579 (0.00%), and dsj1000 18,792,288 (+0.71%). The dsj1000
spread is 18,779,536 to 18,947,528 and its slowest run takes about 37 s, well inside the
budget. gr120 (+0.20%) and ch150 (+0.44%) are the only instances above 0.1%, and every
instance beats or ties the published `2opt` median.

On the same machine, the five-run GVNS median is at least as good as `lk --n_nearest 10` and
`gls` on kroA100 (21,282 vs 21,353 and 21,320), a280 (2,579 vs 2,631 and 2,627), and dsj1000
(18,792,288 vs 18,967,292 and 19,582,412). On dsj1000 it is also 4.4× faster than the
equal-width `lk` (37 s vs 164 s); `gls` is faster there but 4.2% worse. On att532, measured
outside Tier A, GVNS wins at 27,867 against 27,940 for `lk --n_nearest 10`, 28,199 for `gls`,
and 28,867 for `2opt`. The claim to quote is "matches or beats up to n = 280, quality win on
dsj1000"; the prototype's "6% better than `lk`" figure came from the CLI's `n_nearest = 3`
default and is not valid.

Seeded runs are reproducible: five runs with `--seed 7` on berlin52, a280, and dsj1000 return
identical tours. The default is unseeded, so the benchmarks report a spread and
`bench/solvers.json` keeps `deterministic: false` with the seeded evidence recorded.

## References

- Mladenović, N. & Hansen, P. (1997) — "Variable neighborhood search", *Computers & Operations Research*, 24(11), 1097–1100. <https://doi.org/10.1016/S0305-0548(97)00031-2>
- Hansen, P. & Mladenović, N. (2001) — "Variable neighborhood search: Principles and applications", *European Journal of Operational Research*, 130(3), 449–467. <https://doi.org/10.1016/S0377-2217(00)00100-4>
- Hansen, P., Mladenović, N., Brimberg, J. & Moreno Pérez, J. A. (2019) — "Variable Neighborhood Search", in *Handbook of Metaheuristics*, ch. 3, 57–97. <https://doi.org/10.1007/978-3-319-91086-4_3>

## Changelog

| Date | Version | Change |
| --- | --- | --- |
| 2026-12-06 | 1.0.0 | Initial GVNS metaheuristic: first-improvement 2-opt and or-opt descent, escalating reversal shakes with a double-bridge at k = 4, strict acceptance, seeded determinism, `epochs`/`stagnation_epochs`/`n_nearest`/`seed` options, and `nn` auto-seed. |
