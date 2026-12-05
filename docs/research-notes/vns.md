# Variable Neighborhood Search

Issue: [#842](https://github.com/timgluz/teeline/issues/842). Status: on hold.

On hold 2026-12-05. The GVNS prototype clears the static-pipeline bar and is competitive
with `lk` and `gls`, but two controls are needed before deciding whether the gain is the VNS
layer or a wider `lk`.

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
| `gvns-vnd-kshake` | `vns-double-bridge` | GVNS over a candidate-list 2-opt and or-opt VND beats the static pipeline and is competitive with `lk` and `gls`. | `promising` (prototype passed the static bar) | Prototype below: 4/5 against the static pipeline, 3/5 against `3opt` with a tie and a timeout, 3/5 against the `lk` bar, 4/5 against or tied with `gls`. |
| `svns` | `gvns-vnd-kshake` | Skewed acceptance prevents the search from stalling in one valley. | `analytical-prune` (deferred by pruning rule 3) | Adds an `alpha` knob and edge-distance tracking before the simpler strict-better GVNS is proven. Not tested. |
| `shake-ablation` | `gvns-vnd-kshake` | The escalating k = 1..3 reversal shakes matter, not just the double-bridge at k_max. | `unexplored` (hold) | The k = 1..3 shakes are single 2-opt reversals that the VND can often undo, so the loop may reduce to always-double-bridge. The ablation is running. |
| `improve-lk` | root | The gain belongs in `lk`: add or-opt to its local search and widen the default `n_nearest`. | `unexplored` (hold) | `lk` at `n_nearest = 10` reaches kroA100 21,353, a280 2,631, and dsj1000 18.90 to 19.29M, close to GVNS. The equal-width control is running. |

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

### The reviewer's confounds

The reviewer returned `hold` and found two issues.

1. **The `lk` comparison used a weaker default.** The CLI `lk` path takes `n_nearest = 3` from
   `HeuristicOptions::default()`, while `LKOptions::default()` uses 5 and the GVNS uses 20.
   With `lk --n_nearest 10`, `lk` reaches kroA100 21,353, a280 2,631, and dsj1000 18.90 to
   19.29M. The "GVNS beats `lk`" claim is partly a wider candidate list.
2. **The escalating shakes may be inert.** The k = 1..3 shakes are single 2-opt reversals that
   the VND can often undo, so the loop may be a double-bridge ILS over a 2-opt and or-opt VND.
   That is `lk`'s loop with a different local search, which belongs in `lk` (lessons 15 and 16).

The reviewer also settled the composition question in the candidate's favor. No pipeline
ordering (`nn,lk,or_opt`, `nn,or_opt,lk`, `nn,2opt,or_opt,lk`) matches GVNS on kroA100, a280,
and dsj1000. Repeating `2opt,or_opt` converges after two rounds to about the VND-only result.
The or-opt benefit must sit inside the kick loop, which a pipeline cannot do. So the remaining
question is `lk` versus a new solver, not pipeline versus solver.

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

- Whether escalating shakes beat always-double-bridge over the same VND.
- Whether GVNS beats `lk` at equal candidate width (k = 10 or 20) and equal wall time.
- A default stopping rule. The 2000-shake budget is hand-tuned; dsj1000 is still improving at
  2000, and a280 only beats `gls` at 2000.
- Clean, uncontended runtimes for `lk --n_nearest 10` on dsj1000. The reviewer's runs were
  under parallel load.
- Per-seed iteration counts, so it is not clear whether the time cap bound on any run.
- Any instance above n = 1000; the prototype uses a dense matrix.

## Decision and reasons

**On hold.** The scout's candidate state was hold, the prototyper recommended accept, and the
reviewer returned hold. The majority is hold.

- The quality gain is real and is not a pipeline composition. The static pipeline is beaten on
  4 of 5 key instances, and no `lk`/or-opt ordering closes the gap.
- The evidence does not yet show that the VNS layer is the active ingredient. If the
  escalating shakes are undone by the VND, the solver is a double-bridge ILS over a 2-opt and
  or-opt VND, which is an `lk` variant.
- The `lk` comparison is confounded by the CLI default candidate width. At `n_nearest = 10`,
  `lk` is close to GVNS on kroA100 and a280 and within the dsj1000 spread.
- The repo cost is not "almost zero". Production needs in-place 2-opt and or-opt kernels,
  KD-tree candidates, a new `VnsOptions` surface, and the full registration and docs work.

Unblock condition: run the two controls, then decide.

1. **Shake ablation.** Always double-bridge versus the escalating k = 1..3 reversals, same VND,
   seeds, budgets, and caps, 5 seeds at 500 and 2000 on kroA100, a280, and dsj1000. If
   escalating beats always-double-bridge by at least 0.3% median on dsj1000 and a280, the VNS
   layer is doing measurable work. If the difference is within seed noise, reject the separate
   solver.
2. **Equal-width `lk`.** `lk --n_nearest 10` and `20` on a280 and dsj1000, 5 seeds, sequential
   wall times on an idle machine. If GVNS still wins clearly at comparable width and time, the
   runtime and quality case stands. If not, the gain belongs to `lk` tuning.

If the controls favor `lk`, the follow-up is an `lk` improvement: add or-opt to its local
search and widen the default `n_nearest`, with its own benchmark bar. If they favor GVNS, the
candidate becomes `accepted` and gets an implementation plan.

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

## Review trail

- **Scout (Gemini 4 Hydrogen).** Recommended `prototype` for `gvns-vnd-kshake`. Distinguished
  VND from VNS, corrected the "nested neighborhoods" wording, checked the local-search
  primitives and the pipeline, and built the research tree. Cited lessons 1, 5, 7, 8, 9, 10,
  11, 12, 14, 15, and 16.
- **Prototyper (DeepSeek V4 Pro).** Built and ran the GVNS, measured the static pipeline and
  VND-only controls, checked degenerates and determinism, and recommended `accept`. The
  evidence is in `/tmp/opencode/research/vns/`.
- **Reviewer (Opus 5.5).** `hold`. Confirmed the prototype's math and the static-pipeline win,
  settled the composition control in the candidate's favor, then found the `n_nearest = 3`
  CLI default and the missing shake ablation. Asked for the two controls above. Cited lessons
  1, 5, 9, 10, 12, 14, 15, and 16.
- **Consensus.** Scout hold, prototyper accept, reviewer hold. Majority hold (2/3). No
  adjudicator.
- **Issue.** Commented with the hold reasoning on 2026-12-05. Left open for the two controls.

## References

- Mladenović & Hansen, *Variable neighborhood search*, Computers & Operations Research
  24(11):1097-1100, 1997. [DOI](https://doi.org/10.1016/S0305-0548(97)00031-2)
- Hansen & Mladenović, *Variable neighborhood search: Principles and applications*, European
  Journal of Operational Research 130(3):449-467, 2001.
  [DOI](https://doi.org/10.1016/S0377-2217(00)00272-1)
- Hansen, Mladenović, Brimberg & Moreno Pérez, *Variable Neighborhood Search*, in Handbook of
  Metaheuristics, 2019.
