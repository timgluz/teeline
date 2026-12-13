---
title: "The acceptance bar that almost killed softassign"
socialTitle: "The acceptance bar that almost killed softassign"
description: "Softassign was declined for losing to the catalogue's fastest metaheuristic, then accepted once the bar moved from that metaheuristic to the weakest baseline."
pubDate: 2026-12-13
tags: ["algorithms", "benchmarking", "tsp", "relaxation"]
draft: false
---

Softassign ships in Teeline as the first member of the `relaxation` family: anneal a doubly stochastic matrix, round it to a cycle cover, patch the subtours. Before it shipped, the same tour costs had already declined it once.

I wrote the first acceptance bar. A relaxation solver had to beat `popmusic` on three of four core instances at equal or better wall clock. Softassign failed that bar. The first review declined the solver under it, and the bar itself was rejected during review. Both were right. The bar was the mistake.

The mistake is worth tracing, because it is the same one the next solver faces.

## The bar was rejected, and that rejection was right

The research note for softassign records the sequence without flinching. The bar written before the probe was competitive: beat `popmusic` on three of four core instances at equal or better wall clock. The note then says the bar "was rejected during review, and the rejection was right."

The solver's fate tracked the bar. The first review declined under the competitive bar. After the bar was rewritten against the shipped education-oriented solvers, the second review accepted the successor form. The review trail lists both, in that order.

The two rejections answer different questions. Declining the solver was a correct verdict under a wrong rule. Rejecting the rule was the correction that followed. The note puts the fault in the bar and in the hand that wrote it.

## What "competitive" meant

`popmusic` is the catalogue's decomposition metaheuristic. It runs the exact Held-Karp dynamic program on fourteen-city windows and stitches the results around the tour. It is deterministic and fast. On `berlin52` it reaches 8,098 against the 7,542 optimum, a 7.4% gap, in 0.036 s. On `dsj1000` it reaches 23,390,662 in 0.5 s.

Softassign, judged against that, loses three of the four core instances.

| instance | `popmusic` | softassign |
| --- | ---: | ---: |
| berlin52 | 8,098 | 8,775 |
| kroA100 | 23,498 | 23,953 |
| a280 | 3,064 | 3,080 |
| dsj1000 | 23,390,662 | 21,596,056 |

Softassign wins exactly one instance, `dsj1000`, and it takes 8.74 s where `popmusic` takes 0.5 s. On three of four it is worse, and on the one it wins it is roughly seventeen times slower. The competitive bar was a clean miss.

## Why the bar was wrong for this catalogue

The bar assumed every solver in the catalogue is there to compete. That is false.

`fourier` ships as a constructive solver at +13.4% over the optimum on `berlin52`, and would fail a `popmusic` bar outright. `gsa` ships as an education-oriented implementation, and its benchmark row still carries the note "known to produce very large gaps" even though the December rebaseline closed most of the gap. Both are in the catalogue on purpose, because Teeline is a learning tool as well as a benchmark.

Softassign belongs in that group. It relaxes the tour's permutation matrix into the doubly stochastic Birkhoff polytope, anneals a Sinkhorn normalization, and rounds it back to a tour. Nothing else in the repository does that. Judging it against `popmusic` judged a mechanism the catalogue does not teach by the speed of a mechanism it does.

That is the precise failure. `popmusic` was the most impressive number I had handy, so I made it the reference. The reference should have been the weakest solver the candidate would actually join.

## The rewritten family bar

The second review replaced the competitive bar with a family bar. It became ADR-015, and it now governs every `relaxation` candidate. A candidate is accepted when it:

- returns valid tours and is deterministic;
- adds no external dependency;
- beats `nn` on at least three of the four core instances (`berlin52`, `kroA100`, `a280`, `dsj1000`);
- lands inside the 5% to 35% gap band over the published optimum;
- teaches a mechanism the repository does not already teach; and
- finishes `dsj1000` inside the family's 300-second benchmark budget.

The target moved from the catalogue's fastest deterministic metaheuristic to its weakest baseline, `nn` (nearest neighbour). The band, 5% to 35%, is the range the continuous/mean-field relaxation family is expected to occupy. Honesty is part of the bar too: a member may be the weakest non-`nn` solver, but its page has to say so.

