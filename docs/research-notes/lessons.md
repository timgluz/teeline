# Research lessons

Cross-algorithm lessons from researching and planning new Teeline solvers. Read this before
drafting a solver issue or an OpenSpec change. Per-algorithm findings live in sibling files.

These are process lessons, not algorithm rules. The point is to avoid repeating mistakes we
already made once.

## 1. Prove the payoff end to end before optimizing the machinery

The spectral-fiedler spike spent three reviews and a detailed spec on eigensolver convergence.
A cheap prototype with dense eigenvectors then showed that the readout produces tours far worse
than `nn` (`berlin52` +68% vs +19%, `a280` +367% vs +22%). The eigensolver was irrelevant
because the tour was never competitive.

**Rule:** before writing the efficient implementation, run the cheapest possible end-to-end
version on the real benchmark set and compare it with existing solvers. A dense eigenvector
prototype is enough to answer "is this worth building?". If the output is not competitive,
stop or change the algorithm before touching performance. A high-complexity solver that loses
to `nn` is a net negative even when the machinery is interesting.

## 2. Write the spectrum down before choosing an iteration

A method named "shift-and-invert" was actually plain shifted power iteration, and the proposed
matrix `N = D^{-1/2} A D^{-1/2}` had an eigenvalue at `-1` on every bipartite component. Power
iteration then chases the checkerboard mode instead of the Fiedler vector.

**Rule:** before coding an eigensolver, list the matrix spectrum, the target eigenvalue, and
the iteration's fixed points. Test on a bipartite graph (even cycle, path) and a graph with a
repeated target eigenvalue.

## 3. Pin the trivial eigenvector and the deflation convention

For the symmetric normalized Laplacian the trivial eigenvector is `D^{1/2}·1`, not the
all-ones vector. A shortcut for isolated vertices (`Q_ii = 2`) created a second eigenvalue at
`2`, degenerate with the trivial one, and the projection could not remove it.

**Rule:** state the trivial eigenvector, the projection, and the isolated-vertex convention
explicitly, then check that no artificial eigenvalue lands on the trivial one.

## 4. Decide the graph before the eigensolver

The kNN symmetrization, self-tuning local scale, zero-distance weights, and connectivity
guarantee change the result more than the eigensolver does. They are where most of the real
decisions live. On clustered instances the bridge weight can underflow, leaving several
components and a near-null space larger than the two eigenvectors we need.

**Rule:** settle graph construction, weights, and degeneracy rules before optimizing the
iteration. Test disconnected, duplicate-point, and outlier cases directly.

## 5. Check the repo's existing pattern before inventing one

An "exact `O(n²)` kNN everywhere" decision conflicted with `docs/patterns.md`, which says use
`KDTree`, and with the `is_coordinate_metric()` branch that `nearest_neighbor`,
`lin_kernighan`, and `memetic_eax` already use.

**Rule:** search for the established pattern first. A spike may take a shortcut, but the plan
must follow the repo's conventions or explain why not.

## 6. Build fixtures that can fail

Trigonometric seeds on a ring-numbered graph start exactly on the target eigenvectors, so the
test proves nothing. Synthetic graphs built through kNN cannot produce a path or a cycle, so
they must be fed as direct adjacency. A two-component fixture cannot expose a near-null space
of dimension three or more.

**Rule:** use deterministic pseudo-random seeds (`splitmix64` of the index), feed exact
structures as direct adjacency, and add a fixture at or above the degeneracy dimension you are
worried about.

## 7. Measure the claim you will publish

"Polar order stabilizes by `1e-3`" could not be checked from residuals alone. Comparing block
sizes by iteration count hid the real cost difference. A summary also dropped the no-NaN and
determinism checks.

**Rule:** define the measurement before the spike: residual, subspace angle to the oracle,
rank agreement, tour-cost delta, matvec count, and wall time. Keep no-NaN and bit-identical
output as hard checks.

