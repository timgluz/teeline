# Discrete Morse theory / saddle-point climbing

Issue: [#872](https://github.com/timgluz/teeline/issues/872). Status: declined.

## What was proposed

Issue #872 proposes a landscape-aware local search for the TSP. It treats a tour as a point in
a topological energy landscape and replaces random kicks with a deterministic ascent to the
lowest saddle point between two basins, followed by a descent into the adjacent valley. The
issue frames this as Discrete Morse Theory: map the valleys and passes, then cross the lowest
pass.

The issue does not define a discrete Morse function, a cell complex, a gradient vector field,
a pairing of critical cells, or a test that the ascent point separates two basins. The only
implementable operator in the text is a deterministic sequence of minimal-cost uphill 2-opt
moves followed by a 2-opt descent. The literal topological formulations are analysis tools
for small state spaces, not published TSP solvers.

## Acceptance bar

Written before the prototype and calibrated to the `meta`/`local` category (lessons 8, 14,
21, 23, 24, 25).

- **Category and seed:** `meta` trajectory escape over 2-opt, auto-seeded from `nn`, 300 s
  published Tier A timeout.
- **Instances:** `berlin52`, `kroA100`, `a280`, `dsj1000`. The first three are committed
  fixtures; `dsj1000` is in git-ignored `data/tsplib/`. One EXPLICIT instance (`gr17`) and the
  degenerate cases (`n = 2..4`, duplicate points, collinear points, all-zero EXPLICIT matrix)
  are validity checks, not benchmark rows.
- **Published baselines:** `nn` 8,980 / 27,807 / 3,157 / 24,631,478; `2opt` post-#852
  7,842 / 21,946 / 2,756 / 20,529,572; `or_opt` 8,098 / 23,131 / 2,821 / 20,754,002;
  `3opt` 7,741 / 21,769 / 2,695 / timeout; `gls` 7,542 / 21,320 / 2,627 / 19,582,412;
  `tabu` 7,542 / 21,296 / 2,613 / 19,536,356; `lk` default 7,542 / 21,470 / 2,685 /
  20,248,520; `vns` 7,542 / 21,282 / 2,579 / 18,792,288 (ceiling reading only, lesson 24).
  Optima: 7,542 / 21,282 / 2,579 / 18,660,188 (the repo value; see the data note below).
- **Quality:** beat `nn` on 4 of 4; strictly beat `2opt` on at least 3 of 4; improve an
  unsaturated `2opt` tour by more than 1.0% on at least 2 of 4; match or beat `gls` on at
  least 2 of 4, or beat `lk` default on at least 2 of 4; never return a tour worse than the
  supplied `init_tour`.
- **Null controls:** (1) the same `2opt` descent wrapped in the repo's double-bridge kick,
  fixed parameters, equal kick count and equal wall clock per seed, median of 5 deterministic
  seeds. A candidate that only clears the bar with this descent appended is a perturbation
  kick (lessons 16, 23). (2) The same uphill moves with uniform random selection instead of
  the minimal-uphill rule, as the lesson-25 control.
- **Runtime and determinism:** at most 5 s on `berlin52`, `kroA100`, and `a280`; at most
  60 s on `dsj1000`; zero RNG in the candidate; at least 3 bit-identical runs; valid
  Hamiltonian tours and finite costs.
- **Falsifiers:** the candidate loses to the double-bridge null kick on at least 2 of 4; or
  adds less than 0.5% over `2opt` on at least 3 of 4; or loses to both `gls` and `tabu` on at
  least 3 of 4 while being slower; or exceeds 60 s on `dsj1000` at comparable quality.

## Research tree

Root `R0`: does any implementable deterministic uphill saddle-climbing local search from #872
clear the `meta`/`local` bar and beat the double-bridge null kick without duplicating `gls`,
`tabu`, `lk`, or `vns`?

| id | parent | hypothesis | cheapest falsifier | status | evidence |
| --- | --- | --- | --- | --- | --- |
| B1 | R0 | A discrete Morse gradient field or an exact barrier tree over the 2-opt tour graph finds the lowest pass between basins. | Complexity check: optimal Morse matching is NP-hard and the state space is `(n-1)!/2`. | `analytical-prune` | No published TSP solver instantiates Forman's theory or exact flooding. Barrier trees and local optima networks enumerate or sample an exponential landscape; they are analysis tools, not online solvers. |
| B2 | R0 | A deterministic minimal-uphill 2-opt ascent (`L = 4`) then 2-opt descent escapes the current basin better than a double-bridge kick. | Run B2 with fixed parameters on the four core instances against the null kick at equal kick count and equal wall clock. | `prototype-prune` | The walk always takes four moves. On `berlin52` and `kroA100` it climbs +26 and +49, then the unconstrained 2-opt descent returns to the identical route. On `a280` it climbs +1 and the descent lands one valley over; on `dsj1000` it climbs +380 and the descent lands one valley over. It loses the double-bridge null kick on 4 of 4 and adds under 0.5% over `2opt`. |
| B2c | B2 | Continuing the walk from the new valley, instead of restarting from the best tour, crosses more saddles. | Same run, memoryless trajectory, `E = 100`. | `prototype-prune` | Identical to B2 on 4 of 4 (0/0/1/1 improvements; 1/1/3/2 distinct valleys). The descent returns to the same valley, so the continue-vs-restart choice is empty. |
| B2r | B2 | The minimal-uphill selection rule is the part that matters. | Replace the rule with uniform random choice among the same admissible uphill moves. | `prototype-prune` | The random control beats the minimal-uphill rule on 4 of 4 (7,715 / 21,779 / 2,743 / 20,392,108) but still loses the double-bridge null kick on 3 of 4 and `gls`/`lk` on 4 of 4. The distinctive rule is worse than random selection of the same moves. |
| B3 | B2 | Second-order 2-opt Extended Reach pairs an uphill move with an improving second move (Torralbo et al. 2023). | Compare against its dominant sibling, `lk` at default depth. | `analytical-prune` | For two disjoint 2-opt moves at a 2-opt local optimum the deltas are additive and non-negative, so an improving second-order pair must share an edge. It is a sequential 3- or 4-exchange with reversal distance at most 2, inside `lk` at default `max_depth = 5` modulo candidate-list coverage. Double-bridge needs three reversals, so B3 adds no move class that `lk` plus the shipped kick lacks. |
| B4 | R0 | Deterministic threshold accepting, record-to-record travel, or homotopic smoothing fills the landscape-aware slot. | Existing-solver check against `sa`, `gls`, and `tabu`. | `analytical-prune` | `sa`, `gls`, and `tabu` already own annealing, threshold uphill acceptance, and edge-weight landscape shaping (lesson 16). |

## Evidence

### Method

- Throwaway Rust scratch crate at `/tmp/opencode/research/discrete-morse-saddle/`
  (`Cargo.toml`, `src/main.rs`, `RESULTS.md`, `run.log`), depending on the repo `teeline`
  crate by path. Evidence bundle:
  <https://static.tspsolver.com/evidences/discrete-morse-saddle/INDEX.md>.
- The `nn` seed and the candidate-list `2opt` descent come from the repo crate. The
  prototype's `nn + 2opt` reproduces the published post-#852 `2opt` row exactly on 4 of 4
  (7,842 / 21,946 / 2,756 / 20,529,572), which validates the distance and move semantics.
- The B2 ascent reimplements the exact `two_opt_move` delta formula, segment reversal, and
  closing-edge move. Edge state is keyed by city pair, not by array position (lesson 13).
- B2 restarts every epoch from the best tour. Because B2 has no RNG, an epoch that does not
  improve is followed by an identical epoch. The nominal `E = 100` produced one to three
  distinct valleys across the core set, so the note reports the distinct-valley counts rather
  than treating the loop counter as 100 independent trials. B2c is the memoryless
  continue-from-current trajectory the scout asked for. B2r is the lesson-25 control.
- The null kick applies the repo-style non-sequential double bridge (segments A D C B) with
  splitmix64 seeds 1..5 to the best tour, then the same `2opt` descent. The equal-wall arm
  gives every seed approximately the candidate's wall time, not one fifth of it.
- B2r is a five-seed median control. It is stochastic by design and is not a candidate for
  the zero-RNG contract.

### Baselines

| solver | berlin52 | kroA100 | a280 | dsj1000 |
| --- | ---: | ---: | ---: | ---: |
| optimum (repo) | 7,542 | 21,282 | 2,579 | 18,660,188 |
| `nn` | 8,980 | 27,807 | 3,157 | 24,631,478 |
| `2opt` | 7,842 | 21,946 | 2,756 | 20,529,572 |
| `or_opt` | 8,098 | 23,131 | 2,821 | 20,754,002 |
| `3opt` | 7,741 | 21,769 | 2,695 | timeout |
| `gls` | 7,542 | 21,320 | 2,627 | 19,582,412 |
| `tabu` | 7,542 | 21,296 | 2,613 | 19,536,356 |
| `lk` default | 7,542 | 21,470 | 2,685 | 20,248,520 |
| `vns` (ceiling) | 7,542 | 21,282 | 2,579 | 18,792,288 |

The published rows were measured at different commits. The `nn` row for `dsj1000` differs
from the current prototype by 10 units (24,631,478 against 24,631,468), a 0.00004% drift that
does not affect any conclusion. The `gls`, `tabu`, `lk`, and `nn` rows are from git
`fe89b6a9` (v1.0.12); the post-#852 `2opt` row is from git `75685494`. A newer `lk seeded`
row puts `a280` at 2,727 and `dsj1000` at 20,085,164; B2 loses to both the old and the new
`lk` rows.

The repo's `bench/optima.json` stores 18,660,188 for `dsj1000`; the standard TSPLIB optimum is
18,659,688. The note uses the repo value. The 0.003% difference changes no bar arm and
belongs in a separate data-provenance issue.

### Results

| arm | berlin52 | kroA100 | a280 | dsj1000 | wall (s) |
| --- | ---: | ---: | ---: | ---: | ---: |
| `nn` | 8,980 | 27,807 | 3,157 | 24,631,468 | not published |
| `2opt` | 7,842 | 21,946 | 2,756 | 20,529,572 | 0.017 / 0.020 / 0.024 / 0.211 |
| B2 (restart from best) | 7,842 | 21,946 | 2,746 | 20,525,976 | 0.07 / 0.22 / 1.46 / 20.0 |
| B2c (continue from current) | 7,842 | 21,946 | 2,746 | 20,525,976 | 0.07 / 0.22 / 1.50 / 20.7 |
| B2r (random selection, median of 5) | 7,715 | 21,779 | 2,743 | 20,392,108 | 0.36 / 1.13 / 7.94 / 96.2 |
| null kick, `E = 100` | 7,542 | 21,932 | 2,739 | 20,294,320 | 0.11 / 0.25 / 0.83 / 4.31 |
| null kick, true equal wall per seed | 7,542 | 21,932 | 2,709 | 19,399,758 | 0.34 / 1.06 / 7.42 / 84.7 |
| edge-tabu (descent only) | 7,842 | 21,946 | 2,756 | 20,529,572 | 0.003 / 0.013 / 0.10 / 1.52 |
| `gls` | 7,542 | 21,320 | 2,627 | 19,582,412 | 0.03 / 0.13 / 1.11 / 31.44 |
| `lk` default | 7,542 | 21,470 | 2,685 | 20,248,520 | 0.11 / 0.25 / 0.82 / 81.46 |

Gaps over the repo optimum: B2 and B2c add +3.98% / +3.12% / +6.48% / +10.00%. The
improvement over `2opt` is +0.00% / +0.00% / +0.36% / +0.018%. B2r adds +2.29% / +2.34% /
+6.36% / +9.28% over the optimum and beats `2opt` on 4 of 4, but misses the 1.0% polish
threshold on 3 of 4.

Distinct valleys and improvements for the deterministic walk:

| instance | B2 distinct valleys | B2c distinct valleys | B2c improvements |
| --- | ---: | ---: | ---: |
| berlin52 | 1 | 1 | 0 |
| kroA100 | 1 | 1 | 0 |
| a280 | 3 | 3 | 1 |
| dsj1000 | 2 | 2 | 1 |

The walk makes at most one improvement and then cycles. The continue-from-current arm does
not change the outcome.

A diagnostic trace of the first B2 epoch records what the walk actually does:

| instance | admissible moves at start | chosen deltas (`L = 4`) | ascent cost (start) | descent cost | descent route == start |
| --- | ---: | --- | ---: | ---: | --- |
| berlin52 | 1,274 | +1, +5, +8, +12 | 7,868 (7,842) | 7,842 | yes |
| kroA100 | 4,850 | +2, +12, +14, +21 | 21,995 (21,946) | 21,946 | yes |
| a280 | 38,780 | 0, 0, 0, +1 | 2,757 (2,756) | 2,746 | no |
| dsj1000 | 498,500 | +79, +85, +96, +119 | 20,529,952 (20,529,572) | 20,525,976 | no |

The admissible list is never empty. On `berlin52` and `kroA100` the four-step ascent climbs
and the unconstrained 2-opt descent undoes the ascent back to the exact same valley. On
`a280` and `dsj1000` the descent lands one valley over, then the same trajectory repeats.
That is same-basin cycling, not an empty neighborhood.

B2r is a control arm, not the candidate. Its `dsj1000` wall of 96.2 s exceeds the 60 s
ceiling because the full-scan ascent is slow; the candidate B2 and B2c are under the
ceiling at 20.0 s and 20.7 s.

### Null controls

- **Double-bridge null kick, `E = 100`:** 7,542 / 21,932 / 2,739 / 20,294,320. B2 and B2c
  lose on 4 of 4. B2r wins only `kroA100` (21,779 against 21,932) and loses the other three.
- **Double-bridge null kick, true equal wall per seed:** 7,542 / 21,932 / 2,709 / 19,399,758.
  B2 and B2c lose on 4 of 4; B2r loses on 4 of 4.
- **Lesson-25 control:** B2r keeps the same `L = 4` ascent and edge exclusion but chooses
  uniformly at random among admissible uphill moves. It beats the minimal-uphill rule on 4 of
  4. The minimal-uphill rule is worse than random selection of the same moves.
- **Edge-tabu control:** the descent-only tabu arm equals `2opt` on 4 of 4. It starts at a
  2-opt local optimum and accepts only strictly improving moves, so it never makes a move and
  its tabu list is never consulted. It is a vacuous control, not evidence against B2.

### Degenerate cases and determinism

- `n = 2`, `n = 3`, and `n = 4` return valid permutations.
- Duplicate points, collinear points, and an all-zero EXPLICIT matrix return valid tours with
  finite costs.
- `gr17` (EXPLICIT) goes from `nn` 2,187 to `2opt` 2,085 to B2 2,085, the optimum.
- Three repeated B2 and B2c runs on each core instance are bit-identical. B2 and B2c have zero
  RNG; the null-kick seeds are deterministic. B2r is a seeded control.

### What the evidence does not show

- The issue never defines a saddle-detection test, so the prototype cannot verify that an
  ascent crosses a true saddle between two distinct descent basins. It measures a
  minimal-uphill walk, which is the only operator the issue specifies.
- A production candidate-list ascent would reduce runtime. It cannot recover a loss at equal
  kick count, and the equal-wall arm already gives the null kick more work.
- A descent that forbids re-adding the ascent edges would need persistent cross-epoch edge
  memory. That is `tabu`'s mechanism, not a new move class (lesson 16).
- A true equal-budget comparison against a deterministic `lk` arm was not run. `lk` and
  `vns` are seeded and reproducible, which meets the repo's determinism contract; the null
  kick is the stricter control.

## Decision and reasons

**Declined. The scout, prototyper, and reviewer agree (3/3).**

- **B1 is not a solver.** Discrete Morse theory is an algebraic-topology framework. Optimal
  Morse matchings are NP-hard, and exact barrier trees or local optima networks enumerate or
  sample an exponential tour landscape. There is no published TSP solver to compare against,
  and lesson 1 says not to build that machinery before a payoff is shown.
- **B2 and B2c fail the null kick.** The deterministic minimal-uphill 2-opt walk adds under
  0.5% over `2opt` and loses the double-bridge null kick on 4 of 4, at equal kick count and
  at true equal wall per seed. The continue-from-current arm is identical on 4 of 4.
- **The defining rule is worse than random.** B2r keeps the same moves and replaces the
  minimal-uphill choice with uniform random selection. It beats B2 on 4 of 4. The part of the
  candidate that is not already a generic uphill kick does not do useful work.
- **Duplication decides the rest.** `lk --max-depth=1` already ships 2-opt plus double-bridge
  ILS, `lk` default depth 5 covers the sequential 3-/4-exchange escapes, and `vns` owns
  multi-neighborhood descent with escalating shakes. A rescue that needs persistent edge
  memory or random diversification is a `tabu` or `vns` improvement, not a new `Solvers`
  variant (lessons 15, 16, 23, 25).
- **The decline does not rest on the teaching-floor arm.** `sa` and `stochastic_hill` ship
  below B2's quality band, so the `gls`/`lk` gate is a competitive gate, not the category
  floor (lesson 21). The null-kick and duplication findings decide the candidate.
- **No teaching niche.** The explainer catalogue already covers `2opt`, `or_opt`, `tabu`,
  `vns`, and `lk`. A saddle-walk explainer would animate an escape mechanism that loses to
  the shipped kick.

**Revisit condition:** a specified deterministic saddle-detection or escape rule whose move
set goes beyond sequential 2-opt/3-opt/4-opt reversals, which beats both the double-bridge
plus same-descent null kick at true equal wall per seed and the uniform-random admissible
ascent control on at least 3 of 4 core instances, and which works across coordinate and
EXPLICIT distance sources. Even then, if the mechanism acts only as a perturbation kick
inside an existing descent, route it to `lk`, `vns`, or `tabu` rather than a new `Solvers`
variant.

## Reusable findings

- **A deterministic uphill walk that the descent can undo is not an escape.** The 2-opt
  descent returns to the starting valley on the two smaller instances and makes at most one
  improvement on the two larger ones. A non-sequential kick such as double-bridge is outside
  the descent's move set, which is why it works.
- **An epoch count is nominal when the arm restarts from the same best and has no RNG.** B2's
  `E = 100` produced one to three distinct valleys. Report distinct states or improvements,
  not the loop counter.
- **An equal-wall control must divide the budget per seed, not across all seeds.** The first
  equal-wall arm gave each null-kick seed one fifth of the candidate's wall time and still
  won.
- **A minimal-uphill selection rule can be worse than random selection of the same moves.**
  B2r beat B2 on 4 of 4. Test the same moves without the rule before crediting the rule.
- **A topological framework name needs a discrete operator.** Discrete Morse theory, barrier
  trees, and local optima networks describe a landscape; they do not supply a TSP move. Map
  the framework to a move before writing a bar.
- **A pure descent with a tabu list is not a tabu-search control.** It never accepts a
  non-improving move, so the tabu list is never consulted. The lesson-25 control is the same
  moves without the selection rule.

The second and third findings are the cross-algorithm lesson 26 in [lessons.md](lessons.md).
The first and fourth findings are specific to kick and selection-rule design; the
minimal-uphill result is a second instance of lesson 25.

## Review trail

- **Scout (Gemini 4 Hydrogen).** Framed the question, wrote the bar, pruned B1 and B4
  analytically, and recommended prototyping B2 with B3 as a bounded backup. After the
  evidence it returned `decline`. Cited lessons 1, 5, 8, 11, 12, 13, 14, 15, 16, 21, 23, 24,
  and 25.
- **Prototyper (DeepSeek V4 Pro).** Built the scratch crate, reproduced the `2opt` baseline
  exactly, ran B2, B2c, B2r, the null kicks, the edge-tabu control, the degenerate cases, and
  the determinism checks. Returned `prototype-fails` and `declined`. Evidence at
  `/tmp/opencode/research/discrete-morse-saddle/`.
- **Reviewer (Opus 5.5).** `decline`. Ranked findings folded into this note: the nominal
  `E = 100` arm, the vacuous edge-tabu control, the one-fifth equal-wall label, the B3
  wording, the teaching-floor calibration, the `dsj1000` optimum discrepancy, and the
  misleading Discrete Morse name. The reviewer confirmed the corrected equal-wall formula and
  the v2 evidence.
- **Consensus.** 3/3 decline. No adjudicator.
- **Issue.** Closed as declined with the evidence comment.
- **Record PR.** [#892](https://github.com/timgluz/teeline/pull/892)

## References

- Forman, R. *Morse theory for cell complexes.* Advances in Mathematics 134(1), 90-145,
  1998. [DOI](https://doi.org/10.1006/aima.1997.1650)
- Forman, R. *A user's guide to discrete Morse theory.* Séminaire Lotharingien de
  Combinatoire 48, B48c, 2002. [EuDML](http://eudml.org/doc/123837)
- Bauer, U. and Rathod, A. *Parameterized inapproximability of Morse matching.*
  Computational Geometry 126, 102148, 2025.
  [DOI](https://doi.org/10.1016/j.comgeo.2024.102148)
- Flamm, C., Hofacker, I. L., Stadler, P. F., and Wolfinger, M. T. *Barrier trees of
  degenerate landscapes.* Zeitschrift für Physikalische Chemie 216(2), 155-173, 2002.
  [DOI](https://doi.org/10.1524/zpch.2002.216.2.155)
- Stadler, P. F. and Schnabl, W. *The landscape of the traveling salesman problem.*
  Physics Letters A 161(4), 337-344, 1992.
  [DOI](https://doi.org/10.1016/0375-9601(92)90557-3)
- Ochoa, G. and Veerapen, N. *Mapping the global structure of TSP fitness landscapes.*
  Journal of Heuristics 24(3), 265-294, 2018.
  [DOI](https://doi.org/10.1007/s10732-017-9334-0)
- Wales, D. J. and Doye, J. P. K. *Global optimization by basin-hopping and the lowest
  energy structures of Lennard-Jones clusters containing up to 110 atoms.* Journal of
  Physical Chemistry A 101(28), 5111-5116, 1997.
  [DOI](https://doi.org/10.1021/jp970984n)
- Lourenço, H. R., Martin, O. C., and Stützle, T. *Iterated local search.* In Handbook of
  Metaheuristics, 321-353, 2003.
  [DOI](https://doi.org/10.1007/0-306-48056-5_11)
- Torralbo, M., Hernando, L., Contreras-Torres, E., and Lozano, J. A. *On the use of second
  order neighbors to escape from local optima.* GECCO '23, 2023.
  [DOI](https://doi.org/10.1145/3583131.3590473)
- Dueck, G. and Scheuer, T. *Threshold accepting: a general purpose optimization algorithm
  appearing superior to simulated annealing.* Journal of Computational Physics 90(1),
  161-175, 1990. [DOI](https://doi.org/10.1016/0021-9991(90)90201-B)
- Dueck, G. *New optimization heuristics: the great deluge algorithm and the
  record-to-record travel.* Journal of Computational Physics 104(1), 86-92, 1993.
  [DOI](https://doi.org/10.1006/jcph.1993.1010)
