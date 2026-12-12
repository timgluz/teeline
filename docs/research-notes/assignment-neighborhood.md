# Assignment neighborhood

Issue: #870. Status: declined. Candidate row: `assignment-neighborhood` in
[`docs/algorithm-candidates.md`](../algorithm-candidates.md). Follow-up:
`ap-kick-ils` is recorded as a separate `hold` candidate.

## What was proposed

Issue #870 proposed relaxing the Hamiltonian-cycle constraint into a 2-factor, solving the
resulting neighborhood with a polynomial-time assignment or min-cost-flow algorithm, and
patching the subtours back into a tour. The issue claimed a `2^{n/2}` simultaneous-swap
neighborhood and a "shatter into mini-loops and stitch back" visual.

The session separated four things that share the name:

1. **Global assignment plus patching.** Solve the off-diagonal assignment problem, then
   merge the cover's subtours. This ignores the current tour, so it is not a local-search
   neighborhood. It is the exact assignment ceiling of `softassign`'s machinery, already
   measured in [softassign-sinkhorn.md](softassign-sinkhorn.md) at 8,582 / 24,873 / 3,118 /
   22,027,960.
2. **Canonical exponential neighborhood (Sarvanov-Doroshko 1981, Gutin 1999,
   Deineko-Woeginger 2000).** Fix `ceil(n/2)` alternating cities, reinsert the other
   `floor(n/2)` into the skeleton gaps with an exact assignment. The result is always one
   valid tour, with no patching.
3. **Rectangular generalization.** Fix every third city, reinsert into the `n - |S|` gaps
   through a rectangular assignment with dummy rows, and sweep three offsets. It admits
   many more single-city shifts than the canonical split.
