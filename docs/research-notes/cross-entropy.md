# Cross-Entropy Method

Issue: [#841](https://github.com/timgluz/teeline/issues/841). Status: declined.

Declined on 2026-12-05 after two prototype branches. The standalone transition-matrix CEM
loses to `nn` at n = 100 and above, and the fix that rescues it turns it into `aco`. Record
PR: [#848](https://github.com/timgluz/teeline/pull/848).

## What was proposed

Issue #841 proposes a `cross-entropy` solver in the `meta` family. It maintains an n x n
Markov transition matrix `P_ij`, samples N tours per epoch, selects the top `rho` elite
quantile, and updates `P` by smoothed maximum-likelihood estimation. The issue claims
O(epochs × N × n) and frames the algorithm as a principled information-theoretic contrast to
`aco`.

## Premise check

Three things had to be settled before the prototype.

- **Complexity.** Sampling one next city from a dense row is O(n) per step, so a dense
  transition-matrix sampler is O(epochs × N × n^2), not O(epochs × N × n). A candidate-list
  sampler over k nearest cities is O(epochs × N × n × k). The issue's complexity claim is
  wrong.
- **Valid tours.** A raw Markov chain can revisit cities. The prototype fixes the start at
  dense position 0, renormalizes each row over the unvisited cities, and falls back when the
  unvisited row sum is zero or non-finite. This produces a Hamiltonian tour by construction.
- **Literature.** The issue describes the canonical node-transition CE-TSP from Rubinstein
  (1999) and De Boer et al. (2005). That formulation uses N = Theta(n^2) samples per epoch
  and no distance heuristic during sampling. At a280 and dsj1000, the literature sample
  count is far outside the 300 s meta budget, so the prototype used modest N and measured
  what that buys.

`aco` already samples tours from a transition probability `tau^alpha * (1/d)^beta` over the
unvisited cities (`src/tsp/ant_colony.rs`). The difference is the update rule: CEM fits the
elites, ACO deposits pheromone from every ant. That difference is the candidate's whole
niche, and it is also where the prototype ran into trouble.

## Research tree

Root: add a standalone `cross-entropy` solver. The acceptance bar was written before the
prototype:

- hard floor: beat `nn` on all Tier A instances, with valid tours and finite costs;
- sibling bar: match or beat `aco` on at least 9 of 12, including kroA100, a280, and dsj1000;
- competitiveness: beat `2opt` on at least half of the n >= 48 instances;
- runtime: inside the 300 s meta budget, targeting dsj1000 under 60 s;
- determinism: the same seed produces a bit-identical tour and cost.

| id | parent | hypothesis | status | evidence |
| --- | --- | --- | --- | --- |
| `b1-dense-masked` | root | Dense n x n masked CEM beats `nn` everywhere and `aco` on a280/dsj1000. | `prototype-prune` | Optimal on burma14 (3,323) and beats `nn` on berlin52 (7,955 vs 8,980), but blows up on kroA100 (53,356 vs 27,807), a280 (13,679 vs 3,157), and dsj1000 (257,086,820 vs 24,631,468). |
| `b2-candidate-list` | `b1-dense-masked` | A k-NN candidate list cuts the per-step cost enough to spend the budget on more samples and beat `nn`. | `prototype-prune` | k in {4,6,8,12,16,32}, N up to 1000: berlin52 7,830 (beats `nn` and `2opt`, loses to `aco` 7,705), kroA100 31,061 (+11.7% vs `nn`), a280 4,121 (+30.5% vs `nn`), dsj1000 49,487,000 (+100.9% vs `nn`) in 53 s. Candidate lists shrink the gaps but do not close them. |
| `b3-edge-prob-face` | `b1-dense-masked` | Boltzmann or FACE reweighting, or independent edge-Bernoulli marginals, rescue the collapse. | `analytical-prune` | Edge-Bernoulli plus subtour repair duplicates `memetic_eax`'s ground and is dominated by it. Rubinstein and Kroese (2004, section 5.5) find FACE only marginally better than standard CE on ft53, so it cannot bridge a 2x to 10x gap at n >= 100. |
| `b4-cem-2opt-hybrid` | `b1-dense-masked` | Polishing CEM tours with 2-opt clears the bar at small N. | `analytical-prune` | Post-hoc `pipeline(cem, 2opt)` starts from a worse tour than `pipeline(nn, 2opt)`. Inner-loop memetic CEM departs from the issue's standalone-CEM premise (lesson 10) and is dominated by `memetic_eax` (0.00% on dsj1000 in 30.2 s) and `gls` (+1.86% a280, +4.94% dsj1000, deterministic). The equal-budget multi-start `2opt` control belongs to a future memetic-EDA proposal, not this candidate. |
| `b5-perm-param-rk-pl` | root | Position, rank, or key models (node placement, Random Keys, Plackett-Luce) avoid O(n^2) transition sampling. | `analytical-prune` | Cyclic shift invariance gives every tour 2n equivalent representations, so rank and key MLE smear the edge structure. If edge-aware b1 and b2 lose above n = 100, adjacency-blind models cannot beat them. |
| `b6-ce-persistent-eta` | root | Keeping a persistent distance heuristic in the sampling rule rescues CEM at scale. | `analytical-prune` | The obvious rescue is to sample from `P_ij * (1/d_ij)^beta` and fall back to the nearest unvisited city. That is Ant System with an elite-quantile update, which `src/tsp/ant_colony.rs` already implements without the elite update. If the elite update helps, it is an `aco` improvement, not a new solver (lessons 5 and 16). |

## Evidence

### Prototype

`/tmp/opencode/research/cross-entropy/` (throwaway Rust crate, `src/main.rs`, `EVIDENCE.md`).
The crate depends on the repo as a path dependency only for TSPLIB parsing and
`DistanceSource`, so EUC_2D rounding, EXPLICIT matrices, and cost accumulation match the
baselines. No production code was written.

b1 is the dense masked sampler. b2 reuses the same crate with `--mode cl --k <k>`; each step
samples only the k nearest unvisited cities, falls back to all unvisited cities when that
subset is empty, and keeps the dense `P` for the elite MLE. Both use fixed start position 0,
top `rho` = 0.1 elites, symmetric undirected elite counts divided by 2 * |elites|, smoothing
`P = (1 - alpha) P + alpha W` with a 1e-6 floor, alpha = 0.7, epochs = 150, and the best tour
seen.

### b1 dense

| instance | n | optimum | nn | 2opt | aco | CEM | config | wall |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| burma14 | 14 | 3,323 | 4,048 | 4,040 | 3,323 | 3,323 | uniform N=300 | 0.03 s |
| berlin52 | 52 | 7,542 | 8,980 | 8,385 | 7,705 | 7,955 | uniform N=300 | 0.13 s |
| kroA100 | 100 | 21,282 | 27,807 | 24,200 | 23,625 | 53,356 | uniform N=300 | 0.40 s |
| a280 | 280 | 2,579 | 3,157 | 2,838 | 3,385 | 13,679 | inv-dist N=300 | 2.7 s |
| dsj1000 | 1,000 | 18,660,188 | 24,631,468 | 21,166,232 | 27,920,712 | 257,086,820 | inv-dist N=150 | 21.6 s |

Quality improved with N on a280 (uniform 21,455 to 17,741 to 15,309; inv-dist 16,372 to
15,630 to 13,679), so the dense branch was sample-limited, not just misconfigured.

### b2 candidate list

| instance | n | nn | 2opt | aco | CEM | config | vs nn | wall |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| burma14 | 14 | 4,048 | 4,040 | 3,323 | 3,323 | k=8 N=1000 | beats | 0.1 s |
| berlin52 | 52 | 8,980 | 8,385 | 7,705 | 7,830 | k=8 N=1000 inv-dist | beats | 0.6 s |
| kroA100 | 100 | 27,807 | 24,200 | 23,625 | 31,061 | k=8 N=1000 uniform | +11.7% | 1.7 s |
| a280 | 280 | 3,157 | 2,838 | 3,385 | 4,121 | k=4 N=1000 inv-dist | +30.5% | 5.4 s |
| dsj1000 | 1,000 | 24,631,468 | 21,166,232 | 27,920,712 | 49,487,000 | k=8 N=1000 inv-dist | +100.9% | 53 s |

a280 at k=8 across seeds 1 to 4: 4,816, 4,785, 4,837, 4,709. k=4 seed 1 gives 4,121. The
k sweep at N=1000, seed 1, inv-dist is k=4 4,121, k=6 4,602, k=8 4,816, k=12 5,166, k=16
5,405. Smaller k helps but bottoms out above `nn`.

### The b2 fallback flaw

The reviewer found that b2's fallback is effectively an uninformed jump. In candidate-list
mode, non-candidate entries start at the 1e-6 floor and only gain mass when an elite tour
happens to use them. When all k candidates are visited, the sampler renormalizes over all
unvisited cities. Those non-candidate entries are at the floor unless an elite used them, so
the tail fallback picks almost uniformly at random. Deterministic `nn` picks the nearest
unvisited city. On dsj1000 the fallback fires often, and this likely explains much of the 2x
gap.

So the b2 numbers measure "CEM with an uninformed fallback", not the best possible CEM. That
weakens any claim that CE is structurally unable to reach `nn`. The decline does not depend
on that claim. It depends on the measured losses and on the fact that the structural rescue
is ACO.

### Why the distance prior fades

With alpha = 0.7, the initial `1/d` prior keeps a weight of 0.3^t. By about epoch 10 it is at
the 1e-6 floor, and from then on the matrix learns distances only from sampled elites. That
is why the canonical CE-TSP needs N = Theta(n^2) samples. Keeping a persistent `(1/d)^beta`
in the sampling rule is what makes ACO work, and it is exactly the `b6` rescue that turns
CEM into Ant System with a different update rule.

### Degenerate cases and determinism

n = 0 and n = 1 are rejected gracefully. n = 2, 3, and 4 produce valid tours. Duplicate
points, collinear points, and an all-zero EXPLICIT matrix produce valid finite tours. EXPLICIT
gr17 and gr120 parse and produce valid tours. No NaN, no panics, every tour is a permutation.

Five runs on a280 with the same seed produced an identical cost and tour. The RNG is a fixed
splitmix64. The seeded determinism requirement is met.

### What the evidence does not show

- Whether CEM with a nearest-unvisited fallback reaches `nn` at n >= 100. The b2 prototype
  measured the uninformed fallback instead.
- Any alpha or rho sensitivity. alpha = 0.7 and rho = 0.1 were fixed; De Boer et al. suggest
  a greedier rho (0.01 to 0.03), and a lower alpha keeps the prior longer but still fades it
  by epoch 150.
- Multi-seed medians on kroA100 and dsj1000, and 7 of the 12 Tier A instances. The failing
  sibling clause already fails on the measured large instances.
- A proof that first-order CE cannot beat `nn`. There are measured losses under this
  parameterization, not an impossibility result.
- Any memetic CE result. b4 was pruned without data, which is legitimate here because it is
  a composition question.

## Decision and reasons

**Declined.** The scout, the prototyper, and the reviewer all returned `decline`.

- **Quality.** b2 loses to `nn` on 3 of the 5 measured instances: kroA100 +11.7%, a280 +30.5%,
  dsj1000 +100.9%. b1 is worse. The hard floor fails.
- **Sibling bar.** b2 loses to `aco` on berlin52, kroA100, a280, and dsj1000, and only equals
  it on burma14. The "9 of 12" clause cannot be met.
- **2-opt.** b2 beats `2opt` on burma14 and berlin52 and loses on kroA100, a280, and dsj1000.
  That is not half of the n >= 48 instances.
- **Root cause.** The candidate list helps, but the sampler is still a random walk without a
  persistent distance term. Closing the remaining gap requires N = Theta(n^2) samples or a
  persistent `(1/d)^beta`, and the latter is ACO.
- **Repo fit.** A parallel solver would duplicate `aco`'s sampling surface and add `N`, `rho`,
  `alpha`, `epochs`, `k`, and `P0` knobs. If the elite update helps, it belongs in `aco`
  (lesson 5). A 2-opt hybrid belongs in `pipeline` and is dominated by `pipeline(nn, 2opt)`
  and `memetic_eax` (lesson 10).
- **Learning value.** The CE-versus-ACO contrast is real, but it can live on the `aco` page or
  in a blog post. A solver that loses to `nn` by 2x at n = 1000 is a net negative (lesson 1).

What would change the decision:

- A CE parameterization without a persistent eta heuristic that beats `nn` on a280 and
  dsj1000 and matches `aco` on kroA100, as a median over at least 5 seeds, within 60 s on one
  CPU.
- A memetic-EDA proposal measured against an equal-budget multi-start `2opt` control that
  shows a niche beside `memetic_eax` and `gls`.
- Separately, an `aco` improvement candidate using an elite-quantile or rank-based update on
  a280 and dsj1000, where `aco` currently loses to `nn`. That is an `aco` change, not a
  `cross-entropy` solver.

## Reusable findings

- **The complexity claim was wrong.** Dense transition-matrix sampling is O(epochs × N × n^2).
  A candidate list makes it O(epochs × N × n × k), but it does not create information.
- **A first-order sampler without a distance term is a randomized greedy constructor.** It can
  win small instances (burma14 optimum, berlin52 beats `nn`) and lose at n = 100 and above. Do
  not generalize from burma14 or berlin52.
- **The fallback is part of the algorithm.** b2's uninformed fallback likely cost dsj1000.
  Future candidate-list prototypes must fall back to the nearest unvisited city or an
  eta-weighted choice, and must report the fallback policy with the numbers.
- **A prior that fades is not a heuristic.** Initializing `P0` with `1/d` does not keep the
  distance bias. A persistent term in the sampling rule is a different algorithm, and in this
  family it is ACO.
- **When the rescue turns the candidate into an existing solver, improve that solver.** This
  became lesson 16.
- **A candidate-list sampler needs a heuristic fallback.** This became lesson 17.
- **The ACO elite update is a separate idea.** If someone wants to test whether elitist or
  rank-based pheromone updates help `aco` on a280 and dsj1000, that is a new `aco` improvement
  candidate with its own bar.

## Review trail

- **Scout (Gemini 4 Hydrogen).** Recommended `prototype` for b1, then `decline` after the
  b1/b2 evidence. Corrected the issue's O(epochs × N × n) claim, specified the masked sampling
  convention, verified that `aco` loses to `nn` on a280 and dsj1000, and pruned b3, b4, and b5
  with reasons. Cited lessons 1, 5, 7, 8, 10, 12, and 14.
- **Prototyper (DeepSeek V4 Pro).** Ran b1 and b2, reported every loss, checked degenerates
  and determinism, and recommended `decline`. The b1/b2 evidence is in
  `/tmp/opencode/research/cross-entropy/`. Cited lessons 1, 10, and 13.
- **Reviewer (Opus 5.5).** `decline`. Confirmed the sampling and MLE math, the row
  stochasticity, the smoothing, and the determinism. Corrected the b2 mechanism: the fallback
  is nearly uniform, so the numbers measure an uninformed fallback. Overturned the claim that
  sampled tours are bounded below by `nn` (b1 beats `nn` on berlin52). Added the missing `b6`
  branch and pruned it as an `aco` duplicate. Noted that the CEM numbers are best-of-sweep
  against 5-run baselines, which makes the decline conservative. Proposed lessons 16 and 17.
  Cited lessons 1, 5, 7, 9, 10, 12, and 14.
- **Consensus.** 3/3 decline. No dissent, no adjudicator.
- **Issue.** Commented with the evidence and closed as not planned on 2026-12-05.

## References

- Rubinstein, *The Cross-Entropy Method for Combinatorial and Continuous Optimization*,
  Methodology and Computing in Applied Probability 1(2):127-190, 1999.
  [DOI](https://doi.org/10.1023/A:1010091220143)
- Rubinstein & Kroese, *The Cross-Entropy Method: A Unified Approach to Combinatorial
  Optimization, Monte-Carlo Simulation and Machine Learning*, Springer, 2004.
  [DOI](https://doi.org/10.1007/b97553)
- De Boer, Kroese, Mannor & Rubinstein, *A Tutorial on the Cross-Entropy Method*, Annals of
  Operations Research 134(1):19-67, 2005.
  [DOI](https://doi.org/10.1007/s10479-005-5724-z)