## 8. Set the quality bar in the issue, not the plan

The solver issue had no benchmark acceptance target, so planning had to invent one. The
prototype then failed the bar that should have been there from the start.

**Rule:** state in the issue whether the solver must beat `nn`, beat a sibling solver, or only
be valid and deterministic. Benchmark acceptance is part of the design, not an afterthought.

## 9. Separate spike facts from plan decisions

Predictions like "200 iterations will not reach `1e-7` on a280" are plausible but unmeasured.
Encoding them as plan assumptions makes the plan fragile.

**Rule:** the spike measures; the plan encodes measured facts. Treat unmeasured numbers as
open questions with a fallback.

## 10. Keep constructors constructors

Adding `--polish-2opt` to a constructive solver duplicates what `pipeline(solver, 2opt)`
already does, adds option plumbing across CLI, TOML, WASM, and web, and muddies single-solver
benchmarks.

**Rule:** a constructor builds a tour and stops. Composition belongs in the pipeline. Add a
knob only when the benchmark shows the knob is the thing that matters.

## 11. Use independent reviews for different failure classes, but a review is not a prototype

The first review caught the operator and multiplicity error. The second caught the
isolated-vertex convention and a repo-pattern conflict. A third, research-oriented review was
the one that challenged the premise, and only then did a prototype settle it.

**Rule:** ask at least two reviewers with different incentives (correctness, repo fit), and
give a research model the explicit job of finding what the consensus missed. Then run the
cheap experiment. Reviews find reasoning errors; only a prototype finds "the output is bad".

## 12. Keep a research tree and prune early

The scout explored variants but kept no pruned-branch record, so a later session could retry a
readout that had already failed. A research tree with a cheapest falsifier per branch and a
status (`unexplored`, `analytical-prune`, `prototype-prune`, `promising`, `settled`) makes the
pruning explicit and stops the work from circling.

**Rule:** build the tree before the prototype, prune analytically where possible, prototype
the best branch first, and record why each other branch stopped. A pruned branch is not
reopened without new evidence.

## 13. Key penalty features by the semantic object, never the array index

The GLS scout described the penalty array as "keyed by position". The feature is the edge, and
a position key would leave the penalty behind when a 2-opt reversal moves the edge, so the
escape mechanism would stop working. The prototype keyed by city pair, which is correct but
went unnoticed until the reviewer read the code against the tree.

**Rule:** when a metaheuristic attaches state to a feature, key it by the object the feature
is about (the city pair, the edge), not by the index in the current solution. Then check that
a tour move does not silently reassign the state. In Teeline, city IDs and dense positions are
different spaces, so convert through `IdIndex` rather than assuming they are equal.

## 14. Do not set an acceptance bar around an unverified sibling solver

The GLS research note used "quality around tabu" as its bar and cited the old `tabu_search`
numbers. That implementation was a random-swap hill climber, not the 2-opt tabu search the
page described, so the bar was far weaker than the literature baseline. GLS still cleared it
in absolute terms, but the comparison was misleading.

**Rule:** before using a sibling solver as a baseline, read its implementation and verify it
matches its page and the cited algorithm. Measure the sibling on the same instances, or use a
published baseline with a stated budget. A weak sibling makes every new solver look better
than it is.

## 15. Check the implementation, not the catalogue, before accepting a "missing algorithm"

Issue #840 proposed `ils-double-bridge` as a missing canonical solver. `lk` already ran the
double-bridge ILS loop, `lk --max-depth=1` was the 2-opt version, and the `lk` explainer already
animated the four cut edges. The solver list and the issue title both hid that.

**Rule:** when an issue says an algorithm is missing, search the perturbation and acceptance
loops of the sibling solvers before writing a bar. A canonical algorithm can already ship as a
configuration of an existing solver. Read the code, the benchmark configuration names, and the
explainer registry, not only the catalogue. If it does ship, the remaining work is a naming,
documentation, or discoverability fix, not a new `Solvers` variant.

