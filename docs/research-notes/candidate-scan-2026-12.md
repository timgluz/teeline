# Candidate scan, 2026-12: non-learned TSP algorithms

Status: screening note. No Teeline prototype was run for this scan, so the numbers below
come from the papers, not from our benchmark set. The candidate rows in
[`algorithm-candidates.md`](../algorithm-candidates.md) are research hypotheses until a
prototype clears its gate.

## What was asked

Find more TSP algorithm candidates that:

- do not need expensive deep-learning training;
- have a published paper behind them;
- beat the greedy baseline;
- have polynomial-time moves, not exponential exact search;
- add a mechanism beyond reordering the shipped 2-opt moves.

The scan started from the current catalogue and ignored the learned-family rows already in
the backlog. It looked at classical local search, ruin-and-recreate, extremal optimization,
late acceptance, and geometric construction.

## Screening criteria

A candidate was shortlisted only when all of these held:

1. A paper or technical report describes the algorithm and reports TSP results.
2. The published results are better than nearest neighbour, or the paper reports a clear win
   over a shipped baseline such as SA.
3. The per-move or per-iteration work is polynomial. Local search can still take many
   iterations, but it is not an exponential exact method.
4. The distinctive part is a new move, a new neighborhood, or a new acceptance or selection
   rule. A different order of the same 2-opt moves is not enough.

Two candidates were kept with an explicit null-control condition because their move set is
a 2-change: `extremal-optimization` and `late-acceptance-hc`. For both, the proposed test
includes a control that removes the distinctive selection or acceptance rule.

## Shortlist

| algorithm_id | family | state | published evidence | first gate |
| --- | --- | --- | --- | --- |
| `stem-and-cycle` | local | proposed | Full SEC found optimal or near-optimal tours on 67 TSPLIB instances and generally beat the best alternatives; S&C beat every tested LK implementation on about 70% of 1k to 1M city instances. | Improve `lk` on 3/4 core instances at equal wall without a dsj1000 timeout. |
| `sisr-tsp` | meta | proposed | SISR is state of the art on several VRP variants; a 2024 TSP hybrid study reports best runs around 1.4% to 3.3% error on 50 to 280 cities after uncrossing. | Beat `vns` or `popmusic` on 3/4 at equal budget. |
| `extremal-optimization` | meta | proposed | Tau-EO is within a few percent of optimal for random Euclidean N up to 256 and about 1% behind SA at N=256; it is stronger on random-distance instances. | Beat `sa` or `nn` on 3/4, with a uniform-random-city null control. |
| `late-acceptance-hc` | meta/local | proposed | LAHC beat SA, threshold accepting, and great deluge on most 783 to 3795 city TSPLIB instances, especially the large ones. | Beat `sa` on 3/4, with a no-history control. |
| `delaunay-tour` | constructive | proposed | The O(n log n) Delaunay constructor is 5.8% to 6.7% above the lower bound on 10k to 71k cities, against 9.3% to 12.5% for 2-opt and 5.9% to 8.9% for 3-opt. | Beat `insertion` and `pipeline(nn,2opt)` on large instances. |
| `filter-and-fan` | meta/local | hold | Strong general compound-neighborhood method, but the scan found no direct TSPLIB table against a current solver. | A TSP-specific result or a prototype that beats `vns`. |
| `grasp-path-relinking` | meta | hold | Good TSP results when hybridized with LK; pure GRASP trails the specialized local search and path relinking overlaps `eax`. | A cheap GRASP layer on `lk` that beats `vns` or `memetic_eax`. |
| `parallel-tempering` | meta | hold | More consistent than SA on a 200-node instance, but no large TSPLIB evidence. | A sequential version that beats `sa` at equal total budget. |
| `breakout-local-search` | meta/local | hold | Competitive 2018 TSP results, but the adaptive perturbation overlaps `vns` and `lk`. | A head-to-head win over `vns` at equal budget. |
| `convex-hull-insertion` | constructive | hold | Adapted CHCI beats `nn` in 88% and nearest insertion in 99% of the reported non-Euclidean cases. | Beat the farthest-insertion default on 3/4 as an `insertion` option. |

