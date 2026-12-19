# Chained-LK / Chained Lin-Kernighan

Issue: [#978](https://github.com/timgluz/teeline/issues/978). Status: declined.

## What was proposed

Martin, Otto and Felten's Large-Step Markov Chains (1991, 1992) couple Lin-Kernighan local
search with non-sequential double-bridge kicks and Metropolis or threshold acceptance over the
local-optima Markov chain. The issue proposed a `chained-lk` solver as the breakthrough that
cracked large TSPLIB instances to within 0.1% of optimality before LKH.

Teeline already ships the zero-temperature form as `lk`: nearest-neighbour seed, `lk_pass`,
uniform `double_bridge`, and strict-better acceptance. `ils-double-bridge` was declined for
that reason on 2026-12-05 (lesson 15), and `improve-lk` tracks the structural defects in
`lk_pass`. The open question was whether the missing mechanisms, Markov-chain acceptance and
localized or bounded kicks, add quality over `lk`, `vns`, and `gls` and justify a separate
`Solvers` variant instead of options inside `lk`.

## Acceptance bar

Written by the scout before the prototype, calibrated to the `meta` family and the direct
`lk` sibling (lessons 8, 14, 15, 16, 21, 23, 24, 30, 33).

- **Baselines:** equal per-instance wall cap and matched `n_nearest = 10`, `max_depth = 5`;
  `lk --n_nearest 10` as sibling; `T = 0` bounded-kick and `T = 0` uniform-kick null controls
  at identical `lk_pass`, width, and wall; `vns`, `gls`, and `eax` as category peers.
- **Instances:** `berlin52` (7,542), `kroA100` (21,282), `a280` (2,579), `dsj1000`
  (18,660,188), `gr120` (6,942), and `ch150` (6,528), plus degenerates (`n = 0..7`,
  duplicates, collinear points, all-zero `EXPLICIT`, huge sparse city IDs, invalid
  `init_tour`).
- **Quality:** 5-seed medians at equal wall: tie `berlin52` and tie or beat `kroA100`;
  strictly beat `T = 0` controls on at least 2 of 3 unsaturated instances (`a280`,
  `dsj1000`, `gr120` or `ch150`); match or beat `vns` on `dsj1000` (`<= 18,792,288`).
- **Runtime and determinism:** 300 s family ceiling; target equal-wall caps of 1 s, 2 s, 6 s,
  and 40 s on `berlin52`, `kroA100`, `a280`, and `dsj1000`; hard per-run shell timeouts; a
  deterministic iteration or epoch stop in production; bit-identical fixed-seed tours, valid
  Hamiltonian cycles, finite costs.
- **Falsifiers:** Metropolis acceptance fails to beat `T = 0` on 2 of 3 unsaturated
  instances; bounded or localized kicks fail to beat uniform `double_bridge` on 2 of 3; gains
  vanish under an `improve-lk` control; a timeout, loss to `gls` or `vns` on `dsj1000`, or
  non-determinism.

## Research tree

Root `R0`: does LSMC or Chained Lin-Kernighan add measurable quality over `lk` and `vns` via
Markov-chain acceptance or localized kicks, and warrant a distinct `Solvers` variant rather
than `lk` options?

| id | parent | hypothesis | approach | cheapest falsifier | status | evidence |
| --- | --- | --- | --- | --- | --- | --- |
| `B1` (`clk-zero-temp`) | `R0` | Zero-temperature Chained-LK fills a missing canonical slot. | Uniform `double_bridge` plus `lk_pass` plus strict-better acceptance. | Diff against `src/tsp/lin_kernighan.rs` and `ils-double-bridge.md`. | `analytical-prune` | Already shipped as `lk`, already declined as `ils-double-bridge` (lesson 15). |
| `B2` (`lsmc-metropolis`) | `R0` | Separate chain state `s` with Metropolis acceptance and a bounded kick escapes basins where `T = 0` `lk` stalls. | Shipped `lk_pass`, chain state `s`, Metropolis acceptance, bounded kick with `added_weight <= 10 * avg_edge`. | 5-seed equal-epoch comparison against `T = 0` bounded and uniform controls (wall differed by arm; no enforced wall cap). | `prototype-prune` | Bounded kick lost to uniform double-bridge 6/6 at `T = 0`; full B2 cleared the uniform null on only 1 of 4 unsaturated instances and lost `dsj1000` to `vns` and `gls`. |
| `B3` (`clk-acr-localized-dlb`) | `R0` | Applegate, Cook and Rohe's localized random-walk kicks plus DLBs and a fixed `lk_pass` orientation drive Chained-LK quality. | Fix the Regime A orientation bug, add neighborhood-scoped DLBs, use a candidate-graph random-walk kick. | Check whether B3 can justify a new solver once B2 removed Markov acceptance as the differentiator. | `analytical-prune` | The orientation fix and DLBs belong to `improve-lk`; a `T = 0` kick-sampling change belongs inside `lk` (lessons 15, 16, 18, 23). B2's bounded kick lost 6/6 at Teeline's instance scale. |
| `B4` (`lsmc-3opt`) | `R0` | First-improvement 3-opt LSMC clears the bar without LK chains. | 3-opt plus bounded kick plus Metropolis acceptance. | Literature hierarchy and `three_opt` timeout on `dsj1000`. | `analytical-prune` | Martin, Otto and Felten replaced 3-opt with LK as faster and stronger; `vns` dominates this ground. |

The prototype tested `(T > 0, bounded kick)` against `(T = 0, bounded kick)` and
`(T = 0, uniform kick)`, leaving `(T > 0, uniform kick)` unmeasured. That missing cell is a
revisit condition, not a `hold` (lesson 32).

## Evidence

### Method

- Throwaway Rust crate under `/tmp/opencode/research/chained-lk/`, depending on the repo
  `teeline` crate only for TSPLIB parsing and distance semantics. Repo HEAD `7f470604`. No
  production code and no repo edits.
- Evidence bundle: <https://static.tspsolver.com/evidences/chained-lk/INDEX.md> with
  `INDEX.md`, `manifest.json`, source, logs, and degenerate fixtures.
- The prototype reimplements the candidate list, the shipped Regime A `lk_pass` line for
  line, uniform and bounded `double_bridge`, and three arms at width 10, depth 5, with equal
  per-instance epoch budgets:
  - `b2`: Metropolis acceptance with `T = temp_scale * avg_edge` and bounded kick.
  - `null-accept`: `T = 0` strict acceptance with bounded kick.
  - `null-all`: `T = 0` strict acceptance with uniform `double_bridge`, equivalent to `lk`
    with the plateau early stop disabled.
- Fidelity check: the reimplemented `lk_pass` matched the shipped `lin_kernighan::solve` at
  every checkpoint (`berlin52` epochs 0/10/100 gave 8,086/7,688/7,542; `dsj1000` epochs 20
  gave 21,265,106) at matched wall time.
- Every run used an explicit `timeout`; the 108-row matrix completed with exit 0 under the
  hard timeouts. The primary temperature was fixed at `T = 1.0 * avg_edge`, not selected from
  the sweep.
- **Budget limitation.** The written bar specified enforced equal per-seed wall caps. The
  prototype used fixed epoch budgets instead (500/500/2000/2000/2000/600 on
  `berlin52`/`kroA100`/`a280`/`gr120`/`ch150`/`dsj1000`) inside the hard timeouts, and the
  arms did different work per epoch. Recorded wall times differ by arm, especially on
  `dsj1000`: `null-all` mean 34.7 s (range 27.5 to 40.5 s) versus `b2` 18.5 s (16.9 to
  20.1 s) and `null-accept` 17.0 s (15.8 to 18.8 s); on `a280`, `null-all` averaged 2.27 s
  versus about 1.36 s for `b2` and `null-accept`. The comparison below is therefore an equal
  epoch-budget comparison, not an enforced equal-wall comparison. Conclusions that depend on
  equal wall are weakened accordingly, and the equal-wall revisit gate remains unmeasured.

### Results

Primary arms, 5-seed medians (seeds 1 to 5; equal epoch budget, not equal wall):

| instance | opt | b2 (`T=1.0`) | null-accept (`T=0`, bounded) | null-all (`T=0`, uniform) |
| --- | ---: | ---: | ---: | ---: |
| `berlin52` | 7,542 | 7,542 | 7,596 | 7,542 |
| `kroA100` | 21,282 | 21,353 | 21,569 | 21,353 |
| `a280` | 2,579 | 2,613 | 2,684 | 2,631 |
| `gr120` | 6,942 | 6,970 | 7,017 | 6,964 |
| `ch150` | 6,528 | 6,566 | 6,562 | 6,556 |
| `dsj1000` | 18,660,188 | 19,908,324 | 19,823,354 | 19,439,894 |

Temperature sweep, 3-seed medians (seeds 1 to 3), `b2` arm only, robustness check and not a
best-of selection:

| instance | b2 `T=0.3` | b2 `T=0.6` |
| --- | ---: | ---: |
| `a280` | 2,664 | 2,606 |
| `gr120` | 6,969 | 6,967 |
| `dsj1000` | 19,728,392 | 20,153,612 |

Recorded same-machine peers from `docs/research-notes/vns.md`: `lk --n_nearest 10` gets
`kroA100` 21,353, `a280` 2,631, `dsj1000` 18,967,292 in 163.7 s; `vns` gets `dsj1000`
18,792,288 in 36.8 s; `gls` gets `dsj1000` 19,582,412; `eax` reaches 18,660,188 in 30.2 s.

### Falsifier checks

All comparisons below use the fixed per-instance epoch budgets rather than enforced equal
wall caps (see the budget limitation in Method).

1. **Metropolis acceptance versus `T = 0` on the same bounded kick.** At primary `T = avg_edge`
   over 5 seeds, `b2` beats `null-accept` on `berlin52`, `kroA100`, `a280`, and `gr120`, and
   loses on `ch150` and `dsj1000`. A colder `T = 0.3 * avg_edge` over 3 seeds flips `dsj1000`
   to a marginal win (19,728,392 versus 19,823,354). Acceptance is real but marginal and
   cannot recover the bounded-kick loss.
2. **Bounded kick versus uniform kick at `T = 0`.** `null-accept` loses to `null-all` on all
   6 instances (`dsj1000` by 1.97%). Falsifier 2 is confirmed.
3. **Full B2 versus the uniform `T = 0` null.** At fixed primary `T`, B2 beats `null-all` on
   only `a280` (2,613 versus 2,631) and loses `dsj1000` (19,908,324 versus 19,439,894),
   `gr120`, and `ch150`. Best-of-sweep 3-seed changes only margins, remaining 1 of 4.
4. **Absolute bar.** B2 ties `berlin52` but misses `kroA100` (21,353 versus 21,282) and fails
   `vns` and `gls` on `dsj1000`. No timeouts; deterministic.

### Degenerates and determinism

`n = 0` and `n = 1` are rejected at distance-matrix build; `n = 2..7` produce valid tours.
Duplicate coordinates, collinear points, all-zero `EXPLICIT`, and huge sparse IDs produce
valid finite tours. The prototype has no `init_tour` path, so that guard was not exercised.
Three repeated runs each of `(a280, b2, seed 2)` and `(dsj1000, null-all, seed 1)` produced
bit-identical tours and costs.

### Independent verification

The evidence verifier returned `reproduced`. All manifest hashes matched, all 108 raw log rows
agreed one-to-one with the TSV, and the decisive rows reran exactly: `a280` `null-all` 2,631
versus `b2` `T=0.6` 2,606 (3-seed sweep), and `dsj1000` `null-all` 19,439,894 versus `b2`
`T=0.3` 19,728,392 (3-seed sweep).
Determinism checks were bit-identical. An initial summary discrepancy labeled the 3-seed sweep
as 5-seed; the bundle was corrected and rechecked. The bundle is locally replayable but relies
on unhashed local instances and abbreviated appended commands.

## Decision and reasons

**Declined** (3 of 3: scout, prototyper, reviewer). No adjudication was needed. Candidate row
state is `declined`.

1. B2 failed the measured equal-epoch comparison (not an enforced equal-wall test; see
   Method). The bounded kick lost to uniform `double_bridge` 6 of 6 at `T = 0`, and full B2
   beat the uniform null on only 1 of 4 unsaturated instances while losing `dsj1000` to both
   `vns` and `gls` at the tested budgets (lessons 1, 7, 23, 25). Because the arms' wall times
   differ, these numbers do not prove an equal-wall loss; the equal-wall comparison remains an
   open measurement in the revisit gate.
2. B1 and B4 are analytically pruned. Zero-temperature Chained-LK already ships as `lk`, and
   3-opt LSMC is dominated by LK-LSMC and `vns`.
3. B3 cannot justify a new `Solvers` variant. Without Markov acceptance as the differentiator,
   it is the `improve-lk` orientation fix and DLBs plus a different `T = 0` kick sampler, which
   belongs inside `lk` (lessons 15, 16, 18, 23).
4. The reviewer noted the untested `(T > 0, uniform double_bridge)` cell and the absent
   `improve-lk` control. Neither changes the decline: the acceptance-rule change could be
   about ten lines inside `lk`, `dsj1000` is throughput-limited without don't-look bits, and
   no `hold` is used for missing internal measurements (lessons 16, 32).

## Educational and novelty review

The education reviewer returned advisory `decline`, explainer verdict `no-explainer`, and
novelty verdict `derivative` relative to Teeline's shipped catalogue.

- **Learning objective:** how local descent collapses a tour landscape into a Markov chain
  over local optima, so low-temperature Metropolis acceptance can cross barriers between
  basins rather than accepting single bad swaps.
- **Misconception corrected:** Metropolis acceptance only works at high temperature over raw
  moves, and an iterated search must always kick from `best`.
- **Aha:** a non-sequential 4-opt kick plus low-temperature acceptance walks between local
  optima while tracking `best` separately.
- **Shipped comparison:** `lk.tsx` already teaches LK chains and the double-bridge ILS loop;
  `sa.tsx` already teaches Metropolis acceptance; `gls.tsx` and `stochastic-hill.tsx` teach
  escaping local optima. Only the composition is new, and the bounded-kick variant that
  distinguished it lost 6 of 6. The literature lineage also moved away from MOF's Metropolis
  acceptance and bounded kick toward Johnson-McGeoch's `T = 0` ILK and Applegate-Cook-Rohe's
  Chained-LK in `linkern`, then LKH-3 and EAX.
- **Explainer decision:** no standalone explainer while the solver is declined. If
  `improve-lk` later proves an LSMC acceptance option in `lk`, teach it as a small acceptance
  toggle inside `lk.tsx`, not a new page.

## Reusable findings

- `lk` already implements the `T = 0` double-bridge ILS loop; a separate `chained_lk` variant
  would duplicate its candidate list, `double_bridge`, seeding, registration, and docs.
- Bounded double-bridge kicks (`added_weight <= k * avg_edge`) lost to uniform kicks on every
  tested instance at `n <= 1000`. Uniform `double_bridge` remains the stronger perturbation at
  Teeline's benchmark scale.
- Metropolis acceptance over local optima gave a small win within the bounded-kick arm on 4 of
  6 instances but was not tested with the uniform kick.
- The 40 s `dsj1000` result is limited by `lk_pass` throughput: without DLBs, the full-tour
  passes cannot run enough kicks. That gap belongs to `improve-lk`.

## Review trail

- **Scout:** recommended `prototype` for B2, then after B2 failed recommended `decline` with
  B3 pruned to `improve-lk`.
- **Prototyper:** B2 `prototype-fails`, recommended `declined`.
- **Evidence verifier:** `reproduced` after the summary seed-count label was repaired.
- **Reviewer:** `decline`; findings on the missing `(T > 0, uniform kick)` cell, absent
  `improve-lk` control, temperature scaling documentation, and bundle provenance.
- **Education reviewer (Gemini Hydrogen):** advisory `decline`, `no-explainer`, `derivative`.
- **Consensus:** `decline` (3 of 3). No adjudication.
- **Issue:** [#978](https://github.com/timgluz/teeline/issues/978).

## Revisit condition

Reopen `chained-lk` only if both of the following hold. Otherwise keep it declined and pursue
the work under `improve-lk` and `lk` options.

1. On an `improve-lk`-repaired `lk_pass` (orientation fix, both orientations, or-opt, DLBs),
   `(T > 0, uniform double_bridge)` with a stated temperature scaling and fixed parameters
   (no best-of-sweep selection) beats both `T = 0` improved `lk` and `vns` on `dsj1000` under
   enforced equal per-seed wall caps with recorded runtimes on at least 3 of 4 core instances
   `{berlin52, kroA100, a280, dsj1000}`.
2. The gain requires Markov-chain state or a schedule that cannot be expressed cleanly as an
   `lk` option.

Otherwise, add the measured acceptance-mode experiment as an `lk` option inside `improve-lk`.