## 16. If the rescue turns the candidate into an existing solver, improve that solver

The cross-entropy prototype's `1/d` prior faded under smoothing, so the sampler had to learn
distances from samples alone and lost to `nn`. Keeping a persistent `(1/d)^beta` in the
sampling rule rescues it, but that is exactly what `aco` already does. A separate solver would
duplicate `aco`'s sampling surface and add `N`, `rho`, `alpha`, `epochs`, `k`, and `P0` knobs.

**Rule:** when a candidate only clears the bar after adding a component that another solver
already owns, the improvement belongs in that solver or in the pipeline. Compare the rescued
design against the existing solver, not against the candidate's broken version. Prune the
parallel-solver branch and record the existing-solver improvement as a separate candidate if
it is worth testing.

## 17. A candidate-list sampler's fallback is part of the algorithm

The cross-entropy candidate-list prototype fell back to a nearly uniform choice over all
unvisited cities when the k nearest were exhausted. Non-candidate edges sat at the probability
floor, so the fallback ignored distance. That likely drove much of the dsj1000 gap, and the
prototype measured "CEM with an uninformed fallback", not CEM.

**Rule:** in candidate-list prototypes, fall back to the nearest unvisited city or an eta- or
penalty-weighted choice, and report the fallback policy alongside the numbers. If the fallback
is uniform, say so and do not attribute the result to the candidate alone.

## 18. A win over a sibling can be the sibling's bug

The dynasearch prototype beat `2opt` on all four core instances. A corrected single-move
2-opt matched or beat it. The existing `two_opt` never moved the closing edge, so the new
algorithm was winning against a broken baseline.

**Rule:** before accepting a new algorithm because it beats an existing solver, ablate the
sibling's missing moves, options, and scan width. If the gap disappears when the sibling is
fixed, the result is a bug fix, not a new algorithm. Open a bug issue and rebaseline the
published rows; do not add a parallel `Solvers` variant.

## 19. Sweep the neighborhood radius before building the operator

The `balas-simonetti-dp` probe measured the window-DP family as a polish on a `vns` tour.
Windows 14 to 20 all returned 0.03% to 0.05%, and window 20 reorders an 18-city interior
arbitrarily. The gain was flat in radius, so the radius was almost certainly not the
bottleneck: the band DP's one difference from the tiling, a larger simultaneous displacement
with the window endpoints free, had no headroom left on a saturated tour. The bitmask-band
machinery was never written.

The flatness has a cause worth remembering: a window operator reorders positions inside a
stretch, so on a tour that is already 2-opt and or-opt local optimal it can only trade
edges that both moves already cover. `popmusic` and every schedule derived from it add 0.03% to
0.05% to a `vns` tour no matter how much time is spent.

**Rule:** for a very large neighborhood operator, feed a strong solver's tour into the
cheapest approximation of the neighborhood at two or three radii before implementing the
real one. If the gain is flat in radius, decline the operator and record the ceiling. The
same test predicts the useful range: if window DP adds under one percent to a `2opt` or
`vns` tour, the operator is a pipeline taste, not a solver candidate, and comparing it with
`nn` instead would have hidden that.

## 20. A permutation relaxation must exclude the fixed point

The softassign probe's first run reported an assignment "bound" of 0 with one cycle per city.
The relaxation allowed the identity permutation, and with `d(i, i) = 0` the identity is
optimal: cost zero, no edges, and nothing for the patcher to merge. A `1e9` diagonal penalty
is what turns the assignment into the cycle-cover relaxation the algorithm needs.

**Rule:** before measuring a relaxation of a permutation problem, enumerate the trivial
feasible points and check the constraints exclude them. An optimum of zero, or a gap near
100%, means the relaxation is answering a different question than the one asked.

## 21. Calibrate the bar against the category the candidate would join

