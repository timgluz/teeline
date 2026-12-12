# ADR-015: Relaxation solver family

## Status

Accepted

## Context

The catalogue ships exact, constructive, local-search, and metaheuristic solvers. The
algorithm-research workshop accepted softassign/Sinkhorn as a new mechanism that relaxes the
permutation matrix over the Birkhoff polytope, rounds it to a cycle cover, and patches the
subtours. No existing family describes that mechanism.

The accepted candidate list names `relaxation` as a candidate family. The research note requires
an ADR so the next relaxation candidate is judged against a recorded bar rather than against the
numbers of a stronger family.

## Decision

Teeline has a `relaxation` solver family. A relaxation candidate is accepted when it:

- returns valid tours and is deterministic;
- adds no external dependency;
- beats `nn` on at least three of the four core instances (`berlin52`, `kroA100`, `a280`,
  `dsj1000`);
- lands inside the 5% to 35% gap band over the published optimum;
- teaches a mechanism the repository does not already teach; and
- finishes `dsj1000` inside the family's 300-second benchmark budget.

The family is education-oriented. A member does not have to compete with `2opt`, `lk`, or the
metaheuristics. It does have to be honest about being the weakest member when it is, and its
algorithm page carries that statement.

The first member is `softassign`, the successor-form Sinkhorn relaxation with exact assignment
rounding and greedy subtour patching. Its documented limitation is that the patcher only tries
the reconnection a successor array can express, so it cannot reverse a segment and it is
order-dependent.

## Alternatives considered

- **Classify the solver as `metaheuristic`.** Rejected: the solver has no population, temperature
  schedule, or acceptance rule. Its defining mechanism is the continuous relaxation, and folding
  it into `meta` would hide that from the site and the benchmark comparison.
- **Classify it as `constructive`.** Rejected: the result is not built one edge or one city at a
  time. Rounding and patching are a relaxation-then-repair pipeline, which is the teaching point.
- **Judge relaxation candidates on competitive quality.** Rejected during research: `fourier`
  and `gsa` ship as education-oriented solvers with large gaps, and a competitive gate would have
  declined a mechanism the catalogue does not teach.

## Consequences

- The benchmark taxonomy, the site family groups, and the tier budgets gain a `relaxation`
  entry. A new family must appear in `[coverage]` and `[budgets]` or the tier checks fail.
- Future relaxation candidates are measured against the bar above, not against `2opt`.
- A member is allowed to be the weakest non-`nn` solver, but the claim must be stated on its page.
- The family does not grant an implementation exception: the solver still follows the single
  dispatch path and the distance-source boundary.
