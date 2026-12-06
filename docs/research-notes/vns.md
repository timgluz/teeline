# Variable Neighborhood Search

Issue: [#842](https://github.com/timgluz/teeline/issues/842). Status: accepted.

Accepted on 2026-12-05 after the shake ablation and the equal-width `lk` control. The
escalating VNS layer does measurable work, and GVNS beats `lk` at comparable candidate width
on dsj1000. Record PR: [#851](https://github.com/timgluz/teeline/pull/851).

## What was proposed

Issue #842 proposes a `vns` solver in the `meta` family. It searches nested neighborhoods of
increasing radius, for example 2-opt, or-opt, 3-opt, and double-bridge. It resets to k = 1
after an improvement and escalates to k + 1 when stuck. The issue argues that this composes
the existing local-search primitives with almost no new algorithmic code.

## Premise check

- **The issue describes VND, not VNS.** Resetting on improvement and escalating when stuck,
  with no shaking step, is Variable Neighborhood Descent. Classic VNS (Mladenović & Hansen
  1997) samples a random solution in the k-th neighborhood, runs local search, accepts if
  better, and then resets or escalates. A solver named `vns` needs the shaking step.
- **The neighborhoods are not strictly nested.** Or-opt is a subset of 3-opt, and 2-opt is a
  subset of 3-opt, but 2-opt and or-opt are not subsets of each other. The sequence is ordered
  by cost and radius, not by set inclusion.
- **The static composition already exists.** `pipeline(nn,2opt,or_opt,3opt)` is expressible
  with the current pipeline. The new part is the dynamic reset and the shake loop, not the
  composition itself (lesson 10).
- **`lk` already owns double-bridge ILS.** `lk` applies double-bridge kicks to a candidate-list
  LK search. Its default candidate width is also a confound in the comparison, as the review
  found.

## Research tree

Root: add a `vns` solver. The acceptance bar was written before the prototype:

- beat `3opt` and the static `pipeline(nn,2opt,or_opt,3opt)` on at least 3 of the 5 key
  instances (burma14, berlin52, kroA100, a280, dsj1000), with no regression worse than `2opt`;
- be competitive with `lk` and `gls`, or beat them at comparable wall time;
- finish inside the 300 s meta budget, targeting 15 s on a280 and 90 s on dsj1000;
- seeded runs must be bit-identical; valid tours and finite costs everywhere.

| id | parent | hypothesis | status | evidence |
| --- | --- | --- | --- | --- |
| `static-pipeline` | root | The static pipeline already captures the multi-neighborhood value. | `settled` (control) | `pipeline(nn,2opt,or_opt,3opt)` gives berlin52 7,749, kroA100 21,573, a280 2,697; on dsj1000, `pipeline(nn,2opt,or_opt)` gives 20,359,472. |
| `vnd-2opt-oropt-3opt` | root | Deterministic VND over 2-opt, or-opt, and 3-opt beats `3opt` and the pipeline. | `analytical-prune` | 2-opt and non-wrapping or-opt moves are subsets of 3-opt, so a 3-opt optimum is already 2-opt and or-opt optimal. `3opt` times out on dsj1000, and a naive VND calling the existing solvers rebuilds candidates on every pass. |
| `rvns` | root | Random sampling in escalating neighborhoods without local search clears the bar. | `analytical-prune` | `stochastic_hill` is the nearest existing control and reaches +164% on a280 and +899% on dsj1000. Random moves without descent cannot beat `2opt`, let alone `3opt`. |
| `vns-double-bridge` | root | Basic VNS with a double-bridge shake at k_max beats `3opt` and `lk --max-depth=1`. | `promising`, high duplication risk | `lk` already runs double-bridge ILS. The variant is only justified if escalating shakes beat `lk` at equal candidate width and time. |
| `gvns-vnd-kshake` | `vns-double-bridge` | GVNS over a candidate-list 2-opt and or-opt VND beats the static pipeline and is competitive with `lk` and `gls`. | `settled` (accepted) | Prototype: 4/5 against the static pipeline, 3/5 against `3opt` with a tie and a timeout, 4/5 against or tied with `gls`. C1 and C2 below settle the VNS-layer and `lk` comparisons. |
| `svns` | `gvns-vnd-kshake` | Skewed acceptance prevents the search from stalling in one valley. | `analytical-prune` (deferred by pruning rule 3) | Adds an `alpha` knob and edge-distance tracking before the simpler strict-better GVNS is proven. Not tested. |
| `shake-ablation` | `gvns-vnd-kshake` | The escalating k = 1..3 reversal shakes matter, not just the double-bridge at k_max. | `settled` | Escalating beats always-double-bridge by 1.48% on kroA100, 1.70% on a280 at 2000 shakes, and 1.62% / 0.89% on dsj1000 at 500 / 2000. The only reversal is a280 at 500 shakes, where always-double-bridge is 0.34% better. |
| `improve-lk` | root | The gain belongs in `lk`: add or-opt to its local search and widen the default `n_nearest`. | `unexplored` (separate follow-up) | `lk --n_nearest 10` reaches kroA100 21,353, a280 2,631, and dsj1000 18,967,292, close to GVNS. `lk --n_nearest 20` times out on dsj1000. The CLI `lk` default `n_nearest = 3` is a separate bug. |

## Evidence

### Prototype

`/tmp/opencode/research/vns/` (throwaway Rust crate, `src/main.rs`, `EVIDENCE.md`). The crate
depends on the repo for TSPLIB parsing and `DistanceSource`; it reimplements the candidate list
and double-bridge because both are `pub(crate)`. Costs go through the repo's
`DistanceSource::tour_length`, so they match the baselines.

GVNS config: NN seed, VND over candidate-list 2-opt and or-opt (segment lengths 1 to 3),
k = 20, escalating shakes k = 1..3 as random non-overlapping 2-opt reversals, k = 4 as a
double-bridge, strict improvement acceptance, reset to k = 1 on improvement, best tour kept.
Five seeds, 500 and 2000 shakes. Time caps: 15 s on a280, 90 s on dsj1000.

### Results

Fresh baselines on HEAD; GVNS is the 5-seed median. `static pipe` is
`pipeline(nn,2opt,or_opt,3opt)`, or `pipeline(nn,2opt,or_opt)` on dsj1000 where `3opt`
times out.

| instance | nn | 2opt | or_opt | 3opt | lk | gls | static pipe | VND-only | GVNS 500 | GVNS 2000 | wall 2000 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| burma14 | 4,048 | 4,040 | 3,323 | 3,323 | n/a | n/a | 3,323 | 3,323 | 3,323 | 3,323 | 0.16 s |
| berlin52 | 8,980 | 8,193 | 8,098 | 7,741 | 7,542 | 7,542 | 7,749 | 7,796 | 7,542 | 7,542 | 1.3 s |
| kroA100 | 27,807 | 22,800 | 23,131 | 21,769 | 21,470 | 21,320 | 21,573 | 21,824 | 21,305 | 21,305 | 3.5 s |
| a280 | 3,157 | 2,798 | 2,843 | 2,695 | 2,685 | 2,627 | 2,697 | 2,713 | 2,637 | 2,584 | 11 s |
| dsj1000 | 24,631,468 | 21,246,572 | 20,921,296 | timeout | 20,248,520 | 19,582,412 | 20,359,472 | 19,916,232 | 18,897,332 | 18,833,396 | 79 s |

The GVNS beats the static pipeline on 4 of 5 (burma14 ties at the optimum), beats `3opt` on
3 of 5 with a tie and a timeout, and is at or below the `lk` bar on 3 of 5 with a tie on
berlin52. Against `gls`, it wins on kroA100 and dsj1000, ties berlin52, and loses on a280 at
500 shakes (2,637 vs 2,627); the 2000-shake median wins at 2,584.

Per-seed spread matters. kroA100 seed 5 is 21,678, which loses to `gls` 21,320 and the static
pipeline 21,573; the median 21,305 wins. a280 at 500 shakes has three of five seeds losing to
`gls`; all five win at 2000. The best single GVNS tours hit the optimum on burma14, berlin52,
kroA100, and a280. The dsj1000 best single tour is 18,745,976 (+0.46%).

### The reviewer's confounds and the controls

The reviewer initially returned `hold` on two issues. Both were settled by the controls below.

1. **The `lk` comparison used a weaker default.** The CLI `lk` path takes `n_nearest = 3` from
   `HeuristicOptions::default()`, while `LKOptions::default()` uses 5 and the GVNS uses 20.
   With `lk --n_nearest 10`, `lk` reaches kroA100 21,353, a280 2,631, and dsj1000 18.90 to
   19.29M. The original "beats `lk`" claim was partly a wider candidate list.
2. **The escalating shakes might be inert.** The k = 1..3 shakes are single 2-opt reversals
   that the VND can often undo, so the loop might reduce to a double-bridge ILS over a
   2-opt/or-opt VND.

The composition control is settled in the candidate's favor: no pipeline ordering
(`nn,lk,or_opt`, `nn,or_opt,lk`, `nn,2opt,or_opt,lk`) matches GVNS on kroA100, a280, and
dsj1000. Repeating `2opt,or_opt` converges after two rounds to about the VND-only result. The
or-opt benefit must sit inside the kick loop, which a pipeline cannot do.

#### C1: shake ablation

Same VND, k = 20, NN seed, strict acceptance, seeds 1-5, 500 and 2000 shakes. The control uses
double-bridge on every shake instead of the escalating k = 1..3 reversals. Negative delta means
escalating is better.

| instance | budget | escalating median | always-double-bridge median | delta |
| --- | ---: | ---: | ---: | ---: |
| kroA100 | 500 / 2000 | 21,305 | 21,624 | -319 (-1.48%) |
| a280 | 500 | 2,637 | 2,628 | +9 (+0.34%) |
| a280 | 2000 | 2,584 | 2,628 | -44 (-1.70%) |
| dsj1000 | 500 | 18,897,332 | 19,208,928 | -311,596 (-1.62%) |
| dsj1000 | 2000 | 18,833,396 | 19,002,014 | -168,618 (-0.89%) |

Escalating clears the 0.3% threshold on dsj1000 at both budgets and a280 at 2000. The only
reversal is a280 at 500, where the difference is within seed noise. The dsj1000 90 s cap did
not bind (max 82.8 s).

#### C2: equal-width `lk`

`lk --n_nearest 10` and `20`, 5 seeds, sequential timings, 300 s cap.

| instance | `lk` k | `lk` median | wall | GVNS 500 / 2000 | outcome |
| --- | ---: | ---: | ---: | ---: | --- |
| berlin52 | 10 / 20 | 7,542 | ~0 | 7,542 / 7,542 | tie at optimum |
| kroA100 | 10 | 21,353 | ~0 | 21,305 | GVNS wins 0.23% |
| kroA100 | 20 | 21,305 | ~0 | 21,305 | tie |
| a280 | 10 | 2,631 | ~1 s | 2,637 / 2,584 | GVNS loses at 500 (-0.23%), wins at 2000 (+1.8%) |
| a280 | 20 | 2,646 | ~1 s | 2,584 | GVNS wins at 2000 |
| dsj1000 | 10 | 18,967,292 | 127-262 s | 18,897,332 / 18,833,396 | GVNS wins 0.37% / 0.71% |
| dsj1000 | 20 | timeout (5/5) | 300 s | 18,833,396 | GVNS wins by finishing |

The correct claim is: GVNS ties `lk` and `gls` up to n = 280 at comparable effort, and beats
both on dsj1000 in quality and wall time. The earlier "beats `lk` by about 6%" figure came from
the CLI `n_nearest = 3` default and must not be quoted.

The reviewer checked the prototype's 2-opt and or-opt math, the relocation index arithmetic,
the shake non-overlap, the double-bridge cut shape, strict acceptance, and best-tour tracking.
The prototype's 2-opt omits wrap-around edge pairs and its or-opt omits wrapping segments;
both omissions only weaken the prototype, so they cannot explain the gains. All costs use the
repo's `tour_length`.

### Degenerate cases and determinism

n = 0 and n = 1 are rejected by the distance matrix before the solver runs. n = 2..7 produce
valid tours; the double-bridge guard returns the tour unchanged for n < 8. Duplicate points,
collinear points, and all-zero EXPLICIT distances produce valid finite tours. EXPLICIT gr17
reaches 2,085, the published optimum. Five runs at the same seed are bit-identical on
berlin52, a280, and dsj1000 (without a binding time cap).

### What the evidence does not show

- The separation rests on one large instance. dsj1000 is the only n >= 1000 case, and the edge
  over `lk --n_nearest 10` is 0.71%. The plan's benchmark should add att532 or d1291.
- The comparisons are 5-seed medians without spread statistics. The plan should record the
  spread on the large instance.
- The `improve-lk` variant (or-opt inside `lk` plus a wider `n_nearest`) is untested. If it
  closes the dsj1000 gap at equal time, the catalogue will have two overlapping metaheuristics.
- No instance above n = 1000; the prototype uses a dense matrix.
- The default stop is not measured. The 2000-shake budget is hand-tuned; dsj1000 was still
  improving at 2000, and a280 only beats `gls` at 2000.

## Decision and reasons

**Accepted.** The reviewer changed its verdict from hold to accept after C1 and C2. The
consensus is 3/3 accept: the scout's tree, the prototyper's evidence, and the reviewer's final
check.

- The VNS layer does measurable work. Escalating shakes beat always-double-bridge by 1.48% on
  kroA100, 1.70% on a280 at 2000, and 1.62% / 0.89% on dsj1000. The only reversal is a280 at
  500 shakes.
- GVNS ties `lk` and `gls` up to n = 280 at comparable effort, and beats both on dsj1000 in
  quality and time (18,833,396 in 79 s vs `lk` 18,967,292 in 127-262 s and `gls` 19,582,412
  in 27.7 s). `lk --n_nearest 20` times out on dsj1000.
- The composition control is settled: no pipeline ordering matches GVNS.
- The repo cost is real. Production needs in-place 2-opt and or-opt kernels, KD-tree
  candidates, a `VnsOptions` surface, and the full registration and docs work. The issue's
  "almost zero new algorithmic code" is false.
- The durable niche is large-instance quality and time, plus the canonical VNS teaching value.
  On small and medium instances it duplicates `gls` and `lk`.

The implementation plan is [plans/vns.md](plans/vns.md). The plan must carry the reviewer's
conditions: keep the escalating shake; default `n_nearest` at `MIN_CANDIDATE_K` (16) unless a
5-seed sweep justifies 10; iteration-based stop, no wall-clock break; a minimal option surface;
in-place kernels; KD-tree candidates; `auto_expand_with_nn`; the full registration and
benchmark surface; and the honest large-instance claim.

Separate follow-ups, not part of the `vns` solver: fix the CLI `lk` default (`n_nearest = 3`
from `HeuristicOptions::default()`); fix `lk`'s `--plateau_epochs 0` behavior; record
`improve-lk` as its own candidate.

## Reusable findings

- **VND is not VNS.** A reset-and-escalate loop without shaking is VND. A solver named `vns`
  must shake; otherwise the name is wrong.
- **"Almost zero new algorithmic code" is false at the solver level.** The repo's local
  solvers run to convergence and rebuild their state on every call. A VND needs in-place
  2-opt and or-opt move kernels, not just calls into `two_opt::solve` and `or_opt::solve`.
- **Candidate-list width is a confound.** Comparing a k = 20 prototype against a CLI solver
  that defaults to k = 3 overstates the prototype. Set the sibling to the same width before
  claiming a win (lesson 14).
- **The composition control is necessary.** A pipeline can tell you whether a new loop adds
  anything beyond ordered local-search stages. Here it did not close the gap, which kept the
  candidate alive.
- **The active ingredient needs an ablation.** A metaheuristic loop that contains an existing
  operator must show that the new layer, not the operator, produces the gain.

## Implementation sweep (2026-12-06)

Five seeded runs (seeds 1..5) on the release build, default budget (`epochs = 2000`), through
the CLI's `nn → vns` auto-prefix. Costs are medians; wall time is the median of the same five
runs. This is the width sweep the plan required before freezing `n_nearest`.

| instance | `n_nearest` | median cost | min | max | median wall |
| --- | ---: | ---: | ---: | ---: | ---: |
| kroA100 | 10 | 21,282 | 21,282 | 21,282 | 1.9 s |
| kroA100 | 16 | 21,282 | 21,282 | 21,282 | 3.2 s |
| kroA100 | 20 | 21,282 | 21,282 | 21,282 | 4.0 s |
| a280 | 10 | 2,583 | 2,579 | 2,620 | 6.2 s |
| a280 | 16 | 2,590 | 2,579 | 2,602 | 10.8 s |
| a280 | 20 | 2,579 | 2,579 | 2,579 | 12.9 s |
| dsj1000 | 10 | 18,773,212 | 18,709,398 | 18,834,064 | 39.0 s |
| dsj1000 | 16 | 18,822,472 | 18,749,290 | 18,924,474 | 62.1 s |
| dsj1000 | 20 | 18,807,800 | 18,767,994 | 18,880,416 | 76.6 s |

**Decision:** `n_nearest = 10` is the default. It beats 16 on a280 and dsj1000 and ties it on
kroA100, and it is the fastest width everywhere. Width 20 is 4 cost units better on a280
(0.15%, inside the seed spread of the wider settings) but worse on dsj1000 and 40% slower. The
narrower descent leaves more of the fixed shake budget for shaking, which is why the smaller
neighbourhood wins.

## Tier A (2026-12-06)

`bench-matrix.sh --solver vns`, 12 instances × 5 unseeded runs, 300 s `meta` budget, default
options, auto-expanded `nn → vns`. All 60 runs ok, no timeouts.

| instance | optimum | median | gap | min | max | median wall |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| burma14 | 3,323 | 3,323 | 0.00% | 3,323 | 3,323 | 0.17 s |
| gr17 | 2,085 | 2,085 | 0.00% | 2,085 | 2,085 | 0.18 s |
| ulysses16 | 6,859 | 6,859 | 0.00% | 6,859 | 6,859 | 0.20 s |
| ulysses22 | 7,013 | 7,013 | 0.00% | 7,013 | 7,013 | 0.25 s |
| att48 | 10,628 | 10,628 | 0.00% | 10,628 | 10,628 | 0.80 s |
| berlin52 | 7,542 | 7,542 | 0.00% | 7,542 | 7,542 | 0.80 s |
| eil76 | 538 | 538 | 0.00% | 538 | 538 | 1.27 s |
| kroA100 | 21,282 | 21,282 | 0.00% | 21,282 | 21,282 | 1.81 s |
| gr120 | 6,942 | 6,956 | +0.20% | 6,942 | 6,964 | 2.39 s |
| ch150 | 6,528 | 6,557 | +0.44% | 6,528 | 6,574 | 3.11 s |
| a280 | 2,579 | 2,579 | 0.00% | 2,579 | 2,602 | 6.18 s |
| dsj1000 | 18,659,688 | 18,792,288 | +0.71% | 18,779,536 | 18,947,528 | 36.80 s |

Every instance beats or ties the published `2opt` median. dsj1000 clears both the `lk
--n_nearest 10` median (18,967,292) and the `gls` median (19,582,412).

## Same-machine comparison (2026-12-06)

Five runs per cell on the machine that produced the Tier A rows, default options, `meta`
budget. `lk` used `--n_nearest 10` with seeds 1..5; `gls` is deterministic.

| instance | vns median | `lk` k=10 median | `lk` wall | `gls` median | `gls` wall | vns wall |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| kroA100 | 21,282 | 21,353 | 0.3 s | 21,320 | 0.1 s | 1.8 s |
| a280 | 2,579 | 2,631 | 1.2 s | 2,627 | 0.9 s | 6.2 s |
| dsj1000 | 18,792,288 | 18,967,292 | 163.7 s | 19,582,412 | 27.8 s | 36.8 s |

GVNS is at least as good as both siblings on all three instances and wins outright on dsj1000,
where it is also 4.4× faster than the equal-width `lk`. `gls` is faster on dsj1000 but 4.2%
worse. This supports "matches or beats up to n = 280, quality win on dsj1000", which is the
claim to publish; the prototype's "6% better than `lk`" figure is still barred because it came
from the CLI's `n_nearest = 3`.

## att532 and pipeline controls (2026-12-06)

Five runs each, default options, 300 s cap. att532 is outside Tier A.

| solver | att532 median | min | max | median wall |
| --- | ---: | ---: | ---: | ---: |
| vns | 27,867 | 27,776 | 27,881 | 14.9 s |
| lk k=10 | 27,940 | 27,779 | 28,099 | 24.3 s |
| gls | 28,199 | 28,199 | 28,199 | 6.8 s |
| 2opt | 28,867 | 28,867 | 28,867 | 0.1 s |

Pipeline controls (not gating; they show the solver is not tied to one seed):

| pipeline | a280 median | dsj1000 median |
| --- | ---: | ---: |
| `nn → vns` | 2,581 | 18,770,758 |
| `sfc → vns` | 2,601 | 18,820,336 |
| `insertion → vns` | 2,589 | 18,924,668 |

The `nn` seed is the best on both, which is why it stays the CLI auto-prefix.

## Review trail

- **Scout (Gemini 4 Hydrogen).** Recommended `prototype` for `gvns-vnd-kshake`. Distinguished
  VND from VNS, corrected the "nested neighborhoods" wording, checked the local-search
  primitives and the pipeline, and built the research tree. Cited lessons 1, 5, 7, 8, 9, 10,
  11, 12, 14, 15, and 16.
- **Prototyper (DeepSeek V4 Pro).** Built and ran the GVNS, measured the static pipeline and
  VND-only controls, checked degenerates and determinism, and recommended `accept`. The
  evidence is in `/tmp/opencode/research/vns/`.
- **Reviewer (Opus 5.5).** `hold`, then `accept` after C1 and C2. Confirmed the prototype's
  math and the static-pipeline win, settled the composition control in the candidate's favor,
  found the `n_nearest = 3` CLI default, and asked for the two controls. The C1 ablation
  overturned its earlier prediction that the k = 1..3 shakes were inert. Cited lessons 1, 5,
  9, 10, 12, 14, 15, and 16.
- **Consensus.** 3/3 accept. No adjudicator.
- **Issue.** Commented with the final evidence and closed as completed on 2026-12-05.

## References

- Mladenović & Hansen, *Variable neighborhood search*, Computers & Operations Research
  24(11):1097-1100, 1997. [DOI](https://doi.org/10.1016/S0305-0548(97)00031-2)
- Hansen & Mladenović, *Variable neighborhood search: Principles and applications*, European
  Journal of Operational Research 130(3):449-467, 2001.
  [DOI](https://doi.org/10.1016/S0377-2217(00)00100-4)
- Hansen, Mladenović, Brimberg & Moreno Pérez, *Variable Neighborhood Search*, in Handbook of
  Metaheuristics, 2019.
