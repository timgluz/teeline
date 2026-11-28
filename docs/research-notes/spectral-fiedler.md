# Spectral Fiedler (`spectral_fiedler`)

Issue: [#646](https://github.com/timgluz/teeline/issues/646). Status: declined 2026-11 after
the quality probe failed. Do not build the sparse eigensolver or the option surface as
specified.

This file keeps the durable findings. The candidate row lives in
[`docs/algorithm-candidates.md`](../algorithm-candidates.md); the process lessons are in
[`lessons.md`](lessons.md).

## What was proposed

A constructive heuristic: build a symmetric kNN affinity graph from the distance source, give
it self-tuning weights, compute a 2D embedding from the two smallest non-trivial eigenvectors
of the symmetric normalized Laplacian, and sort cities by polar angle.

## Research tree (retrospective)

The tree the scout should have produced, with the evidence that pruned each branch:

```text
root: spectral ordering on a kNN graph, bar = beat nn on the Tier A set
├─ B1 polar angle on the L_sym embedding
│     prototype-prune: +68% berlin52, +367% a280 (nn +19%, +22%)
├─ B2 1D Fiedler order
│     prototype-prune: +130% to +350% on a280 and att532
├─ B3 recursive Fiedler bisection
│     prototype-prune: same range as B2
├─ B4 strips or Hilbert curve in spectral coordinates
│     prototype-prune: +130% to +350%; raw-coordinate versions +47% to +59%
└─ B5 circular seriation on a thin annulus
      promising, but scope-limited: 13.35 vs nn 17.21 on the annulus
```

The tree is what stops a later session from retrying B1 to B4 without new evidence.

## Quality probe (the decisive finding)

A prototype with exact dense eigenvectors, union-kNN `k = 12`, self-tuning `sigma` with
`r = 7`, MST bridging, and TSPLIB rounding measured the tour against `nn` and `sfc`:

| Instance | Polar (self-tuning) | `nn` |
| --- | ---: | ---: |
| berlin52 | +68% | +19% |
| kroA100 | +161% | +31% |
| gr120 (EXPLICIT) | +136% | +35% |
| a280 | +367% | +22% |
| att532 | +423% | +28% |
| dsj1000 | +267% | +32% |
| uniform 2000 | about +740% | +28% |

The berlin52 and a280 rows were reproduced independently on this machine. Unit weights were
no better than self-tuning.

**Mechanism.** The lowest Laplacian eigenvectors of any geometric graph on a filled region
approximate the domain's lowest Neumann modes. The embedding is a smooth warp of the input, so
sorting by angle is a radial sweep that zigzags in radius and grows the tour like `n`, not
`sqrt(n)`. A plain angular sweep in the original coordinates gives +298% on a280 and +390% on
att532, close to the spectral result. On elongated domains `u3` becomes the second harmonic of
the long axis and the order degenerates to a 1D sort.

**Cost/benefit.** The implementation cost is high: a sparse normalized-Laplacian eigensolver
with block subspace iteration and Rayleigh–Ritz, an affinity builder with self-tuning weights
and MST bridging, five options threaded through CLI, TOML, WASM, and web, plus docs and
benchmark coverage. That is not worth paying for tours that sit below `nn` and `sfc`. The
complexity is only justified if the quality bar is cleared first.

**Where it works.** On a thin annulus the polar order matches the geometric sweep and beats
`nn` (13.35 vs 17.21). This is circular seriation, not a TSP constructor.

**No readout rescues it.** 1D Fiedler order, strips and Hilbert curves in spectral coordinates,
polar strips, and recursive Fiedler bisection all gave +130% to +350% on a280 and att532. Strips
and Hilbert on raw coordinates gave +47% to +59%, so the embedding itself is the problem. With
a 2-opt pass the polar tour reached +5% (berlin52), +6% (kroA100), +15% (a280), against +7%,
+9%, +9% for `nn` plus 2-opt, so it is not a better seed either.

## Eigensolver findings that still hold

These are correct and reusable if a future algorithm needs the same primitive:

- `Q = 2I - L_sym = I + D^{-1/2} A D^{-1/2}` (spectrum `[0, 2]`) avoids the `-1` eigenvalue
  trap that plain iteration on `D^{-1/2} A D^{-1/2}` hits on bipartite components.
- Project out `q1 = D^{1/2}·1` before and after each matvec.
- Isolated vertices use `D^{-1/2}_ii = 0`, so `Q_ii = 1`. A `2 v_i` rule creates an eigenvalue
  at `2` degenerate with the trivial one.
- The residual uses `L_sym x = 2x - Qx`, so no extra matvec is needed.
- Convergence is `O(n/k)` iterations, not a fixed budget: block iterations to `1e-7` at `p = 4`
  were berlin52 86, kroA100 375, a280 940, att532 2327; dsj1000 had not converged at 3000.
  A Chebyshev filter cut matvecs 8 to 10 times in the prototype.
- Weakly connected graphs break the embedding: on dsj1000 the bridge weight underflowed to
  `2.9e-10`, `lambda2` was `3e-13`, and `u2` became a component indicator. With four or more
  components the near-null space is larger than the two eigenvectors we need, and the dense
  oracle and the converged iterate produced different tours.

## Corrections made during research

- Plain iteration on `D^{-1/2} A D^{-1/2}` fails on bipartite graphs (the `-1` trap).
- "Shift-and-invert" was the wrong name for shifted power iteration.
- The `2 v_i` isolated-vertex rule was a bug; use the von Luxburg convention instead.
- Trigonometric seeds land on the exact eigenvectors of a ring-numbered cycle; use
  `splitmix64` seeds.
- Exact `O(n^2)` kNN everywhere conflicts with `docs/patterns.md`; keep it to the spike.
- Dropping `--polish-2opt` keeps the solver a pure constructor.
- The polar readout is a radial sweep in disguise; it is not a competitive TSP constructor.

## Revisit conditions

Any revisit starts with a cheap quality-first probe, not the sparse solver: dense
eigenvectors, the affinity builder, and the readout on the Tier A set including `dsj1000` and
`gr120`, against a pre-written acceptance bar. Build the sparse eigensolver only if that probe
clears the bar.

If a future version ships anyway, scope it as a seriation-style ring demonstrator (thin
annulus, circular ordering) and document the linear-in-`n` failure on filled 2D regions.

## Open threads

- Whether a non-polar readout (not the 1D Fiedler order, strips, Hilbert, or recursive
  bisection tried here) could make the embedding useful.
- Whether the reusable eigensolver primitive is worth keeping on its own.

## Review trail

- Proposed by Gemini (hydrogen) and tracked in issue #646.
- Gemini drafted the spike specification; Opus cross-checked it and found the isolated-vertex
  bug and the repo-pattern conflict.
- A third research-model review (Claude) challenged the premise, built the dense prototype, and
  found the tour-quality failure. Its berlin52 and a280 numbers were reproduced independently.