The softassign-sinkhorn session set its bar as "beat `popmusic` on 3 of 4", a competitive
metaheuristic standard, and the first review declined the candidate on it. The calibration was
wrong: `fourier` ships at +13.4% over the optimum on berlin52, and `gsa` ships with the
documented note "known to produce very large gaps". The repo already judges teaching solvers by
whether they are valid, deterministic, inside the family's expected band and worth an
explainer, not by whether they beat the strongest sibling.

**Rule:** before writing a bar, look up the weakest shipped member of the category the
candidate would join and use it as the floor. A new family earns an ADR, which is a process
gate, not a competitive-quality gate. A bar copied from the strongest sibling silently
forbids the whole teaching category.

## 22. Anchor a permutation relaxation directionally and prove the fixed point

The tour-anchored assignment probe marked both directions of every tour edge as free, so at
every penalty the assignment could cover the tour with `n/2` two-cycles along alternating
tour edges, at a cost no greater than the tour. The penalty never pulled the cover back to
`T`, and the "shatter and stitch" sweep measured the wrong model. A soft anchor also fails a
sanity check on a tour with one long edge: `10 * mean_edge` is smaller than a `dsj1000`
`nn` closing edge, so leaving the tour is correct for that model.

**Rule:** when a relaxation penalizes deviation from a reference permutation, mark only the
reference orientation free, never both directions, unless reversal is part of the move. Prove
the anchor with a dominant-penalty run: at `max_edge + 1`, the exact solver must return `T`
with zero delta and patching must be a no-op. Make that run a hard row, not an optional
diagnostic.

## 23. Separate a kick from its local-search polish with a null-kick control

The assignment patch lost to `2opt` on its own. Adding a full 2-opt polish made it win on
three of four instances, but the 2-opt was doing the reversals and the assignment was only
choosing where to break the tour. The result was an ILS kick, not an assignment
neighbourhood. The winning parameter was also the best of six values, while the baseline got
no selection.

**Rule:** when a candidate clears the bar only after another solver's full local search is
appended, classify it as a perturbation kick. Fix its parameters without best-of-sweep
selection, then run the null kick: the same local search with a double-bridge or the shipped
perturbation, at equal kick count and equal wall clock. If it does not beat the null kick on
at least three of four core instances, it is an improvement to the existing solver's
perturbation, not a new `Solvers` variant.

## 24. Read a near-optimal seed as a ceiling, not a pass/fail arm

The bar required a new solver to improve a `vns --seed 42` tour by more than 1% on two of
four core instances. That tour is already optimal on two instances and within 0.56% on the
others, so the arm was impossible for any algorithm. It did not change the verdict, but it
made the bar look stronger than it was.

**Rule:** measure the polish threshold on the unsaturated seed (`2opt` in this repo) and
report near-optimal seeds as a ceiling reading only. A percentage threshold on a tour that is
already at or near the optimum tests the seed, not the candidate.

## 25. A selection rule inside a known neighborhood is a no-op unless it changes the move set

The force-guided candidate ranked Or-1 moves by a continuous force vector. A plain Or-1-only
descent without the force gave the same cost on berlin52 and kroA100 and a 0.2% different cost
on a280. The only distinctive part of the candidate did no work because the move set was
already `or_opt`'s. The multi-city version's deterministic top-k rule then lost to random
selection on 4 of 4, but that compared a deterministic rule with a random one, not a
force-weighted sampler.

**Rule:** before accepting a new selection rule inside an existing neighborhood, run the same
moves without the rule. If the costs match, the rule is a no-op and the candidate is the
existing solver. If a deterministic top-k rule stalls, that is a property of the rule, not
evidence about the signal; test a weighted sampler before drawing a conclusion about the
force or cost feature.

## 26. Report independent trials, not loop counters, and match the control's budget per seed