## A family of its own, and why it matters

The review that rewrote the bar also had to place the solver. ADR-015 rejected both existing families.

`metaheuristic` was declined because softassign has no population, no temperature schedule, and no acceptance rule. Its defining mechanism is the continuous relaxation, and folding it into `meta` would hide that from the site and the benchmark comparison. `constructive` was declined because the result is not assembled one edge or one city at a time. Rounding the relaxed matrix and patching the subtours is a relax, round, repair pipeline, and that pipeline is the teaching point.

So `relaxation` became a first-class taxonomy value: a new entry in the benchmark `SolverFamily` union, the site groups, and the tier `[budgets]` and `[coverage]` tables, with the 300 s budget ADR-015 records.

The taxonomy decision and the bar decision are the same argument. A family is a group of solvers judged by one bar. Had softassign landed in `meta`, its bar would have been the metaheuristics, `popmusic` among them, and it would have failed again. Naming a `relaxation` family is what makes "beat `nn`, inside the teaching band" the natural bar rather than a special case.

## What the rewritten bar let through

Softassign clears the new bar. It beats `nn` on all four core instances.

| instance | `nn` | softassign | gap |
| --- | ---: | ---: | ---: |
| berlin52 | 8,980 | 8,775 | 16.3% |
| kroA100 | 27,807 | 23,953 | 12.6% |
| a280 | 3,157 | 3,080 | 19.4% |
| dsj1000 | 24,630,960 | 21,596,056 | 15.7% |

Every gap sits inside the 5% to 35% band. The slowest Tier A run is `dsj1000` at 8.74 s, inside the 300 s budget, and all 60 Tier A runs finish with no timeouts. The solver is deterministic: five runs per instance are bit-identical on the same platform and build, because it uses no random number generator.

And it is honest about what it is. Softassign is the weakest non-`nn` solver on every core instance, and the page states that. It also states the intended use: learn how a continuous relaxation becomes a tour, then reach for `2opt`, `lk`, or the metaheuristics when quality is the goal.

Two corrections were needed after the fact, and both are dated in the note and the plan. The berlin52 gap was first written as 13.7%; 8,775 against 7,542 is 16.3%. The schedule labels were also swapped: the note writes the schedule as `(sweeps, tau_steps) = (16, 20)`, the plan's option table transposed the labels, and the implemented defaults are `tau_steps = 20` and `sinkhorn_sweeps = 16`. Neither change touched the decision or the band.

## The bar becomes a process gate

The fix is not limited to softassign. ADR-015 records the family bar so the next relaxation candidate is judged the same way, and the note names that candidate: `held-karp-bound`. When it comes up for review, it will be measured against `nn`, the 5% to 35% band, determinism, and the 300 s budget, not against `popmusic`.

This is the point of an ADR. The first bar lived in my head and in the note as one line, calibrated against the wrong reference. The second bar is a recorded decision any reviewer can apply without re-deriving my mistake. A process gate outlives the person who wrote it wrong the first time.

## The lesson

An acceptance bar belongs in the research note before the probe, and it should be calibrated against the weakest shipped member of the category the candidate would join. For softassign that meant `nn` on one side, with `fourier` and `gsa` setting the precedent for shipping an education-oriented solver that does not have to win. The bar should have read "beats `nn` on three of four, inside the teaching band, deterministic" from the start.

The reusable finding in the note says it directly: "The family bar belongs in the note, not in the reviewer's head."

The rejection cost a review cycle, not a solver. The same measurements, read through the corrected bar, accepted the successor form and declined only the position form, which was measured and unusable on three of four instances. What changed permanently is that the criteria are now a gate any reviewer can look up.

## Try it

```bash
teeline solve softassign -i ./data/tsplib/berlin52.tsp
teeline solve softassign --tau_steps 24 --sinkhorn_sweeps 30 -i ./data/tsplib/a280.tsp
```

The full benchmark table and the education disclaimer are on the [Softassign page](/algorithms/softassign/).
