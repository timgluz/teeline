# Karp Planar Partitioning

Issue: [#843](https://github.com/timgluz/teeline/issues/843). Status: declined.

Declined on 2026-12-05 after the b1 prototype. The geometric decomposition is a good
teaching idea, but it is not a competitive solver, and the large-instance win over `popmusic`
was a weak-sibling effect. Record PR:
[#850](https://github.com/timgluz/teeline/pull/850).

## What was proposed

Issue #843 proposes `karp-partitioning` in the `decomposition` family. It recursively bisects
the 2D bounding box along the longer axis until each leaf has at most B cities, solves each
leaf exactly with BHK or branch-and-bound, and stitches adjacent cells along shared cut
boundaries. It claims O(n log n) on large 2D instances and a quadtree explainer that shows
exact sub-tours snapping together.

## Premise check

- **The issue says quadtree, but describes a k-d tree.** A quadtree splits a box into four
  equal quadrants. The issue's recursive two-way bisection is a k-d tree. Karp (1977) uses a
  median cut parallel to the shorter side, with the median city shared across the boundary;
  his alternative grid partition doubles the shortest cross-cut edge to connect cells.
- **The patch rule is the algorithm, and the issue leaves it out.** Exact leaf tours do not
  compose. A single shared-city patch, a boundary-band 2-opt merge, and an all-pairs 2-opt
  merge are different algorithms with different quality and cost.
- **The O(n log n) claim does not hold for the natural merge.** The partition is
  O(n log n), and the exact leaves are O(n B 2^B), but the all-pairs cross-tour 2-opt merge
  is Theta(n^2). A boundary-restricted merge restores O(n log n) by searching a strict subset
  of the reconnections, so it can only match or worsen the quality.
- **The literature is not encouraging.** Karp's original one-shot partitioning is reported at
  +49.2% at n=100, +56.1% at n=1000, and +76.0% at n=10000 over the Held-Karp lower bound on
  uniform Euclidean instances (Johnson 1990, cited by Valenzuela and Jones). The prototype
  tests whether a full cross-tour 2-opt merge rescues that.

## Research tree

Root: add a `karp-partitioning` solver. The acceptance bar was written before the prototype:
beat `nn` and `sfc` on the four core 2D instances and on att532 and pr1002; match or beat
`popmusic` on at least 2 of the 4 core instances; `pipeline(karp, 2opt)` must beat
`pipeline(sfc, 2opt)` and stay competitive with `pipeline(nn, 2opt)`; under 2 s on dsj1000;
deterministic.

| id | parent | hypothesis | status | evidence |
| --- | --- | --- | --- | --- |
| `b1-kd-best-2opt` | root | k-d median bisection with exact BHK leaves and a best all-pairs 2-opt merge beats `nn`/`sfc` and matches or beats `popmusic` on 2/4 core instances. | `prototype-prune` | Best of B=8/12/16 loses to `nn` on a280 (3,174 vs 3,157) and beats `popmusic` only on dsj1000 (1/4). See the evidence table. |
| `b2-kd-boundary-merge` | `b1` | Restricting the merge to a boundary band preserves quality and restores O(n log n). | `analytical-prune` | The boundary merge searches a strict subset of b1's edge pairs, so it cannot repair the a280, berlin52, or kroA100 losses. |
| `b3-karp-1977-original` | root | Karp's shared-city patch clears the bar. | `analytical-prune` | Literature puts one-shot Karp at +49% to +76% over the Held-Karp bound, well behind `nn` and `savings`. |
| `b4-post-2opt-polish` | `b1` | An inline global 2-opt polish rescues the solver. | `analytical-prune` | Composition belongs in the pipeline (lesson 10). As the `pipeline(b1, 2opt)` control it splits 3-3 with `pipeline(nn, 2opt)`, and loses to the `savings`, `insertion`, and `greedy_edge` seeds. |
| `b5-sfc-popmusic-control` | root | `popmusic` and `pipeline(sfc, popmusic)` already cover the decomposition niche. | `settled` | `popmusic` beats b1 on 3 of 4 core instances; b1 beats `popmusic` only on dsj1000, and stronger constructors beat b1 there. |
| `b6-strip-or-quadtree-spatial` | root | A four-way quadtree or strip partition beats the k-d median cut. | `analytical-prune` | A strip partition is weaker; a four-way split adds more merge seams and can create unbalanced leaves on clustered instances. |
| `b7-larger-leaves-or-path-fix` | `b1` | Larger leaves or fixed-endpoint leaf paths rescue the quality. | `analytical-prune` | That moves toward `popmusic`'s window DP, so the improvement belongs in `popmusic`, not a parallel solver (lesson 16). |
| `b8-multi-edge-patch` | `b1` | A multi-edge or or-opt patch rescues the quality. | `analytical-prune` | That is a local search after construction, which belongs in the pipeline (lesson 10). |
| `b9-pipeline-b1-popmusic` | root | `pipeline(b1, popmusic)` is a useful seed for `popmusic`. | `analytical-prune` | This is a seeding question for `popmusic`, not a new solver. b1 is a weaker seed than `savings`, `insertion`, and `greedy_edge`. |

## Evidence

### Prototype

`/tmp/opencode/research/karp-partitioning/b1-prototype/` (throwaway Rust crate). The crate
depends on the repo for TSPLIB parsing and `DistanceSource`, so EUC_2D, ATT, GEO, CEIL_2D,
and EXPLICIT distances match the baselines. It splits the longer bounding-box axis at the
median city, tie-broken by `(primary coordinate, secondary coordinate, city id)`, solves each
leaf with a dense Held-Karp, and merges sibling tours with the cheapest cross-tour 2-opt,
trying both orientations and breaking ties at the first minimum. One-city leaves are inserted
at the cheapest 2-edge position. No global 2-opt runs inside the solver.

### Results

Baselines and b1 are fresh in the same session; b1 is the best of B=8/12/16.

| instance | n | nn | sfc | popmusic | b1 | b1 gap | b1 vs nn | b1 vs popmusic | wall |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | ---: |
| berlin52 | 52 | 8,980 | 9,095 | 8,098 | 8,799 | +16.67% | beats | loses | 11 ms |
| kroA100 | 100 | 27,807 | 29,761 | 23,498 | 23,949 | +12.53% | beats | loses | 9 ms |
| a280 | 280 | 3,157 | 3,555 | 3,064 | 3,174 | +23.07% | loses by 0.54% | loses | 4 ms |
| dsj1000 | 1,000 | 24,631,468 | 26,509,716 | 23,391,160 | 21,787,426 | +16.76% | beats | beats | 853 ms |
| att532 | 532 | 35,516 | 39,498 | 34,427 | 33,264 | +20.15% | beats | beats | 207 ms |
| ali535 | 535 | 253,127 | 288,488 | 244,467 | 250,385 | +23.74% | beats | loses | 154 ms |
| pr1002 | 1,002 | 331,103 | 363,531 | 312,869 | 303,450 | +17.14% | beats | beats | 842 ms |
| gr17 | 17 | 2,187 | 2,334 | 2,085 | 2,090 | +0.24% | beats | loses | 0.2 ms |
| gr120 | 120 | 9,351 | 9,911 | 8,688 | 7,657 | +10.30% | beats | beats | 90 ms |

B sweep (cost at B=8/12/16): berlin52 8,913/8,913/8,799; kroA100 25,907/25,435/23,949;
a280 3,276/3,174/3,174; dsj1000 23,182,700/23,182,700/21,787,426; att532
34,106/34,044/33,264; ali535 254,846/254,088/250,385; pr1002 320,392/320,392/303,450;
gr17 2,090/2,090/2,090; gr120 8,146/8,146/7,657.

The median split makes leaf size about n/2^k, so B only changes the result when it crosses a
leaf-size boundary. For n near 1000, B=8 and B=12 produce the same leaves; B=16 is best or
tied everywhere. Taking the best B is effectively fixing B=16. The a280 B=20 run reaches 3,111
(beats nn) but still loses to `popmusic` 3,064; it has no saved artifact.

### The large-instance win is against a weak sibling

The reviewer re-measured the constructors the pack omitted. b1 beats `popmusic` on att532,
dsj1000, and pr1002, but loses to the stronger constructors on the same instances:

| instance | b1 | savings | insertion | greedy_edge | or_opt | 2opt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| att532 | 33,264 | 30,374 | 30,173 | 33,093 | 31,569 | 30,432 |
| dsj1000 | 21,787,426 | 20,475,032 | 20,600,348 | 21,706,226 | 20,921,296 | 21,246,572 |
| pr1002 | 303,450 | 286,926 | 282,082 | 310,515 | 284,944 | 282,381 |
| a280 | 3,174 | 2,857 | 3,002 | 3,111 | 2,843 | 2,798 |
| kroA100 | 23,949 | 22,568 | 23,373 | 24,195 | 23,131 | 22,800 |
| berlin52 | 8,799 | 8,376 | 8,118 | 9,951 | 8,098 | 8,193 |

`popmusic` is seeded from `nn`, so its large-instance numbers are weak. Beating it does not
make b1 competitive.

### Controls

`pipeline(sfc, popmusic)` and `pipeline(nn, 2opt)` were measured, plus the b1 pipeline:

| instance | sfc,popmusic | sfc,2opt | nn,2opt | b1,2opt |
| --- | ---: | ---: | ---: | ---: |
| berlin52 | 8,061 | 8,523 | 8,193 | 8,089 |
| kroA100 | 24,086 | 27,130 | 22,800 | 23,410 |
| a280 | 2,877 | 3,018 | 2,798 | 2,934 |
| dsj1000 | 23,516,248 | 22,373,910 | 21,246,572 | 20,739,714 |
| att532 | 33,055 | 32,210 | 30,432 | 30,268 |
| pr1002 | 313,074 | 307,840 | 282,381 | 288,052 |

`pipeline(b1, 2opt)` beats `pipeline(sfc, 2opt)` on all six, but loses to
`pipeline(savings, 2opt)` on all six and to the `insertion` and `greedy_edge` seeds on five of
six. It splits 3-3 with `pipeline(nn, 2opt)`. b1 is a weak seed, not a missing one.

### Correctness, degenerates, and determinism

The merge and leaf solver were checked two ways: whole-instance B=32 on gr17 reproduces the
exact optimum 2,085, and brute-force enumeration for n=3..9 at forced-merge B=n/2 matches the
optimal cost in every case. Degenerate cases pass: n=0..4, 20 all-duplicate points, 30
collinear points, 30 identical points at a cut, a cut with all cities on one side, 1-city
leaves, and EXPLICIT gr17/gr120. Five runs are bit-identical on berlin52, a280, dsj1000, and
gr17.

### What the evidence does not show

- Instances above 1,002 cities. The O(n log n) merge could matter at larger n, but only if
  quality were competitive, and it is not.
- b2's quality. It can be no better than b1's because it searches a subset of the merges.
- `pipeline(b1, popmusic)` and `pipeline(savings, popmusic)`.
- The a280 B=20 artifact is not saved.

## Decision and reasons

**Declined.** The scout, the prototyper, and the reviewer all returned `decline`.

- **The pre-written falsifier fired.** b1 loses to `nn` on a280 (3,174 vs 3,157) and beats
  `popmusic` on only 1 of the 4 core 2D instances.
- **The large-instance wins are against a weak sibling.** `savings`, `insertion`, and
  `greedy_edge` beat b1 on att532, dsj1000, and pr1002. The `popmusic` comparison is a
  weak-baseline artifact (lesson 14).
- **b1 is a weak pipeline seed.** `pipeline(b1, 2opt)` loses to the `savings`, `insertion`, and
  `greedy_edge` seeds and splits with `pipeline(nn, 2opt)`.
- **The complexity claim does not hold.** The all-pairs merge is Theta(n^2). b2 can restore
  O(n log n) only by searching fewer reconnections, so it cannot rescue the quality.
- **Repo fit.** The catalogue already has 26 solvers, including `popmusic` and `sfc` in the
  decomposition/geometric space and `savings`, `insertion`, and `2opt` as stronger
  constructors. A new `Solvers` variant would add CLI, TOML, API, WASM, docs, and benchmark
  work without measured value (lessons 5, 10, and 16).

What would change the decision:

- A partition-and-patch variant that beats `savings` and `insertion` as a constructor on at
  least 3 of the 4 core instances while staying under 2 s on dsj1000. The b1 data gives no
  reason to expect this.
- An O(n log n) boundary-stitching variant that is tested on n >= 5,000 coordinate instances
  against `sfc` and `pipeline(sfc, 2opt)`; the b1 evidence says the quality is not there.
- A separate `popmusic` improvement: its weak large-instance quality comes from its `nn` seed,
  so measure `pipeline(savings, popmusic)`. That belongs to `popmusic`, not a new
  `karp-partitioning` solver.

## Reusable findings

- **The issue's quadtree is a k-d tree.** Karp's median cut is two-way and shares the median
  city; a quadtree is four-way. The distinction matters for both the cut count and the patch
  rule.
- **Exact leaves do not compose.** A leaf can be solved optimally and the global tour can
  still lose to a greedy constructor. The patch rule, not the leaf solver, is the algorithm.
- **The O(n log n) claim needs the merge counted.** Partition plus leaves can be near-linear,
  but an all-pairs cross-tour merge is Theta(n^2). The boundary-restricted version is a
  different, weaker algorithm.
- **A large-instance win over a weak sibling is not a niche.** `popmusic` is seeded from `nn`;
  `savings` and `insertion` beat b1 on the same instances. Lesson 14 applies.
- **The educational value is an explainer, not a solver.** The k-d cut tree, exact leaf tours,
  and residual boundary crossings make a strong visual. It can live as a concept explainer or
  a blog post using existing fixtures, without a 27th `Solvers` variant. The visual is not a
  reason to keep a solver that loses to `nn` on a280 and to `savings`/`insertion` on the large
  instances.

## Review trail

- **Scout (Gemini 4 Hydrogen).** Recommended `prototype` for b1, then `decline` after the
  evidence. Distinguished k-d from quadtree, found the shared-city patch rule, checked the
  exact solver and pipeline APIs, and built the tree. Cited lessons 1, 5, 7, 8, 9, 10, 12,
  14, and 15.
- **Prototyper (DeepSeek V4 Pro).** Ran b1, the B sweep, the controls, the degenerate cases,
  the determinism check, and a brute-force correctness check. Recommended `decline`. The
  evidence is in `/tmp/opencode/research/karp-partitioning/`.
- **Reviewer (Opus 5.5).** `decline`. Re-measured every baseline, confirmed the code and the
  bar accounting, and added the stronger constructors that show the `popmusic` win is a weak
  sibling. Proposed the `popmusic` seed follow-up. Cited lessons 1, 5, 10, 12, 14, 15, and 16.
- **Consensus.** 3/3 decline. No dissent, no adjudicator.
- **Issue.** Commented with the evidence and closed as not planned on 2026-12-05.

## References

- Karp, *Probabilistic Analysis of Partitioning Algorithms for the Traveling-Salesman Problem
  in the Plane*, Mathematics of Operations Research 2(3):209-224, 1977.
  [DOI](https://doi.org/10.1287/moor.2.3.209)
- Johnson, *Local optimization and the traveling salesman problem*, 1990. Cited for the
  one-shot Karp quality figures.
- Johnson & McGeoch, *The Traveling Salesman Problem: A Case Study in Local Optimization*,
  1997.