The saddle-climb prototype ran `E = 100` epochs, but the arm restarted from the best tour
every epoch and had no RNG. On `berlin52` and `kroA100` the first epoch did not improve, so
all 100 epochs repeated the same ascent and descent. The arm had one effective trial, not
100. The same run's first equal-wall null control divided its budget across five seeds, so
each seed got one fifth of the candidate's wall time and still won.

**Rule:** when a deterministic iterative arm restarts from the same state, report the number
of distinct states or improvements, not the loop counter. Match a null control's budget per
seed or trajectory, not across the whole batch, and state whether a number is a median or a
single run.

## 27. A killed job is not a timeout

The first `IDA*` prototype reported shipped `branch_bound` as slower than 240 s on `gr24` and
`ulysses22`, and the whole `h_path` follow-up rested on that number. No such run existed: the
background job was killed during `ulysses22` before `gr24` ever started, and the missing row
was reported as a skip. The killed job left no log, so that sequence rests on the review
trail. The rerun solved `gr24` in 571 ms and removed the only argument for the upgrade.

**Rule:** a timeout needs its own recorded run: the command, the wall clock, and the exit
status. A missing row is "not run", never a lower bound on another instance's runtime. Before
you report a sibling as slow, check that the sibling's run exists in the log.

## 28. A tighter bound is not a faster search

The hardened path bound cut nodes by 2.3x to 3.3x, yet lost 2.7x to 9.9x in wall time on
every instance it finished. Exact-`f` child ordering needs a bound for every child, so the
prototype paid for a Prim per child, while the shipped bound computed one MST per node and
shared it across that node's children. The node count fell while the cost per node rose, and
the solver got slower. No profile was taken; the cost explanation is an inference from the
code.

**Rule:** compare a bound change at equal per-node cost and on the published instances, and
report node counts and wall time together. When a tighter bound also changes the child
ordering, it changes the implementation cost; a node win is an upgrade only when the wall
time wins.

## 29. Change one variable at a time in the control

The assignment B&B failed on Teeline's metric instances but solved a random asymmetric 20-city
control in 26 nodes. That looked like a symmetry effect. Symmetrizing the same matrix produced
a 7.4% root gap and 144 nodes, so symmetry alone was not the cause; the metric structure was.
The AP bound was also tighter than `branch_bound`'s MST bound on five of seven instances, so
"weak bound" was the wrong explanation too; the `O(n^3)` solve per child was.

**Rule:** when a candidate passes a control but fails the repo instances, make the control
change one property at a time, and measure the baseline's own bound and per-node cost, not only
its wall time. A control that changes symmetry and metric structure together, or a failure
attributed to "the bound" without comparing the baseline's bound, records the wrong cause even
when the verdict is right.

## 30. Run every prototype and benchmark under an explicit timeout

The stem-and-cycle reference sweep launched `lk --n_nearest 10` on `dsj1000` without a hard
timeout. The run took 941.8 s, more than three times the 300 s local budget, and the next
reference run was on track to do the same. Without a timeout the session could not tell a slow
run from a hung one, and the only way to stop it was to kill a process that might have been
producing evidence. Lesson 27 says a timeout needs its own recorded run; this is the other
half: a run needs a timeout before it can become a recorded timeout.

**Rule:** wrap every prototype, baseline, and benchmark invocation in an explicit timeout
sized from the acceptance bar, and log the command and exit status. Report an expired run as a
timeout, not as a slow result or a skip. Never launch an unbounded reference run on `dsj1000`
or any instance whose budget is unknown.

## 31. Review educational value and novelty separately from correctness

The stem-and-cycle correctness reviewers focused on the move implementation, the acceptance
bar, and repo fit. A later review from the educational and novelty lens found three things the
first three missed: the "strictly contains LK" theorem is about unpruned move classes, the
independent DIMACS evaluation did not show an advantage over basic LK, and the repo's `lk`
explainer currently teaches 2-opt rather than LK chains. None of those changed the correctness
verdict, but together they changed the value judgment: the algorithm was academically
interesting and still not worth an explainer or a solver on the current evidence.