4. **Tour-anchored penalized assignment (the issue's literal "shatter and stitch").**
   Solve an `n x n` assignment where non-tour arcs pay a penalty, then patch. It is a local
   search only with a *directional* anchor and an acceptance loop.

The literal "residual bipartite graph, cancel negative cycles, patch" is an algorithm for
the global assignment optimum, not a tour neighborhood: a single alternating-cycle exchange
always splits a Hamiltonian tour, and keeping one cycle is the hard part. The `2^{n/2}`
claim is not the object that the assignment actually searches; the canonical neighborhood
is `(n/2)!` permutations of the movers among the gaps.

## Acceptance bar

Written before the prototype and calibrated to the `local` family per lessons 14 and 21.

- **Category:** `local`, 300 s budget, auto-seeded from `nn`.
- **Floor:** current-binary `or_opt`: 8,098 / 23,131 / 2,843 / 20,921,296.
- **Practical bar:** post-#852 `2opt`: 7,842 / 21,946 / 2,756 / 20,529,572.
- **Comparison set:** `nn`, `2opt`, `or_opt`, `3opt`, `lk`, `gls`, `vns`, `softassign`.
- **Instances:** `berlin52`, `kroA100`, `a280`, `dsj1000`; structural `gr17`, `gr120`;
  degenerate `n = 0..4`, duplicate points, collinear points, all-zero distances.
- **Quality:**
  1. From `nn`, strictly beat `or_opt` on at least 3 of 4 core instances and match or beat
     `2opt` on at least 2 of 4.
  2. Polish headroom on a `2opt` tour: improve by more than 1% on at least 2 of 4.
  3. Preserve or improve the supplied tour; never discard it for a constant cover.
- **Runtime and determinism:** `dsj1000` well under 300 s (target 30 s); valid Hamiltonian
  tour; zero RNG; bit-identical route and cost across runs.
- **Falsifiers:** lose to `2opt` on at least 3 of 4 from `nn`; add less than 0.5% on `2opt`
  tours; or require a tour-independent global assignment solve.

After review, the `vns --seed 42` arm was restated as a ceiling reading only: that tour is
already optimal on `berlin52` and `kroA100` and within 0.56% on the others, so a percentage
threshold from it is impossible for any algorithm. The polish threshold is measured on the
`2opt` tour.

## Research tree

| id | parent | hypothesis | cheapest falsifier | status | evidence |
| --- | --- | --- | --- | --- | --- |
| R0 | - | an assignment neighborhood earns a `local` solver slot without duplicating `softassign` | run the canonical tour-anchored form against the bar | settled | declined |
| B1 | R0 | global AP plus patching improves a tour | algebraic: the AP solution is tour-independent | `analytical-prune` | softassign's assignment ceiling; B4 at `lambda = 0` reproduces it exactly (8,582 / 24,873) |
| B2 | R0 | global AP plus a segment-reversing patcher earns a new solver | tour-independence check | `analytical-prune` | not a local search of `T`; a better patcher belongs in `softassign` (lesson 16) |
| B3 | R0 | canonical Sarvanov-Doroshko alternating independent-set assignment clears the bar | run from `nn`, `2opt`, and `vns` | `prototype-prune` | loses to `or_opt` 4/4 and `2opt` 4/4; 0.00% on saturated tours |
| B3-rect | B3 | rectangular assign with `floor(n/3)` movers and three offsets clears the bar | run from `nn` | `prototype-prune` | loses to `2opt` 4/4 and `or_opt` 4/4; flat on saturated tours |
| B4 | R0 | tour-anchored penalized AP plus patching improves `T` | directed anchor, dominant-penalty sanity, iterate | `prototype-prune` | AP to patch loses to `2opt` 4/4; AP to patch plus full 2-opt is an AP kick, not a neighborhood |
| B5 | B4 | the AP kick is a useful ILS perturbation for `lk`/`vns` | null-kick control at equal polish and budget | `hold` | separate candidate `ap-kick-ils`; `vns` dominates it 4/4 today |

B1 and B2 were pruned before any code ran. B3 was prototyped first, then reviewed; the review
found that B4's first implementation was not tour-anchored and that the rectangular variant
was missing. Both were measured in the follow-up round (Phase 3b).

## Method

- Single-file Rust probe at `/tmp/opencode/research/assignment-neighborhood/probe.rs`,
  `rustc -O`, no crates. Evidence bundle:
  <https://static.tspsolver.com/evidences/assignment-neighborhood/>.
- The probe reimplements `src/tsp/assignment.rs::min_cost_assignment` exactly, including the
  stable lowest-column tie-breaking, and checks it against brute force on 64 random matrices
  up to `n = 7`.
- TSPLIB semantics match the repo: `EUC_2D` round, `CEIL_2D` ceil, `EXPLICIT` integer
  weights, widened to `f64` from `f32` coordinates.
- Seed tours come from the shipped binary (`teeline solve <solver>`), so the probe cannot
  drift from `nn`, `2opt`, or `vns`. Every seed's reported cost matches the probe's cost,
  except a one-unit `f32`/`f64` accumulation difference on the `dsj1000` `or_opt` seed (the
  binary reports 20,921,296; the probe recomputes 20,921,297). No comparison changes.
- **B3:** fix even or odd tour positions, reinsert the movers into the fixed cities' gaps
  with an exact assignment, and repeat both parities until a full sweep improves nothing.
  For odd `n`, only the parity with fewer movers than gaps is a one-per-gap decomposition;
  the probe skips the other parity, which weakens odd-`n` instances but not the even core
  set.
- **B3-rect:** fix every third city (three offsets), reinsert the movers into the
  `n - |S|` gaps through a rectangular assignment. The extra `n - 2|S|` rows are empty-gap
  dummies. The delta form adds the skeleton cost back, so `skeleton + AP total` equals the
  recomputed tour cost on every accepted pass.
- **B4:** an `n x n` assignment with only the directed tour arc `i -> succ_T(i)` free; every
  other arc pays `lambda * mean_edge(T)`. The cover is patched with `softassign`'s
  successor-swap patcher, and an optional full-scan 2-opt is the reversal-capable upper
  bound. The loop accepts only strictly shorter tours and re-anchors.
- **Anchor bug and fix:** the first B4 marked both `a -> b` and `b -> a` free for every tour
  edge. That admits `n/2` tour-edge 2-cycles at every penalty, so the AP never returned to
  `T`; the initial B4 sweep measured the wrong model. The corrected run marks only the
  successor direction. A dominant penalty (`max_edge + 1`) returns `T` exactly with zero
  delta on every seed, while `10 * mean_edge` is too soft for the `dsj1000` `nn` tour, whose
  longest edge is about 1.37e6 against a 2.46e5 penalty.
- **B3-rect wrap note:** all four core instances have `n ≡ 1 (mod 3)`. For offset 0 the two
  ends are both movers and adjacent at the wrap, so that offset is slightly weaker. The
  accounting stays exact and the result is still one valid tour.

## Evidence

### Baselines (same machine, commit fa404ca3)

| solver | berlin52 | kroA100 | a280 | dsj1000 |
| --- | --- | --- | --- | --- |
| `nn` | 8,980 | 27,807 | 3,157 | 24,631,468 |
| `2opt` post-#852 | 7,842 | 21,946 | 2,756 | 20,529,572 |
| `or_opt` current | 8,098 | 23,131 | 2,843 | 20,921,296 |
| `3opt` | 7,741 | 21,769 | 2,695 | timeout |
| `vns --seed 42` | 7,542 | 21,282 | 2,583 | 18,765,012 |
| `lk` | 7,542 | 21,472 | 2,678 | 20,369,720 |
| `gls` | 7,542 | 21,320 | 2,627 | 19,582,412 |
| `softassign` | 8,775 | 23,953 | 3,080 | 21,596,056 |

The current-binary `or_opt` gained candidate-list move evaluation after the published
benchmark, so it is weaker on `a280` and `dsj1000` than the published 2,821 / 20,754,002.
Full-scan `or_opt --n_nearest 2000` reproduces 20,754,008, confirming the candidate list is
the difference. The verdict is unchanged under either floor.

### B3 canonical, from `nn`

| instance | `nn` | B3 | `or_opt` | `2opt` |
| --- | --- | --- | --- | --- |
| berlin52 | 8,980 | 8,967 (-0.14%) | 8,098 | 7,842 |
| kroA100 | 27,807 | 25,789 (-7.26%) | 23,131 | 21,946 |
| a280 | 3,157 | 3,138 (-0.60%) | 2,843 | 2,756 |
| dsj1000 | 24,631,468 | 24,225,888 (-1.65%) | 20,921,296 | 20,529,572 |

B3 loses to `2opt` 4/4 and to `or_opt` 4/4. All runs finish in under 0.06 s. On the `2opt`
and `vns --seed 42` tours B3 accepted zero passes on every core instance, so the polish
headroom is 0.00%.

Positive controls: from identity order on `berlin52` B3 improves 22,205 to 13,332 (about
40%), and on `gr120` from a `2opt` seed it improves 7,704 to 7,577 (-1.65%). The
neighborhood is implemented correctly; it is the move set that is weak. On the optimal
`gr17` tour it returns the same tour. As a `2opt` pre-processor it is seed noise: it helps
`berlin52`, `a280`, and `dsj1000` and hurts `kroA100` (22,663 against 21,919).

### B3-rect, from `nn`

| instance | B3-rect | `or_opt` | `2opt` |
| --- | --- | --- | --- |
| berlin52 | 8,225 | 8,098 | 7,842 |
| kroA100 | 24,848 | 23,131 | 21,946 |
| a280 | 2,982 | 2,843 | 2,756 |
| dsj1000 | 22,064,923 | 20,921,296 | 20,529,572 |

It loses to both 4/4. From a `2opt` seed it adds at least 1% on 1 of 4 (`dsj1000` -1.64%)
and under 0.1% on the other three; the `vns` ceiling is 0.00% everywhere. `dsj1000` takes
6.05 s. Determinism holds.

### B4 directed and iterated

`AP -> patch` loses to `2opt` 4/4 from `nn`: 8,465 / 23,824 / 2,802 / 20,589,163 against
7,842 / 21,946 / 2,756 / 20,529,572. `AP -> patch -> full 2-opt` beats the binary `2opt` 3/4
and beats full-scan 2-opt on three instances:

| instance | AP kick + 2-opt | full-scan `2opt` | `vns --seed 42` |
| --- | --- | --- | --- |
| berlin52 | 7,842 | 7,842 | 7,542 |
| kroA100 | 21,650 | 21,919 | 21,282 |
| a280 | 2,674 | 2,756 | 2,583 |
| dsj1000 | 19,682,379 | 20,327,990 | 18,765,012 |

From a `2opt` seed the patched cover adds at least 1% on 1 of 4 (`dsj1000` -1.73%); the
polished version adds at least 1% on 2 of 4 (`a280` -2.98%, `dsj1000` -3.86%). The best
`lambda` is chosen from six values per instance (0.5, 1.0, or 2.0), and the full sweep takes
51 to 88 s on `dsj1000`; a single fixed `lambda` runs in 0.46 to 1.32 s at the best value.

The polished configuration is a 2-opt local search with an assignment perturbation. `vns`
beats it on 4 of 4 by 4.0% / 1.7% / 3.5% / 4.9%. A double-bridge null-kick at the same
polish count and budget was not run, so the gain over plain 2-opt cannot be attributed to
the assignment solve rather than to the perturbation itself.

### Degenerate cases and determinism

`n = 0..4`, duplicate points, all-zero distances, and collinear points all stay valid and
monotone. B3 preserves the optimal `gr17` tour. Zero RNG; repeated runs produce bit-identical
routes and costs. B3 hashes: `fedaebca563da9e5`, `981c9c810825b745`, `4c8897c46e8d8661`,
`f595d6464c4c56c9`. B3-rect hashes: `03004c964076a825`, `3da15598a2a8e785`,
`442de5722a1be549`, `0b5c3d4104c0aa35`.

## Decision and reasons

**Decline the solver.** All three research agents agree.

- The canonical Sarvanov-Doroshko neighborhood is swap-only on an even tour: it permutes
  the movers among the skeleton gaps and cannot relocate a single city or reverse a
  segment. It loses to `or_opt` and `2opt` 4/4 from `nn` and is already at its optimum on a
  `2opt` tour. The 0.00% headroom is a certificate from an exact solve, not a tuning
  failure.
- The rectangular variant admits more single-city shifts and still loses to both 4/4. The
  missing move is segment reversal, not neighborhood size.
- The tour-anchored AP is competitive only after a full-scan 2-opt polish, which makes it a
  2-opt ILS kick. `vns` dominates it 4/4, the best `lambda` is a best-of-six, and no
  null-kick control exists. Under lessons 15 and 16 this is an improvement to an existing
  solver, not a new `Solvers` variant.
- The mechanism overlaps `softassign` (cycle cover plus patching), `or_opt` (single-city
  shifts), and `lk`/`vns` (perturbation plus local search). It adds no educational niche
  that those do not already cover. The visual payoff belongs in a `softassign` explainer,
  which would show the real rounding, cover, and patching process.

**Revisit condition:** a single `lambda` fixed in advance, a merge-time reversal patcher
with no full 2-opt polish, beating `or_opt` on 3 of 4 and matching `2opt` on 2 of 4 from
`nn`, under 30 s on `dsj1000`. Nothing in the measured evidence predicts this.

**Follow-up:** the AP kick is worth a separate candidate row, `ap-kick-ils`, in `hold` and
owned by `lk`. It unblocks only if, with a fixed `lambda` and a shipped local search, it
beats a double-bridge kick at equal polish and equal wall-clock budget on at least 3 of 4
core instances without regressing `lk`'s published rows.

## Reusable findings

- **The literal form is a constructor, not a neighborhood.** Global AP plus patching is
  `softassign`'s assignment ceiling. A tour-anchored relaxation needs a directional anchor;
  marking both directions of a tour edge free admits 2-cycles at every penalty.
- **A dominant penalty proves the anchor fixed point.** `max_edge + 1` returns `T` exactly;
  `10 * mean_edge` is too soft for a tour with one long edge. Make the check a hard row.
- **Neighborhood size is not neighborhood quality.** `(n/2)!` reinsertions and an exact
  Hungarian solve still produce 0.00% on a `2opt` tour because the neighborhood has no
  reversal.
- **A zero improvement from an exact solve is a certificate.** The current tour is feasible
  and the assignment is exact, so zero accepted passes proves local optimality, not a weak
  search.
- **Best-of-sweep selection inflates a kick.** The winning `lambda` changed by instance and
  the baseline got no selection. Fix the parameter before comparing.
- **Baseline drift is real.** The current `or_opt` differs from the published row because of
  candidate-list move evaluation (#670). Use the current binary or a full scan, and say
  which.
- **`gr120` does not move the bar.** B3 finds a 1.65% gain on the EXPLICIT instance from a
  `2opt` seed, but `3opt`, `gls`, and `vns` are far ahead and the core set is coordinate
  metric.

## Review trail

The scout framed the question and the bar, pruning B1 and B2 analytically. The first
prototype measured B3 and an unanchored B4 and recommended decline. The reviewer returned
`hold`: B4 was not anchored (both edge directions were free, so the AP returned tour-edge
2-cycles at every penalty), and the rectangular assign neighborhood was missing. The scout
also voted `hold`, so the two measurements were run. The corrected directed B4 and the
rectangular variant both failed their kill criteria. The reviewer then returned `decline`,
the prototyper returned `decline`, and the scout confirmed `decline`. Final consensus is
3 to 0, with no dissent. The prototyper's first summary did not take a position on the
`ap-kick-ils` follow-up row; the scout and reviewer both endorse it.

Evidence bundle: <https://static.tspsolver.com/evidences/assignment-neighborhood/>.
It carries the probe, `BAR.md`, `run-evidence.sh`, the seed tours, the raw `results.txt`,
and `manifest.json` with hashes, the probe commit, and the key numbers.