## Proposed candidates

### `stem-and-cycle`

The stem-and-cycle reference structure is a spanning subgraph with a path (the stem)
attached to a cycle at a root. Ejection moves transform one S&C into another, and trial
moves turn each structure into a feasible tour. The S&C neighborhood strictly contains the
Lin-Kernighan moves, so this is a genuine new local search, not a 2-opt variant.

Rego's Full Subpath Ejection Chain found optimal or near-optimal tours on 67 TSPLIB
instances and generally beat the best alternative heuristics. Gamboa, Rego and Glover later
reported S&C beating every tested LK implementation on about 70% of instances from 1k to
1M cities. The published implementation uses candidate lists and a simple tabu guidance
component, which maps well onto `CandidateList` and the `lk` loop.

Start with the preliminary SEC variant (P-SEC) rather than the full one. P-SEC is the
simpler move set and still shares the S&C reference structure. The gate is a win over `lk`
on 3/4 core instances at equal wall without a dsj1000 timeout. This is the highest-cost
candidate in the scan, so it needs a spike before an OpenSpec change.

### `sisr-tsp`

SISR removes adjacent strings from a set of routes, then reinserts the removed cities with
greedy insertion and a 1% blink rate. Simulated annealing decides whether to keep the
result. For TSP there is one route and no fleet, so the algorithm reduces to string removal,
greedy reinsertion, and SA acceptance. That is a ruin-and-recreate family member, not a
2-opt wrapper.

The VRP evidence is strong. The TSP evidence is thinner: a 2024 comparative study uses
SISR as a correction heuristic inside eight metaheuristics on 50 to 280 city instances. The
best hybrid runs land around 1.4% to 3.3% error after a final uncrossing pass, and SISR
corrections cut the metaheuristic errors by about 34%. That is enough to justify a
standalone prototype, not enough to accept the algorithm.

Keep the first version small: one string per iteration, no adaptive operator weights, no
fleet minimization. `iterated-greedy` and `alns` are the same family, so a SISR result also
tells us whether the family is worth more variants.

### `extremal-optimization`

Tau-EO gives each city a fitness based on the ranks of its two incident tour edges. It then
picks a city with a power-law distribution over the fitness ranks, removes the longer
incident edge, reconnects the city to a neighbour chosen from a second power-law
distribution, and closes the tour. The move is a 2-change. The distinctive part is the
component-fitness selection and the rank distribution.

The original paper reports near-optimal Euclidean tours for N up to 256, about 1% behind SA
at N=256, and a clear advantage over SA on random-distance instances. The implementation is
small: a fitness array, a heap or sorted ranks, and a neighbour rank list.

Because the move is a 2-change, a uniform-random-city control is mandatory. If the
power-law rank rule does not beat uniform selection at equal budget, the candidate is not
doing anything new. The same applies to the acceptance side of `late-acceptance-hc`.

### `late-acceptance-hc`

LAHC accepts a candidate if its cost is no worse than the cost of the current solution L
iterations ago. The history length L is the only parameter, and the rule does not depend on
the scale of the cost function. The 2017 paper tests 783 to 3795 city TSPLIB instances and
reports better average results than SA, threshold accepting, and great deluge on most
instances, especially the large ones.

The move set in that paper is 2-opt. The new part is the acceptance rule, so the prototype
must compare against `sa` at equal budget and against a no-history control. A win on 3/4
would make it a cheap, useful teaching solver. A tie would make it a variant of `sa`.

### `delaunay-tour`

The constructor starts from the convex hull, then inserts unvisited cities by replacing a
tour edge with the two edges of the Delaunay triangle that contains the new city. Edge
quality decides which edge to replace, and a final cheapest-insertion pass places the
remaining cities. The Delaunay triangulation bounds the construction at O(n log n).

