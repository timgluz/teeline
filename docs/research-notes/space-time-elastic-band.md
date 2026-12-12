# Space-time elastic band

Issue: [#871](https://github.com/timgluz/teeline/issues/871). Status: declined.

## What was proposed

Issue #871 proposes a continuous local search for the TSP. An existing discrete tour is
embedded in a physical space where cities are fixed pins and the tour is an elastic string or
a set of sliding beads. The issue also describes a force-guided variant: each city computes a
resultant pull from its two tour neighbours, and cities with a strong pull are unhooked and
reinserted along the force vector's line of action.

The issue mixes four ideas that do not share one algorithm:

1. An elastic band or sliding beads with fixed city pins.
2. A force-guided unhook-and-reinsert move.
3. A billiard or space-time trajectory.
4. A continuous elastic-net relaxation of the tour.

Only idea 2 defines a move on an existing tour. Ideas 1 and 4 are continuous optimizations of
a different object. Idea 3 has no state space, reflection law, or tour-extraction operator.

## Acceptance bar

Written before the prototype and calibrated to the `local` family. The `or_opt` floor and
`2opt` practical bar match the precedent in
[assignment-neighborhood.md](assignment-neighborhood.md). The repository's weaker
improvement-style rows (`stochastic_hill`, `tabu_search`) would lower the floor, but the
four-core `local` comparison uses `or_opt` and `2opt`. The decline below does not depend on
the stronger bar because it rests on duplication.

- **Category:** `local` improvement solver, auto-seeded from `nn`, 300 s hard timeout.
- **Floor (`or_opt`):** 8,098 / 23,131 / 2,843 / 20,921,296.
- **Practical bar (`2opt`):** 7,842 / 21,946 / 2,756 / 20,529,572.
- **Reference (`vns`):** 7,542 / 21,282 / 2,579 / 18,792,288 on the Tier A medians, and
  7,542 / 21,282 / 2,583 / 18,765,012 for `--seed 42` on the research machine.
- **Instances:** `berlin52`, `kroA100`, `a280`, `dsj1000`; `dsj1000` is in git-ignored
  `data/tsplib/`, so the committed fixture set is the first three plus `att532`.
- **Quality:** from `nn`, beat `or_opt` on at least 3 of 4 core instances and match or beat
  `2opt` on at least 2 of 4; on an unsaturated `2opt` tour, improve more than 1% on at least 2
  of 4; never worsen the supplied tour. The `vns` arm is a ceiling reading only (lesson 24).
- **Runtime and determinism:** `dsj1000` under 30 s; zero RNG or seeded, bit-identical route
  and cost across repeated runs; valid Hamiltonian tour and finite costs.
- **Falsifiers:** the branch reduces to a strict subset of an existing solver, loses to
  `or_opt` on at least 2 of 4 from `nn`, or adds less than 0.5% on a `2opt` tour.

## Research tree

Root `R0`: does any metaphor in issue #871 yield a `local` TSP solver that clears the
`or_opt` / `2opt` bar without duplicating a shipped solver?

| id | parent | hypothesis | cheapest falsifier | status | evidence |
| --- | --- | --- | --- | --- | --- |
| B1 | R0 | An elastic band or sliding beads with fixed city pins improves a tour. | Algebraic: fixed pins make the band length a function of the visit order only. | `analytical-prune` | The rubber-band algorithm is a fixed-order TSPN/TPP method (Li & Klette 2007); at zero-radius pins the shortest in-order polyline is the tour itself. Any order change is a discrete move, not a continuous one. |
| B2 | R0 | Force-guided unhook-and-reinsert beats `or_opt` and `2opt`. | Prototype B2a and B2b against the bar and a null control. | `prototype-prune` | B2a is Or-1 with a near-no-op force ranking; B2b's deterministic top-k selection loses to random selection 4/4. A force-biased sampler was not tested and would be a different remove-and-recreate candidate. Details below. |
| B3 | R0 | A billiard or space-time trajectory improves a Euclidean TSP tour. | Specification check: no move operator is defined. | `analytical-prune` | The body never defines a billiard state space, reflection law, or tour extraction. Billiard algorithms in the literature solve other problems, for example polytope volume sampling (Chalkis et al. 2023). "Space-time TSP" usually means time-dependent routing of moving targets. |
| B4 | R0 | A Durbin-Willshaw elastic-net relaxation clears the `local` floor. | Category and existing-solver check. | `analytical-prune` | An elastic net is a tour builder, not an improver of an existing tour, so it is outside the `local` category. The closest shipped relatives are `som` (Kohonen elastic ring), `fourier` (a Durbin-Willshaw-style elastic net), and `softassign` (continuous relaxation). They cover the constructive and relaxation teaching slots. |

## Evidence

### Method

- Throwaway Python/NumPy probe at
  `/tmp/opencode/research/space-time-elastic-band/` (`probe.py`, `controls.py`,
  `EVIDENCE.md`, `results.txt`, `controls.txt`, `seed/`), commit `2bd171f4`, release binary
  from the same commit. Evidence bundle:
  <https://static.tspsolver.com/evidences/space-time-elastic-band/INDEX.md>.
- TSPLIB semantics match the repo: `EUC_2D` round, `CEIL_2D` ceil (`dsj1000` is CEIL_2D),
  `f32` coordinates widened to `f64`. The probe reproduces every binary seed cost with a
  zero `f32` delta before any comparison.
- Seed tours come from the shipped binary's JSON output, so the prototype cannot drift from
  the baselines.
- Force: `F_i = (p_{i-1} - p_i)/||p_{i-1} - p_i|| + (p_{i+1} - p_i)/||p_{i+1} - p_i||`.
  The unnormalized variant `p_{i-1} + p_{i+1} - 2p_i` changes B2a results by under 1% and
  does not change a win into a loss.
- B2a is the literal single-city move: rank cities by `||F_i||`, remove one, and reinsert at
  the best position anywhere (and, as a second arm, near the force ray). B2b is the
  charitable multi-city interpretation: remove the top `k` force cities, reinsert greedily,
  repeat. The null control removes `k` random cities with the same reinsertion and a seeded
  RNG. B2b uses the normalized force only; the length-based edge-cost arm is the stand-in for
  a spring-force selection.
- The probe is dense and pure Python, not the production kernel. It is fast enough to answer
  the quality question.

### Baselines (same commit and binary)

| solver | berlin52 | kroA100 | a280 | dsj1000 |
| --- | ---: | ---: | ---: | ---: |
| `nn` | 8,980 | 27,807 | 3,157 | 24,631,468 |
| `2opt` | 7,842 | 21,946 | 2,756 | 20,529,572 |
| `2opt --n_nearest 2000` | 8,060 | 23,239 | 2,812 | 20,126,252 |
| `or_opt` | 8,098 | 23,131 | 2,843 | 20,921,296 |
| `or_opt --n_nearest 2000` | 8,098 | 23,131 | 2,821 | 20,754,008 |
| `vns --seed 42` | 7,542 | 21,282 | 2,583 | 18,765,012 |
| optimum | 7,542 | 21,282 | 2,579 | 18,659,688 |

The full-scan `2opt` switches to a first-improvement path and is weaker than the default
candidate-list best-improvement `2opt`; it is a control, not a clean full-2opt reference. The
full-scan `or_opt` is a true best-improvement scan and reproduces the pre-candidate-list
`or_opt` row on a280 and dsj1000.

### B2a from `nn`

| arm | berlin52 | kroA100 | a280 | dsj1000 |
| --- | ---: | ---: | ---: | ---: |
| anywhere (normalized) | 8,275 | 23,105 | 2,909 | 21,897,001 |
| anywhere (unnormalized) | 8,246 | 23,105 | 2,920 | 21,751,004 |
| ray (normalized) | 8,275 | 23,105 | 2,933 | 21,988,445 |
| ray (unnormalized) | 8,246 | 23,105 | 2,920 | 21,795,117 |

B2a beats `or_opt` on 1 of 4 (kroA100, -0.11%) and loses on the other three (+2.2% on
berlin52, +2.3% on a280, +4.7% on dsj1000). It loses to `2opt` on 4 of 4. The ray arm is
equal or worse than the anywhere arm, so anywhere is the strongest form.

### B2a from a `2opt` tour

| instance | `2opt` | B2a | delta | `or_opt` from the same tour | delta |
| --- | ---: | ---: | ---: | ---: | ---: |
| berlin52 | 7,842 | 7,825 | -0.22% | 7,749 | -1.19% |
| kroA100 | 21,946 | 21,916 | -0.14% | 21,818 | -0.58% |
| a280 | 2,756 | 2,721 | -1.27% | 2,716 | -1.45% |
| dsj1000 | 20,529,572 | 20,132,954 | -1.93% | 19,927,020 | -2.94% |

B2a improves more than 1% on 2 of 4, but `or_opt` applied to the same tour improves more on
all 4. The headroom is the `2opt` to `or_opt` gap, not a new neighbourhood.

### B2b deterministic selection and the null control, from `nn`, `k = 16`

| selection | berlin52 | kroA100 | a280 | dsj1000 |
| --- | ---: | ---: | ---: | ---: |
| force | 8,275 | 24,015 | 3,067 | 23,874,299 |
| highest edge cost | 8,179 | 23,488 | 3,066 | 23,703,192 |
| random (null) | 7,909 | 23,014 | 2,880 | 22,271,521 |

The deterministic force arm loses to random selection on 4 of 4, and `k = 8` repeats the
result. It stops after 52 to 58 iterations because it deterministically re-picks the same
high-force cities; the random arm explores for 135 to 200 iterations. This compares a
deterministic top-k rule with random selection, not a force-weighted sampling distribution.
Even the random null loses to `2opt` on 4 of 4.

### Structural findings

1. **B2a is Or-1.** Every accepted move is a single-city reinsertion, a strict subset of the
   full Or-1/2/3 neighbourhood in `or_opt`. Every final tour is Or-1 locally optimal.
2. **The force ranking does almost no work.** A plain Or-1-only best-improvement descent
   without any force gives the same cost on berlin52 and kroA100 (8,275 and 23,105) and a
   0.2% worse cost on a280 (2,915 vs 2,909). `dsj1000` was not run for this control. The
   control uses global best-improvement, while B2a uses a first-improving force order, so it
   is not a pure same-algorithm ablation. The structural point is that any visit order ends
   at some Or-1 local optimum, so the ranking can only choose which one.
3. **The kroA100 win is a descent-order effect.** Full-scan `or_opt` also returns 23,131, and
   a force-free Or-1-only descent also returns 23,105. The 0.11% difference is one greedy
   descent landing on a different local optimum than another greedy descent. It is not
   evidence for the force criterion and not candidate-list pruning.
4. **The deterministic top-k force rule is dominated by random selection.** It stalls; the
   random arm explores. A force-weighted sampling bias, which would be a different
   remove-and-recreate candidate, was not tested. The random null itself loses to `2opt` on
   4 of 4, so the ceiling for that family is below the bar.

### Degenerate cases and determinism

- `n = 4` square returns the optimal tour at cost 4.
- Duplicate points return a valid tour with no `NaN`.
- Collinear `n = 8` returns the optimal cost 14.
- An EXPLICIT all-zero matrix without 2D coordinates is unsupported: the force needs
  coordinates, and a distance-only fallback is out of scope.
- B2a, B2b-force, and B2b-edge are deterministic; B2b-random is seeded. Repeated runs are
  bit-identical on berlin52 and a280.

### What the evidence does not show

- A force-weighted sampling bias (probability proportional to `|F|^p`) was not tested. The
  B2b force arm is deterministic top-k selection with the normalized force. That variant
  would be a remove-and-recreate LNS candidate, not the literal #871 move.
- A length-weighted spring force was not tested for multi-city selection. B2a tested the
  unnormalized force and the result changed by under 1%; the length-based edge-cost control
  also lost to random.
- An Or-1-only control on `dsj1000` and a tour-identity check for the same-tour claim were
  not run. The control compares costs on three instances.
- The prototype is dense Python; a production Or-1 kernel would be faster, but the move set
  is already exactly Or-1 and the quality cannot improve.
- The full-scan `2opt` control is first-improvement, so it is not a clean full-2opt
  reference. It does not affect the conclusion because B2a loses to the default `2opt` on all
  four instances.
- The `dsj1000` fixture is not committed; the note records the path and the opt cost.

## Decision and reasons

**Declined.** The scout, prototyper, and reviewer agree (3/3).

- **B1 is a fixed-order method.** With fixed pins, the band's length for a fixed visit order
  is the tour length; continuous motion inside the band cannot shorten it. Changing the
  order is a discrete move, and the rubber-band literature solves the fixed-order TSPN/TPP
  problem, not a permutation-improving TSP local search.
- **B2 is measured and fails on duplication first.** The literal single-city move is Or-1, a
  subset of `or_opt`'s Or-1/2/3 neighbourhood, and its only distinctive part, the force
  ordering, does essentially no work. B2a beats `nn` on 4 of 4, so a teaching-only bar would
  pass on quality, but the move set is already owned by `or_opt`. The bar failure adds to
  the duplication: B2a loses to `or_opt` on 3 of 4 and to `2opt` on 4 of 4 from `nn`, and
  `or_opt` dominates the polish arm on 4 of 4.
- **B2b does not rescue the idea.** The deterministic top-k force rule loses to random
  selection on 4 of 4. A force-weighted sampler was not tested; it would be a different
  remove-and-recreate LNS candidate, and the random null already loses to `2opt` on 4 of 4.
- **B3 has no algorithm.** The issue does not define a billiard state space, reflection law,
  or tour extraction. No published Euclidean TSP local search supplies one.
- **B4 is out of category.** `som` and `fourier` already cover the elastic-ring and
  elastic-net constructive ideas, and `softassign` covers the continuous-relaxation teaching
  slot. A tour builder does not earn a `local` solver slot.
- **No teaching niche.** The explainer catalogue already covers `som`, `softassign`, and
  `or_opt`. The elastic-band visual would animate a physical metaphor that does not change
  the tour.

**Revisit condition:** a specified discrete move, not a selection rule inside Or-1, with a
force criterion that beats the random null on at least 3 of 4 core instances and then clears
the `or_opt` and `2opt` arms above. A published billiard or elastic-band local search with a
defined tour operator would also reopen B3. A force-weighted remove-and-recreate LNS belongs
in a separate candidate (or inside `vns`), not in #871. Nothing in the measured evidence
predicts either.

## Reusable findings

- **A selection rule inside a known neighbourhood is a no-op unless it changes the move set
  or the search trajectory.** Ranking Or-1 moves by force landed on the same costs as a
  plain Or-1 descent on two instances and differed by 0.2% on the third.
- **A destroy heuristic needs a null control, and the null must test the signal, not just
  the loop.** The deterministic top-k force rule lost to random selection, but that compares
  deterministic and random selection. A force-weighted sampler is the missing arm.
- **A subset neighbourhood can beat a superset's greedy descent on one instance.** The
  kroA100 0.11% win is a descent-order effect, not evidence for the subset. Check the
  force-free control and compare tours, not only costs.
- **Separate candidate-list pruning from neighbourhood quality.** The shipped `or_opt` is
  candidate-list pruned on coordinate metrics; the full-scan `or_opt` is the control that
  tells you whether a marginal win is a new move or just a wider scan.
- **A continuous physical metaphor needs a discrete move operator.** Without one, the
  algorithm is a visualization, and the visualization belongs in an explainer for an
  existing solver.
- **A stalled deterministic LNS arm is a property of the selection rule.** Re-picking the
  same cities after a failed iteration is a loop that stops, not a test of the force signal.

The cross-algorithm version of the first two findings is lesson 25 in [lessons.md](lessons.md).

## Review trail

- **Scout (Gemini 4 Hydrogen).** Separated the four metaphors, wrote the bar, pruned B1, B3,
  and B4 analytically, and recommended declining with a measured B2 falsifier. Cited lessons
  1, 12, 14, 15, 16, 18, 21, and 24.
- **Prototyper (DeepSeek V4 Pro).** Built and ran the B2a/B2b/null probe, reproduced the
  binary costs, added the full-scan controls, checked degenerates and determinism, and
  recommended `declined`. Evidence at
  `/tmp/opencode/research/space-time-elastic-band/`.
- **Reviewer (Opus 5.5).** `decline`, with three wording corrections that are folded into
  this note: the B2b result tests deterministic top-k selection, not a force-weighted
  sampling bias; B2b used the normalized force only; and the Or-1-only control compares
  costs on three instances, not tours on four. The reviewer also found a mislabeled
  `from 2opt` probe row and a missing raw log, both fixed in the evidence bundle. Core code
  checks (move delta, relocation index, distance semantics, cost reproduction) passed.
- **Consensus.** 3/3 decline. No adjudicator.
- **Issue.** Closed as declined with the evidence comment.
- **Record PR.** [#891](https://github.com/timgluz/teeline/pull/891).

## References

- Durbin, R. and Willshaw, D. *An analogue approach to the travelling salesman problem using
  an elastic net method.* Nature 326, 689-691, 1987.
  [DOI](https://doi.org/10.1038/326689a0)
- Li, F. and Klette, R. *Rubberband algorithms for solving various 2D or 3D shortest path
  problems.* Proceedings of ICCTA 2007, 9-18.
  [DOI](https://doi.org/10.1109/ICCTA.2007.113)
- Pan, X., Li, F. and Klette, R. *Approximate shortest path algorithms for sequences of
  pairwise disjoint simple polygons.* CCCG 2010.
  [PDF](http://www.cccg.ca/proceedings/2010/paper47.pdf)
- Chalkis, A., Emiris, I. Z. and Fisikopoulos, V. *A practical algorithm for volume
  estimation based on billiard trajectories and simulated annealing.* ACM Journal of
  Experimental Algorithmics 28, 1.3, 2023.
  [DOI](https://doi.org/10.1145/3584182)