**Rule:** run an educational and novelty review on every algorithm session, separate from the
correctness review. It must name the learning objective and the misconception, compare the
mechanism with the shipped explainers, and list what is new versus borrowed. Treat peer review
as evidence of rigor, not of novelty or value. Record `derivative` and `no-explainer` verdicts
even when the solver verdict is accept, and start the explainer workflow only from a positive
educational verdict.

## 32. Reserve hold for external blockers, not missing measurements

The stem-and-cycle session ended on hold because the cheap B3 `improve-lk` control had not
been run. That was an internal measurement, not an external dependency, and the hold parked a
question the session could have decided: accept with B3 as the first plan gate, or decline
with B3 as the revisit condition. The hold made the candidate look blocked when it was only
undecided.

**Rule:** use `hold` only when the remaining uncertainty is a technical decision or an external
service/dependency, such as a neural runtime, a licensed solver, an API, or a new ADR
dependency. A missing ablation, head-to-head, or benchmark is not a hold. Decide now: accept
with the measurement as the first plan gate, or decline with it as the revisit condition.

## 33. A calibration target is not an enforced cap

The SISR prototype calibrated one fixed iteration count per instance to about 88% of the 30 s
dsj1000 cap, then relied on the 60 s shell timeout. The recorded runs took 27.3 s, and the
verifier's rerun took 32.7 s under load. The costs reproduced, but the "equal 30 s cap" claim
did not. A fixed iteration count is deterministic; its wall time is not.

**Rule:** when the bar compares solvers at equal wall, enforce the cap in the runner, not only
in the shell timeout, and log the actual wall for every row. If a baseline converges well
inside the cap, add a time-matched row at the baseline's runtime. Treat a calibration target
as a target, never as evidence that the cap was met.

## 34. A domain reduction can change the algorithm's name

One-route SISR removes the multi-route spatial slack that gives SISR its name. What survives
is classical sequential string ruin plus blinked greedy insertion, which is close to Iterated
Greedy. The prototype still passed its bar, but the name overstated the mechanism, and the 1%
blink was unablated noise rather than the driver.

**Rule:** when a candidate is a domain reduction of a multi-route or multi-vehicle method,
name the mechanism that survives the reduction, compare it with the classical single-route
algorithm, and ablate the borrowed noise before claiming the family name. The education
reviewer should say whether the surviving mechanism is still worth teaching under that name.

## 35. Measure the isolating factorial cell on the strongest substrate

The chained-lk prototype combined two changes, Metropolis acceptance and a bounded kick, and
tested `(T > 0, bounded)` against `(T = 0, bounded)` and `(T = 0, uniform)`. It never ran
`(T > 0, uniform)`, the cell that isolates acceptance on the kick that actually wins. The
comparison could not separate "acceptance helps" from "acceptance only recovers a bad kick",
and the fixed-kick change would sit in `lk`, not a new solver (lesson 23).

**Rule:** when a candidate combines mechanisms, run the factorial cell that puts each new
mechanism on the strongest baseline component, not only its own arm. If the cheap separating
cell is left unrun, record it as the revisit condition and do not claim the mechanism failed.

## 36. Attach the sample size to every evidence row and summary

The chained-lk evidence bundle labeled 3-seed temperature-sweep medians as 5-seed medians
next to the primary arms. The decisive rows reproduced, but independent verification caught
the mismatch between the summary and the raw log, and the summary had to be repaired before
the verdict could stand.

**Rule:** label each result with its own seed count, budget, and parameters, and never mix a
diagnostic sweep into a primary table. The verifier checks the labels against the raw rows,
not only whether the numbers are reproducible.

## 37. A numeric pass can be a renamed mechanism inside parameter noise

