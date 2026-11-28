# Fourier scaling experiments

Investigation: why the Fourier-basis constructive solver degrades on larger instances, and
whether scaling or optimizer changes fix it. Status: completed; no production defaults
changed. The solver page lives in [`docs/algorithms/fourier.md`](../algorithms/fourier.md).

Related: [#185](https://github.com/timgluz/teeline/issues/185) (solver),
[#371](https://github.com/timgluz/teeline/issues/371) (CLI/TOML flags), and the
["Fourier algorithm"](https://github.com/timgluz/teeline/blob/master/teeline-web/src/content/blog/fourier-algorithm-how-it-came-to-be.md)
blog post.

## What was investigated

On a280 (280 cities), the shipped defaults (`k_max=4, m=200`) land at +103.4% gap, more than
double the optimal tour length, against +13.3% on berlin52. The investigation asked:

- Is the blowup a capacity problem (`k_max`, the number of coefficients) or a curve-resolution
  problem (`m`, the number of samples)?
- Does a better optimizer (Adam) converge faster or to a better tour?
- Can the brute-force nearest-sample search be replaced with something faster, so `m` scaling
  becomes practical?
- Should any of this change the shipped defaults, or only become a manual knob?

## Research tree

```text
root: close the a280 quality gap without making Fourier slow
├─ B1 scale k_max                 adopted as a manual flag; dominant lever
├─ B2 scale m                     rejected: expensive and no reliable quality gain alone
├─ B3 Adam optimizer             dead end: worse than plain gradient descent
├─ B4 KD-tree nearest sample     positive 2-4x speedup, not a default change
└─ B5 grid/bucket sample index    unexplored; possible follow-up if m scaling matters later
```

## Evidence

a280, berlin52-style defaults unless stated:

| Config | Standalone gap | Wall time |
| --- | ---: | ---: |
| `k_max=4, m=200` (default) | +103.4% | 0.72s |
| `k_max=4, m=1120` (4n) | +117.8% | — |
| `k_max=16, m=1120` | +21.9% | 18.6s |
| `k_max=24, m=1120` | +16.6% | 31.0s |
| `k_max=32, m=1120` | +15.9% | 45.2s |
| `k_max=32, m=200` | +24.6% | **8.5s** |

`k_max` is the lever. Scaling `m` alone made quality worse, and the gradient step's
nearest-sample search is `O(n·m)`, so `m=4n` turned a sub-second solve into tens of seconds.

**Adam was a dead end.** At its best swept learning rate (`lr=0.02`), Adam reached +25.4%
standalone and +8.8% after 2-opt, against plain gradient descent's +24.6% and **+7.6%**.
At the shipped `lr=0.05` it was far worse (+44.3%). The leading hypothesis is that this is
full-batch descent, so Adam's per-sample smoothing does not apply, and its momentum/variance
accumulators start cold for each newly unlocked coefficient in the coarse-to-fine schedule.

**The KD-tree nearest-sample swap was positive but not a default change.** Reusing
`src/tsp/kdtree.rs` in `nearest_sample` gave:

| Config | Brute force | KD-tree | Speedup | Gap (brute / kd-tree) |
| --- | ---: | ---: | ---: | --- |
| `k_max=4, m=200` | 706ms | 187ms | 3.8x | +103.4% / +104.5% |
| `k_max=32, m=200` | 8.52s | 4.25s | 2.0x | +24.6% / +25.0% |
| `k_max=32, m=1120` | 45.3s | 19.2s | 2.4x | +15.9% / +15.8% |

The speedup is real but below the `O(log m)` ceiling because the tree is rebuilt every
gradient step. A grid or bucket index exploiting the even spacing of samples in parameter
`s` was not tried.

## Decision and reasons

No defaults changed, no auto-scaling, no wall-time guard. `--k-max` and `--m` are manual CLI
flags and `[stage.fourier]` TOML fields (GH #371), so a user can trade runtime for quality
without the solver silently changing behaviour on large instances. The a280 table and the
"start with `k_max`" guidance are in the solver page.

## Reusable findings

- Capacity (`k_max`) is the quality lever; curve resolution (`m`) is not.
- Post-2-opt quality can rank configs differently from standalone quality. Fourier is usually a
  warm-start, so judge it after the polish pass.
- Adam is a poor drop-in for this full-batch, coarse-to-fine objective. Do not retry it without
  a different schedule.
- A rebuilt-per-step KD-tree gives 2-4x, not `O(log m)`. Amortize or use a bucket index before
  investing in `m` scaling.
- Do not change a constructive solver's defaults from a single-instance experiment; expose a
  flag first.