On 10k to 71k city instances the report is 5.8% to 6.7% above the lower bound. Plain 2-opt
is 9.3% to 12.5% above, and 3-opt is 5.9% to 8.9% above. The optimized LK baseline is
0.2% to 0.3% above, at roughly 80x to 95x the runtime. A 2024 SPIE paper also reports
fast, competitive Delaunay initialization, with a 2.66% gap on the Dots data and 15.04% on
selected TSPLIB sets.

This is a Euclidean constructor, so it applies to EUC_2D and CEIL_2D only. It needs a
Delaunay crate and deterministic tie-breaks. The 52 to 1000 city core set may not show the
advantage, because `insertion` and `pipeline(nn,2opt)` are already strong there. The
interesting range is large n, where the O(n log n) construction matters.

## Holds

### `filter-and-fan`

Filter-and-fan explores a tree of compound moves level by level. A fan generates candidate
moves, a filter keeps the best ones, and the search alternates with a local search. The
method is strong on facility location and VRP. The scan found no direct TSPLIB table against
a current solver, and the move set overlaps `vns` and `lk`. Hold until a TSP-specific result
or a cheap prototype gives a reason to build it.

### `grasp-path-relinking`

GRASP builds a randomized greedy solution, improves it with local search, and keeps an
elite set. Path relinking explores tours between elite solutions. The TSP papers use LK as
the local search, so most of the measured quality is LK. Path relinking also overlaps
`eax` and `gpx-lk`. Hold until a cheap GRASP layer on the shipped `lk` beats `vns` or
`memetic_eax`.

### `parallel-tempering`

Parallel tempering runs several SA chains at different temperatures and swaps adjacent
chains. The 2009 study reports more consistent results than SA on a 200-node instance, but
there is no large TSPLIB evidence. It is a distinct MCMC method and it overlaps `sa` in its
temperature move. Hold until a sequential implementation beats `sa` at equal total budget.

### `breakout-local-search`

Breakout local search is an ILS variant. It uses a 2-opt descent and a mixture of informed
and random 2-opt, insert, and swap perturbations. The perturbation type and strength come
from search history. The 2018 TSP paper is competitive, but the mechanism overlaps `vns`
(escalating shakes) and `lk` (double-bridge ILS). Hold until it beats `vns` at equal budget.

### `convex-hull-insertion`

Convex hull cheapest insertion starts the subtour from the convex hull and inserts interior
cities by cheapest insertion. The 2017 location-based-services study and a 2026
non-Euclidean paper report clear wins over `nn` and nearest insertion. It is an
initialization variant of `insertion`, not a new move set. Hold as an `insertion --init
convex-hull` option until it beats the current farthest default.

## Screened out

- **KKO `3/2 - epsilon` approximation.** Polynomial and a major theoretical result, but the
  improvement is `epsilon > 1e-36` and no practical implementation is available. It is a
  theoretical result, not a benchmarkable solver.
  <https://arxiv.org/abs/2007.01409>
- **Hybrid genetic search (HGS).** State of the art on CVRP. TSP is the one-route special
  case, and the result would duplicate `ga` and `memetic_eax`.
- **Tour merging.** A recombination method, so it overlaps `eax` and the `gpx-lk` hold.
- **Neural gas.** A self-organizing neural constructor, so it overlaps `som`.
- **Record-to-record, great deluge, threshold accepting.** The LAHC paper compares all
  three and finds LAHC better on most instances. Do not add them separately.
- **Iterated greedy and ALNS.** The same ruin-and-recreate family as SISR. Keep one family
  representative until a prototype shows the family is worth more variants.

## Decision and next steps

Add the five proposed rows and the five hold rows to
[`algorithm-candidates.md`](../algorithm-candidates.md). No candidate is accepted yet. The
next step for each proposed row is a cheap end-to-end prototype against the gate in its
comment, following the research lessons:

- measure on the four core instances at equal wall;
- report medians over independent seeds;
- run the null control before accepting the distinctive rule;
- write the per-algorithm note before drafting an issue.

The first candidate to try is `stem-and-cycle`, because it has the strongest evidence and
the clearest new mechanism. `sisr-tsp` is second. `delaunay-tour` is the cheapest to test
and the most independent of the existing local-search work.

## References