The multilevel-tsp prototype cleared its written bar, but it was `greedy_edge` stopped K
edges early plus an exact tail join and one 2opt pass. It had one coarsening phase instead of
per-level matching rounds and no per-level refinement. Its margins over `greedy_edge + 2opt`
and `savings + 2opt` on n >= 100 were 0.04% to 0.22%, smaller than the K sweep's own 2.5%
spread. K=12 was the pre-declared configuration; K=16 only improved a280 in an after-the-fact
evaluation, so choosing it would be post-hoc selection.

**Rule:** before accepting a numeric bar pass, check that the prototype implements the named
mechanism, fix parameters before the comparison, and compare the margin against the
parameter-sensitivity spread. A margin inside that spread is a different start tour, not
evidence for the algorithm. If the surviving mechanism is an option on an existing solver,
route it there under lesson 16 instead of adding a parallel variant.

## 38. A wall cap is not a fixed iteration count: run equal-wall arms without contention

The ALNS prototype enforced the 30 s dsj1000 cap in-process, but the same seed completed
20,086 iterations when run alone and only ~5,000 when 12 wall-capped runs shared the box. The
host advertises 16 CPUs but has 8 physical cores, and the ~2 MB dsj1000 distance matrix
thrashes the L3 cache across concurrent processes, so "30 s of wall" silently becomes "30 s of
a fraction of a core". The costs moved with it (alns dsj1000 seed 1: 20,209,722 alone vs
20,295,368 for the same seed under the same cap in the serial matrix, and 20,395,200 at
5,577 iterations under parallel load), corrupting the equal-wall comparison before any
algorithm difference enters. Even fully serial, a wall-capped seed is not bit-reproducible:
the exact iteration count that fits the cap drifts ~1.6% run to run, and a still-improving
search turns that into ~0.4% of cost jitter.

**Rule:** when a bar compares solvers at equal wall, run the wall-capped arms one at a time
(or on a quiescent machine), check the physical core count (`lscpu`), not `nproc`, before
choosing a parallelism level, and log the iteration count per row. A wall cap yields a fair
*median*, not a reproducible single row; use fixed-epoch runs for bit-identical determinism
and label wall-capped rows as such. A 2-4x iteration spread between serial and parallel runs
of the same seed is a contention artifact, not a result.

## 39. Report the mean and per-seed wins beside the median for decisive ablations

The ALNS prototype passed its median-based A3 falsifier 2 of 3, but the full ALNS win on
`dsj1000` rested on one seed-3 outlier (19,592,900); the single `string+regret-2` pair won 4 of
5 seeds on `dsj1000`, 4 of 5 on `a280`, and 3 of 5 on `kroA100`, and matched or beat the full
portfolio by mean on 3 of 3 unsaturated instances. The verdict changed from `prototype-passes`
to a 3/3 decline once the seed-level data were read.

**Rule:** for any decisive ablation or bar row, report the mean and the per-seed win count next
to the median, and label the sample size on every table. A five-seed median can flip on one
outlier; if the mean and per-seed wins disagree with the median, treat the median-only win as
unproven.

## 40. An equal-wall comparator must run the shipped loop, not a reimplementation

The ALNS prototype compared against a capped `ruin_recreate-capped` arm that allocated a fresh
buffer and recomputed the candidate tour cost each iteration, while the shipped `ruin_recreate`
reuses its buffer and accumulates removal and insertion deltas. The two were bit-identical at
equal fixed epochs, so a parity check passed, but fixed-epoch parity only proves route identity
per iteration, not equal-wall throughput equivalence under a wall cap. The independent verifier
flagged the comparator as a high-severity fidelity discrepancy.

**Rule:** when a bar compares against a shipped solver at equal wall, call or copy the exact
shipped loop (or verify its per-iteration work is unchanged); do not substitute a simpler
reimplementation because it matches the same route at fixed epochs. Record fixed-epoch parity
and equal-wall throughput as separate checks.