- Glover, F. (1996). Ejection chains, reference structures and alternating path methods for
  traveling salesman problems. *Discrete Applied Mathematics* 65, 223-253.
  <https://doi.org/10.1016/0166-218X(94)00037-E>
- Rego, C. (1998). Relaxed tours and path ejections for the traveling salesman problem.
  *European Journal of Operational Research* 106, 522-538.
  <https://doi.org/10.1016/S0377-2217(97)00288-9>
- Gamboa, D., Rego, C., & Glover, F. (2006). Implementation analysis of efficient heuristic
  algorithms for the traveling salesman problem. *Computers & Operations Research* 33,
  1154-1172. <https://doi.org/10.1016/j.cor.2005.06.014>
- Rego, C., & Glover, F. (2010). Ejection chain and filter-and-fan methods in combinatorial
  optimization. *Annals of Operations Research* 175, 77-105.
  <https://doi.org/10.1007/s10479-009-0656-7>
- Christiaens, J., & Vanden Berghe, G. (2020). Slack induction by string removals for
  vehicle routing problems. *Transportation Science* 54, 417-433.
  <https://doi.org/10.1287/trsc.2019.0914>, open access at
  <https://lirias.kuleuven.be/1988666>
- High-level hybridization of heuristics and metaheuristics to solve symmetric TSP: a
  comparative study (2024). <https://arxiv.org/abs/2410.21274>
- Boettcher, S., & Percus, A. (1999). Extremal optimization: methods derived from
  co-evolution. GECCO 1999. <https://arxiv.org/abs/cond-mat/9901351>
- Burke, E. K., & Bykov, Y. (2017). The late acceptance hill-climbing heuristic. *European
  Journal of Operational Research* 258, 70-78. <https://doi.org/10.1016/j.ejor.2016.07.012>
- Yanenko, E., Schuhmacher, E., Spörlein, U., & Tutschku, K. (2005). An O(n log n) heuristic
  for the Euclidean traveling salesman problem. Report 358, University of Würzburg.
  <https://www.informatik.uni-wuerzburg.de/comnet/publications/reports/>
- Letchford, A. N., & Pearson, N. A. (2008). Good triangulations yield good tours.
  *Computers & Operations Research* 35, 638-647.
  <https://doi.org/10.1016/j.cor.2006.03.025>
- Tuononen, J., & Fränti, P. (2024). Simple and fast TSP initialization by Delaunay graph.
  *SPIE* 13074. <https://doi.org/10.1117/12.3023741>
- Glover, F., & Rego, C. (2006). Ejection chain and filter-and-fan methods in combinatorial
  optimization. *4OR* 4, 263-296. <https://doi.org/10.1007/s10288-006-0029-x>
- Feo, T. A., & Resende, M. G. C. (1995). Greedy randomized adaptive search procedures.
  *Journal of Global Optimization* 6, 109-133. <https://doi.org/10.1007/BF01096763>
- Goldbarg, E. F. G., Goldbarg, M. C., & Farias, J. P. F. (2007). GRASP with path-relinking
  for the TSP. In *Metaheuristics*, 137-152.
  <https://doi.org/10.1007/978-0-387-71921-4_7>
- Wang, C., Hyman, J. D., Percus, A., & Caflisch, R. (2009). Parallel tempering for the
  traveling salesman problem. *International Journal of Modern Physics C* 20, 539-556.
  <https://doi.org/10.1142/S0129183109013893>, record at
  <https://www.osti.gov/biblio/960503>
- El Krari, M., Ahiod, B., & El Benani, B. (2018). Breakout local search for the travelling
  salesman problem. *Computing and Informatics* 37, 656-672.
  <https://doi.org/10.4149/cai_2018_3_656>
- Goutham, M., et al. (2026). A convex hull cheapest insertion heuristic for the
  non-Euclidean TSP. *Robotics and Autonomous Systems*.
  <https://doi.org/10.1016/j.robot.2026.105685>
- Investigating TSP heuristics for location-based services (2017). *Data Science and
  Engineering*. <https://doi.org/10.1007/s41019-016-0030-0>
