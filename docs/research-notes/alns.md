# Adaptive Large Neighborhood Search (ALNS)

Issue: [#974](https://github.com/timgluz/teeline/issues/974). Status: declined (2026-12-19).
Candidate row: `alns`, state `declined`. Record PR:
[#984](https://github.com/timgluz/teeline/pull/984).

## What was proposed

Issue #974 ("Iterated Greedy / Adaptive Large Neighborhood Search (`alns`)", family `meta`)
proposes adding ALNS (Ropke and Pisinger 2006) as a `meta` solver that maintains a portfolio
of destroy operators (random removal, worst-edge removal, Shaw/relatedness cluster removal,
contiguous string removal) and repair operators (greedy insertion, regret-2 and regret-3
insertion), selecting operator pairs dynamically via roulette-wheel reward tracking.

Prior research records (`docs/research-notes/candidate-scan-2026-12.md`,
`docs/research-notes/sisr-tsp.md`, and `docs/research-notes/plans/sisr-tsp.md` section 6)
analytically pruned ALNS as branch `B4` under scope and lesson 10, with an explicit revisit
condition: revisit as a separate candidate once `B1` or `B2` establishes the ruin-and-recreate
family. `B1` has now shipped as `ruin_recreate` ([#927](https://github.com/timgluz/teeline/pull/927),
`ff274060`), so revisiting ALNS satisfies the revisit condition.

At the same time, inspecting `src/tsp/ruin_recreate.rs` and `docs/algorithms/ruin-recreate.md`
shows that single-operator Iterated Greedy (Schrimpf et al. 2000; Ruiz and Stützle 2007)
already ships as `ruin_recreate`: one contiguous string removal, shuffled cheapest insertion
(with 1% blink), and scale-normalized simulated annealing acceptance. Under lessons 15 and 34,
pure Iterated Greedy must not be duplicated; only the multi-operator ALNS portfolio,
edge-level regret-k repair, and adaptive roulette-wheel mechanisms can justify a new solver
variant or an upgrade to `ruin_recreate`.

## Question

Does single-route Adaptive Large Neighborhood Search (combining random, worst-edge,
Shaw/relatedness, and string destroy operators with global greedy, regret-2, and regret-3
repair operators under adaptive roulette-wheel weights and SA acceptance, without internal
local-search polish) beat shipped `ruin_recreate`, the `or_opt`/`popmusic` floor, and its own
non-adaptive, greedy-only, and single-operator ablations enough to justify a separate `meta`
`Solvers` variant rather than an enhancement inside `ruin_recreate`?

## Acceptance bar

Written before any prototype, calibrated to the `meta` category and the direct sibling
`ruin_recreate` (lessons 8, 14, 15, 16, 21, 23, 24, 25, 30, 33, 34, 36).

### Baselines

Published Tier A medians below are context only (from `bench/runs/tier-a.jsonl`,
`bench/solvers.json`, and `docs/research-notes/sisr-tsp.md`). Because `or_opt` was
rebaselined in #935 (`823688ed`) and `ruin_recreate` ships at fixed `epochs = 300,000`
(about 33 s on `dsj1000`), same-machine equal-cap reruns define the pass/fail gate (lessons 14,
33).

**Floor (pass/fail):**

| solver | berlin52 | kroA100 | a280 | dsj1000 |
| --- | ---: | ---: | ---: | ---: |
| `popmusic` (Tier A) | 8,098 (+7.37%, 0.036 s) | 23,498 (+10.41%, 0.069 s) | 3,064 (+18.81%, 0.151 s) | 23,391,160 (+25.35%, 0.500 s) |
| `or_opt` (#935 cand-list) | 8,098 (+7.37%) | 23,131 (+8.69%) | 2,843 (+10.24%) | 20,921,296 (+12.12%, ~1.04 s) |

**Direct sibling comparator (must beat to justify a new `Solvers` variant; lessons 15, 16):**

| solver | berlin52 | kroA100 | a280 | dsj1000 |
| --- | ---: | ---: | ---: | ---: |
| `ruin_recreate` (post-merge `ff274060`) | 7,542 (0.00%) | 21,853 (+2.68%) | 2,700 (+4.69%) | 20,143,798 (+7.95%) |
| `ruin_recreate` (preview `tier-a.jsonl`) | 7,542 (0.00%, 1.19 s) | 21,609 (+1.54%, 2.21 s) | 2,696 (+4.54%, 6.78 s) | 19,883,792 (+6.56%, 33.07 s) |

**Non-ruin context and category ceiling (reporting only; lesson 24):**

| solver | berlin52 | kroA100 | a280 | dsj1000 |
| --- | ---: | ---: | ---: | ---: |
| `sa` (context) | 8,183 (+8.50%) | 24,269 (+14.04%) | 3,444 (+33.54%) | 50,002,124 (+167.96%) |
| `2opt` post-#852 (context) | 7,842 (+3.98%) | 21,946 (+3.12%) | 2,756 (+6.86%) | 20,529,572 (+10.02%) |
| `gls` (ceiling) | 7,542 (0.00%) | 21,320 (+0.18%) | 2,627 (+1.86%) | 19,582,412 (+4.94%) |
| `vns` (ceiling) | 7,542 (0.00%) | 21,282 (0.00%) | 2,579 (0.00%) | 18,792,288 (+0.71%) |
| `eax` (ceiling) | 7,542 (0.00%) | 21,282 (0.00%) | 2,579 (0.00%) | 18,660,188 (0.00%) |

Note on category calibration (lesson 21): `meta` includes weak teaching solvers (`cs`, `ga`,
`sa`, `popmusic`), so ALNS does not need to match `vns` or `eax` to pass. However, because
`ruin_recreate` already occupies the teaching-tier ruin-and-recreate slot and clears the
`or_opt`/`popmusic` floor 4/4, ALNS cannot justify a second `Solvers` variant merely by
clearing `sa` or `or_opt`.

### Instances

- **Four core Tier A instances:** `berlin52` (opt 7,542, `EUC_2D`), `kroA100` (opt 21,282,
  `EUC_2D`), `a280` (opt 2,579, `EUC_2D`), `dsj1000` (opt 18,660,188, `CEIL_2D`, strongly
  clustered, ideal for testing Shaw relatedness versus contiguous string removal).
- **Structure/metric checks (secondary reporting):** `ch150` (opt 6,528, `EUC_2D`, relatively
  uniform distribution) and `gr120` (opt 6,942, `EXPLICIT` `LOWER_DIAG_ROW`, verifies
  non-coordinate `DistanceSource` without KD-tree assumptions; lesson 5).
- **Degenerate cases (hard validity check; lessons 4, 7):** `n = 0..7`, duplicate
  coordinates, collinear points, all-zero `EXPLICIT` matrix, and invalid `init_tour`.

### Equal-budget rule, runtime, and hard timeouts

- **Family budget ceiling (`bench/budgets.json`):** `meta` = `300 s`.
- **Equal per-seed wall caps (matching `sisr-tsp.md`):** `1.0 s` `berlin52`, `2.0 s` `kroA100`,
  `6.0 s` `a280`, `30.0 s` `dsj1000` (and `5.0 s` on `ch150`/`gr120` if run).
- **Enforced in-runner cap (lesson 33):** unlike a calibration target, the prototype runner
  must enforce the per-seed wall cap in-process (checked at iteration boundaries) for all
  candidate, ablation, and wall-capped `ruin_recreate` arms, logging both actual wall time and
  completed iterations for every row. Also run a time-matched `dsj1000` diagnostic around `1 s`
  matching `or_opt` (`~1.04 s`) so fast-convergence fairness is visible.
- **Hard shell timeouts (lesson 30):** `timeout 10s` for `berlin52` and `kroA100`,
  `timeout 20s` for `a280` (`ch150`, `gr120`), `timeout 60s` for `dsj1000`. Log the exact
  command, wall time, and exit status for every run; report an expired run as `timeout`, never
  as a skip (lesson 27).
- **Production stop rule (lesson 7):** any shipped solver must stop on a deterministic
  iteration (`epochs`) cap, not a wall-clock deadline.

### Quality gate and mandatory ablations

All primary comparisons use **five-seed medians** (seeds `1..=5`, same seed set and sample size
labeled on every row; lesson 36) without internal 2-opt, Or-opt, or LK local search:

1. **Floor pass:** beat same-machine `or_opt` and `popmusic` on at least 3 of 4 core
   instances (expected 4/4) at the equal per-seed cap.
2. **Sibling pass:** tie or beat `berlin52` (`<= 7,542`) and strictly beat same-machine
   wall-capped `ruin_recreate` on at least 2 of 3 unsaturated core instances (`kroA100`,
   `a280`, `dsj1000`) with at least a 0.5% margin on two instances (or >= 1.0% on `dsj1000`)
   and no regression worse than `ruin_recreate` on the third.
3. **Mandatory null controls and ablations (lessons 23, 25, 34, 35):**
   - **`A1` (No-adaptivity / Uniform LNS control, `rho = 0`):** identical 4 destroy and 3
     repair operators selected uniformly at random with fixed weights `1.0`. ALNS must beat
     `A1` on at least 2 of 3 unsaturated core instances (`kroA100`, `a280`, `dsj1000`) at equal
     wall to prove adaptive roulette weights do work (testing Turkeš et al. 2021's 0.14%
     meta-analysis finding).
   - **`A2` (Greedy-only repair control, no regret-k):** identical 4 destroy operators and
     adaptive weights, but repair restricted to global greedy insertion only. ALNS must beat
     `A2` on at least 2 of 3 unsaturated core instances at equal wall to prove edge-level
     regret-k contributes real quality in single-route TSP.
   - **`A3` (Single-operator control, `string + regret-2` and dominant pair):** compare ALNS
     against `D4 (string) + R2 (regret-2)` (and whichever single `(D, R)` pair receives the
     highest weight share if any operator dominates). If one fixed pair matches or beats the
     portfolio, the win belongs inside `ruin_recreate` rather than a new ALNS solver (lesson
     16).
   - **`A4` (Pipeline-polish diagnostic, reporting only):** `pipeline(ALNS, 2opt)` versus
     `pipeline(ruin_recreate, 2opt)` and `pipeline(nn, 2opt)` to check whether ALNS gains
     survive uncrossing (lessons 10, 23).
4. **Pre-declared fixed parameters (lesson 23):** all operator, weight-update, destruction-size,
   and SA temperature parameters are fixed before running the gate; no best-of-sweep selection.

### Determinism

- Fixed-epoch runs with `--seed 7` repeated twice on all four core instances must produce
  **bit-identical** tour sequences, finite costs, no `NaN`, and valid Hamiltonian cycles
  (lesson 7).

### Falsifiers

1. ALNS fails to beat `or_opt` and `popmusic` on at least 3 of 4 core instances, or fails to
   beat same-machine `ruin_recreate` on at least 2 of 3 unsaturated core instances (`kroA100`,
   `a280`, `dsj1000`) at equal wall.
2. Non-adaptive uniform LNS (`A1`, `rho = 0`) matches or beats adaptive ALNS on at least 2 of 3
   unsaturated core instances (adaptive roulette weights are a no-op).
3. Greedy-only repair (`A2`, no regret-k) matches or beats full ALNS on at least 2 of 3
   unsaturated core instances (regret-k over single-cycle edges does not pay for its extra
   cost).
4. A single `(destroy, repair)` pair (`A3`, such as `string + regret-2`) matches or beats the
   full multi-operator portfolio on at least 2 of 3 unsaturated core instances (portfolio is
   overhead; any gain belongs in `ruin_recreate`, lesson 16).
5. Any core run hits the hard shell timeout, fixed-epoch seeded runs fail bit-identical
   determinism, or degenerate cases fail or emit `NaN` / invalid tours.

## Research tree

Root `R0`: Can single-route ALNS (or Iterated Greedy) earn a separate `meta` `Solvers` variant
over shipped `ruin_recreate` via multi-operator destroy/repair portfolios, edge-level
regret-k insertion, and adaptive roulette weights without internal local search?

| id / parent | hypothesis | approach | expected quality (with source) | cost | cheapest falsifier | status | evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `B1` / `R0` (`iterated-greedy`) | Classical Iterated Greedy (Ruiz and Stützle 2007) adds a missing canonical ruin-and-recreate solver. | Single destroy rule (contiguous string or random subset) plus greedy insertion and SA acceptance. | Matches `ruin_recreate` (`kroA100` +2.68%, `a280` +4.69%, `dsj1000` +7.95%) if string-based, or loses 4/4 (`B1-rand` in `sisr-tsp.md`) if random. | Zero new capability; duplicates `ruin_recreate`. | Diff Issue #974 IG framing against `src/tsp/ruin_recreate.rs` and `docs/algorithms/ruin-recreate.md`. | `analytical-prune` | Already shipped as `ruin_recreate`, which explicitly cites Schrimpf et al. (2000) and Ruiz and Stützle (2007) (lessons 15, 34). |
| `B2` / `R0` (`alns-canonical`) | Canonical Ropke and Pisinger (2006) single-route ALNS with 4 destroy ops, 3 repair ops (greedy, regret-2, regret-3), adaptive roulette weights, and SA beats `ruin_recreate` and all ablations. | Destroy `{random, worst-edge, Shaw-distance, string}` removing `q` cities; repair `{global-greedy, regret-2, regret-3}` over single-cycle edges; segment-100 roulette weights `(33, 9, 13)`, `rho = 0.1`; `ruin_recreate`-matched SA schedule. | Uncertain. Multi-operator LNS + regret-k is strong in VRP (Ropke and Pisinger 2006; Pisinger and Ropke 2007), but single-route TSP lacks cross-route constraints (lesson 34) and Turkeš et al. (2021) find adaptive weights average +0.14% (CI 0.06%-0.21%) over `rho = 0`. Likely between `ruin_recreate` and `gls`, trailing `vns`/`eax` because no segment-reversal move exists. | Medium: ~300 lines of throwaway Rust (`O(q * n)` per iter with exact top-3 edge cache, or naive `O(q^2 * n)`). | 5-seed prototype on 4 core instances at enforced 1/2/6/30 s caps against `ruin_recreate`, `or_opt`, `popmusic`, `A1`, `A2`, `A3`. | `settled` | Prototyped 2026-12-19 (bundle: <https://static.tspsolver.com/evidences/alns/INDEX.md>). 5-seed medians 7,542 / 21,573 / 2,684 / 19,811,222 (0.00% / +1.37% / +4.07% / +6.17%). Clears the `or_opt`+`popmusic` floor 4/4; beats `ruin_recreate-capped` 3/3 unsaturated (kroA100 -0.17%, a280 -0.04%, dsj1000 -2.13%); beats A1 (no-adapt) 3/3 (+0.94% on dsj1000), A2 (greedy-only) 3/3 (+2.39% on dsj1000), A3 (string+regret2) 2/3 (loses a280 by 14 units). Determinism bit-identical 4/4; degenerate pass; 0 timeouts. |
| `B3` / `B2` (`lns-uniform-portfolio`) | Multi-operator destroy + regret-k repair beats `ruin_recreate`, while adaptive roulette weights (`rho > 0`) add negligible gain. | Identical to `B2` except fixed uniform operator weights (`rho = 0.0`, no score tracking). | Within ~0.14% of `B2` based on Turkeš et al. (2021) meta-analysis across 25 ALNS studies. | Low incremental (0 extra code beyond `B2` ablation flag `A1`). | Measured directly as `A1` inside the `B2` prototype run. | `settled` | Measured as A1 inside the B2 run: 7,542 / 21,609 / 2,687 / 19,986,240. Adaptive weights (rho=0.1) beat rho=0 by +0.17% / +0.12% / +0.94% on kroA100/a280/dsj1000, above the Turkeš et al. (2021) +0.14% meta-analysis average, so the adaptive layer does measurable work rather than being a no-op. |
| `B4` / `R0` (`alns-hybrid-ls`) | Wrapping ALNS around 2-opt, Or-opt, or LK descent inside each iteration achieves `vns`/`gls`-level TSP quality. | Run destroy + repair followed by 2-opt or Or-opt local search at every iteration (as in hybrid TSP/VRP ALNS papers). | Likely strong (~2-4% on `dsj1000`, near `B1+2opt` 19.39M in `sisr-tsp.md`), driven mainly by 2-opt removing crossings that point insertion cannot reverse. | Medium-high plus `O(n^2)` or candidate-list LS duplication. | Dominance check against `vns` (`dsj1000` +0.71%) and `gls` (+4.94%), plus lessons 10, 16, 23. | `analytical-prune` | Appending full local search turns ALNS into a heavy perturbation kick for `2opt`/`or_opt`, which `vns` and `lk` already own (lessons 10, 16, 23). Only `pipeline(alns, 2opt)` is reported as diagnostic `A4`. |
| `B5` / `R0` (`alns-vrp-full`) | Porting full VRP/PDPTW ALNS (request bank, multi-route regret, route removal, time/capacity Shaw weights) transfers directly to TSP. | Implement full Ropke and Pisinger (2006) / Pisinger and Ropke (2007) multi-route structures collapsed to one tour. | Undefined / degenerates: single TSP tour has no unserved request bank, no route count, and no capacity/time-window slack. | High (unneeded VRP scaffolding). | Domain-reduction check (lesson 34). | `analytical-prune` | Single-route TSP collapses multi-route regret to single-cycle edge regret and makes route removal invalid (lesson 34). |

## First branch to prototype

Prototype `B2` (`alns-canonical`) together with its embedded ablation arms `A1` (`B3`, `rho = 0`),
`A2` (greedy-only repair), `A3` (`string + regret-2`), and `A4` (`+2opt` diagnostic) in
throwaway Rust under `/tmp/opencode/research/alns/`, depending on `teeline` by path with zero
edits to `src/`, `teeline-*/`, or `bench/`.

### B2 fixed configuration

All constants below are pre-declared (not tuned by post-hoc sweep; lesson 23):

- **Seed and distance semantics:** `nearest_neighbor::solve` default unless `init_tour` is
  supplied (invalid `init_tour` logs a warning and falls back to `nn`, matching
  `ruin_recreate.rs`). Use `teeline`'s `DistanceSource::distance_by_pos` directly in `f64`
  delta arithmetic so `EUC_2D`, `CEIL_2D`, and `EXPLICIT` (`gr120`) match shipped repo costs
  with zero `f32`-matrix drift and `O(n)` coordinate memory (lesson 5).
- **Small `n`:** for `n <= 3`, return the seed unchanged.
- **Destruction size `q`:** for `n >= 4`, set `q_min = 4.min(n - 3)` and
  `q_max = 20.min((n / 5).max(q_min)).min(n - 3)`, and draw `q` uniformly from `q_min..=q_max`
  each iteration. (Yields `4..=10` on `berlin52` and `4..=20` on `kroA100`, `a280`, `dsj1000`.)
- **Destroy operators (`Omega^-`, 4 operators):**
  1. `D1` (**Random removal**): sample `q` distinct positions uniformly without replacement and
     remove them, preserving the relative order of the remaining `n - q` cities.
  2. `D2` (**Worst-edge removal**, Ropke and Pisinger 2006): compute each city `v`'s current
     removal saving `s(v) = d(p, v) + d(v, s) - d(p, s)` (where `p, s` are its cycle neighbors),
     repeatedly rank remaining cities by `s(v)` descending, draw index
     `floor(u^p_worst * rem_len)` with `p_worst = 4` and `u ~ U[0, 1)`, remove that city, and
     update `s(p)` and `s(s)` for its two new neighbors so one bad edge is not double-counted.
  3. `D3` (**Shaw / relatedness removal**, Shaw 1998 / Ropke and Pisinger 2006): for single-route
     symmetric TSP without demands or time windows, relatedness reduces to metric distance. Pick
     a random initial city into `D`, then for the remaining `q - 1` picks choose a random anchor
     `r` from `D`, select the `floor(u^p_shaw * rem_len)`-th closest remaining city to `r`
     (`p_shaw = 4`, `u ~ U[0, 1)`) via linear-time `select_nth_unstable_by` (`O(n)` per step,
     no KD-tree or `O(n^2)` matrix required, works on `EXPLICIT` too), and move it to `D`.
  4. `D4` (**Contiguous string removal**, Schrimpf et al. 2000 / `ruin_recreate.rs`): pick
     `start ~ U[0, n)` and remove the wrapping contiguous string of length `q`.
- **Repair operators (`Omega^+`, 3 operators, no blink noise):**
  1. `R1` (**Global greedy insertion**): at each of the `q` steps, select the `(c*, e*)` pair
     with minimum insertion delta `delta(c, e) = d(a, c) + d(c, b) - d(a, b)` over all
     uninserted cities `c` and all edges `e = (a, b)` of the current partial cycle, and insert
     `c*` into `e*`.
  2. `R2` (**Regret-2 insertion**, single-cycle edge formulation): at each step, for each
     uninserted city `c`, find its two lowest distinct-edge insertion deltas
     `delta_1(c) <= delta_2(c)` in the current partial cycle; pick
     `c* = argmax_c (delta_2(c) - delta_1(c))` (tie-break: smaller `delta_1(c)`, then lower
     city position), and insert `c*` at its cheapest edge `e_1(c*)`.
  3. `R3` (**Regret-3 insertion**, single-cycle edge formulation): same using top `k = min(3, m)`
     distinct edges (`m` = partial cycle length), maximizing
     `sum_{j=2}^k (delta_j(c) - delta_1(c))`, inserting `c*` at `e_1(c*)`.
  - *Exact acceleration note for prototyper:* caching each uninserted city's top-3 `(edge, delta)`
    pairs and rescanning a city only when its cached edge is the one split into two new edges
    (otherwise updating in `O(1)` against the 2 new edges) keeps `R1`/`R2`/`R3` at `O(q * n)`
    per iteration while remaining mathematically identical to full `O(q^2 * n)` rescanning.
- **Adaptive roulette layer (Ropke and Pisinger 2006):**
  - Initial weights `w_d = 1.0` (`d in D1..D4`), `w_r = 1.0` (`r in R1..R3`).
  - Independent roulette-wheel selection for `d` and `r` each iteration.
  - Segment length `S_seg = 100` iterations; reaction factor `rho = 0.1`; weight floor
    `w_min = 0.05`.
  - Scores: `sigma_1 = 33.0` (new global best), `sigma_2 = 9.0` (strictly improves current tour,
    not global best), `sigma_3 = 13.0` (accepted worsening move), `0.0` (rejected).
  - End-of-segment update (when `theta_i > 0`):
    `w_i <- max(w_min, (1.0 - rho) * w_i + rho * (pi_i / theta_i))`, then reset `pi_i`,
    `theta_i`.
- **SA acceptance (controlled to match `ruin_recreate.rs`; lesson 29):**
  - `T0 = 0.2 * seed_cost / n`, `Tf = 0.002 * seed_cost / n`,
    `T = T0 * (Tf / T0).powf(progress)` where `progress = elapsed / wall_cap` (clamped to
    `[0, 1]`) for wall-capped runs and `iter / epochs` for fixed-epoch determinism runs. When
    `seed_cost <= 0` (`T <= 0`), use greedy acceptance (`delta <= 0`) to prevent division by
    zero. Return `best`.

### Run matrix and cheapest falsifier

Run five seeds (`1..=5`) on `{berlin52, kroA100, a280, dsj1000}` under enforced per-seed wall
caps (`1.0 / 2.0 / 6.0 / 30.0 s`) and hard shell timeouts (`10 / 10 / 20 / 60 s`) for:

1. `alns` (`B2`: full adaptive portfolio).
2. `alns-no-adapt` (`A1`/`B3`: `rho = 0.0`).
3. `alns-greedy-only` (`A2`: `R1` only, `rho = 0.1`).
4. `alns-string-regret2` (`A3`: `D4 + R2` only).
5. `ruin_recreate-capped` (exact `ruin_recreate` loop under the same enforced wall cap) plus
   shipped CLI `ruin_recreate`, `or_opt`, and `popmusic`.
6. Secondary checks: `ch150` and `gr120` at `5.0 s` cap (`timeout 20s`); `dsj1000` at `1.04 s`
   time-matched to `or_opt`; `A4` (`+2opt` diagnostic); fixed-epoch determinism (`--seed 7`
   twice); degenerate suite; and logged final operator selection counts and weights from `alns`.

Kill `B2` immediately if any falsifier triggers:

- `alns` fails to beat `ruin_recreate-capped` on >= 2 of 3 of `{kroA100, a280, dsj1000}` or
  loses the `or_opt`/`popmusic` floor;
- `alns-no-adapt` (`A1`) matches or beats `alns` on >= 2 of 3 (`kroA100`, `a280`, `dsj1000`),
  pruning the adaptive layer (`B2`) down to `B3` or `A3`;
- `alns-greedy-only` (`A2`) matches or beats `alns` on >= 2 of 3 (regret-k adds no value);
- `alns-string-regret2` (`A3`) matches or beats `alns` on >= 2 of 3 (fold into `ruin_recreate`
  under lesson 16 instead of adding `alns`);
- any timeout, non-determinism at fixed epochs, or degenerate failure occurs.

## Risks / what would make this weak

1. **Single-route collapse of regret-k (lesson 34).** In VRP/PDPTW, regret-k avoids stranding a
   customer whose only feasible route slot gets filled by another customer. On a single TSP
   cycle with no capacity or time windows, inserting city `c1` into edge `(a, b)` splits it into
   `(a, c1)` and `(c1, b)`, so another nearby city `c2` often still has a cheap slot right next
   to `c1`. Edge-level regret-2/3 may therefore offer little gain over `ruin_recreate`'s fast
   random-order insertion while costing more per iteration.
2. **Adaptive weights as a documented near-no-op (Turkeš et al. 2021).** Across 25 ALNS
   implementations, the adaptive roulette layer contributed only +0.14% on average. If `A1`
   (`rho = 0`) ties `B2`, "Adaptive" in ALNS is doing no measurable work.
3. **Lack of segment reversal.** Destroy-and-insert moves relocate individual cities, not reverse
   misaligned subpaths. On `a280` and `dsj1000`, `ruin_recreate` trails `vns` and `gls` largely
   for this reason, and ALNS faces the same structural ceiling without 2-opt.
4. **Per-iteration cost on `dsj1000`.** Worst removal (`O(n log n)` initial sort), Shaw removal
   (`O(q * n)`), and regret-k (`O(q * n)` with cache, `O(q^2 * n)` without) make each ALNS
   iteration noticeably heavier than `ruin_recreate`'s `O(l * n)` single-string scan, leaving
   fewer iterations inside the 30 s wall cap.
5. **Duplicating `ruin_recreate` (lessons 15, 16, 31).** If one operator pair (such as
   `string + regret-2` or `shaw + greedy`) drives the gain, or if ALNS only nudges
   `ruin_recreate` by a few tenths of a percent, adding a second `Solvers` variant with four
   destroy and three repair operators creates maintenance and explainer overlap without
   earning its catalogue slot.

## Recommendation

**`prototype`** (`B2`, with mandatory ablations `A1`, `A2`, `A3` and `ruin_recreate-capped`
at enforced equal wall). `iterated-greedy` (`B1`), `alns-hybrid-ls` (`B4`), and
`alns-vrp-full` (`B5`) are pruned analytically. The prototype is now complete; the measured
evidence and the prototyper verdict are in [Prototype evidence](#prototype-evidence).

## Prototype evidence

Prototyped 2026-12-19 in a throwaway crate at `/tmp/opencode/research/alns/` (public bundle:
[INDEX.md](https://static.tspsolver.com/evidences/alns/INDEX.md)), built against repo HEAD
`62723441be210ef63366e5851539e23197844ca5`, depending on `teeline` by path with zero edits to
`src/`, `teeline-wasm/`, `teeline-api/`, `teeline-cli/`, or `bench/`. The prototype is full-scan
and dense (naive `O(q^2 * n)` regret-k, no top-3 cache), not the production candidate-list path.

### Fixed configuration actually used

The pre-declared B2 configuration above was used without post-hoc tuning (lesson 23): 4 destroy
ops (D1 random, D2 worst-edge `p_worst=4`, D3 Shaw `p_shaw=4`, D4 string), 3 repair ops (R1
global greedy, R2 regret-2, R3 regret-3), destruction size `q ~ U[q_min..=q_max]` drawn per
iteration (`q_min = 4.min(n-3)`, `q_max = 20.min((n/5).max(q_min)).min(n-3)`), adaptive roulette
(`rho=0.1`, segment 100, scores 33/9/13, `w_min=0.05`), `ruin_recreate`-matched SA
(`T0 = 0.2*seed_cost/n`, `Tf = 0.002*seed_cost/n`, `T = T0*(Tf/T0)^progress`). Distances are read
through `DistanceSource::distance_by_pos` (f32) and accumulated in f64.

The independent verification found three implementation divergences from the pre-declared spec
(recorded as findings, not tuned after the fact):

- `alns` awards `sigma_3 = 13` to accepted ties as well as accepted worsening moves; the
  pre-declared rule gave `sigma_2 = 9` to strict improvements, `sigma_3` to accepted worsening
  moves, and `0` to rejected moves.
- Shaw removal fully sorts the remaining cities instead of using the specified `O(n)`
  `select_nth_unstable_by` selection step; this can affect throughput under a cap.
- Regret-k is the naive `O(q^2 * n)` rescan, not the cached top-3 acceleration; the prototype was
  full-scan and dense, not a production candidate-list build.

The `ruin_recreate-capped` arm is a capped reimplementation of the shipped loop (string removal,
shuffled blink insertion), not the exact shipped incremental loop: it allocates a fresh buffer
and recomputes the candidate tour cost each iteration. At equal fixed epochs it is bit-identical
to the shipped solver (verified on berlin52 seed 1, 10,000 epochs: identical route and cost),
but fixed-epoch parity does not establish equal-wall throughput equivalence.

### Method

Five seeds (`1..=5`) on `{berlin52, kroA100, a280, dsj1000}` under enforced in-runner wall caps
(1.0/2.0/6.0/30.0 s) and hard shell timeouts (10/10/20/60 s). Every row logs the exact command,
wall time, iteration count, and exit status (lessons 27, 30, 33). Runs were serial: this host has
8 physical cores (16 logical) and wall-capped iteration counts degrade 2-4x under any parallelism
(memory/L3 contention on the dsj1000 matrix), so the cap reflects dedicated compute (lesson 33).

### Five-seed medians (gap to optimum)

| arm | berlin52 (7,542) | kroA100 (21,282) | a280 (2,579) | dsj1000 (18,660,188) |
| --- | ---: | ---: | ---: | ---: |
| `alns` (B2) | **7,542 (0.00%)** | **21,573 (+1.37%)** | **2,684 (+4.07%)** | **19,811,222 (+6.17%)** |
| `alns-no-adapt` (A1/B3) | 7,542 (0.00%) | 21,609 (+1.54%) | 2,687 (+4.19%) | 19,986,240 (+7.11%) |
| `alns-greedy-only` (A2) | 7,795 (+3.35%) | 21,635 (+1.66%) | 2,723 (+5.58%) | 20,256,488 (+8.55%) |
| `alns-string-regret2` (A3) | 7,542 (0.00%) | 21,609 (+1.54%) | 2,670 (+3.53%) | 19,898,540 (+6.64%) |
| `ruin_recreate-capped` | 7,542 (0.00%) | 21,609 (+1.54%) | 2,685 (+4.11%) | 20,241,642 (+8.48%) |

Same-machine baselines (deterministic, one run): `or_opt` 8,098 / 23,131 / 2,843 / 20,921,296
(wall 0.02/0.01/0.08/0.92 s); `popmusic` 8,098 / 23,498 / 3,064 / 23,391,160
(0.03/0.08/0.15/0.57 s). Shipped `ruin_recreate` at default 300,000 epochs (context): 7,542 /
21,742 / 2,691 / 20,247,142.

### Floor, sibling, and ablations

- **Floor:** `alns` beats both `or_opt` and `popmusic` 4/4.
- **Sibling:** `alns` beats `ruin_recreate-capped` 3/3 unsaturated: kroA100 21,573 vs 21,609
  (-0.17%), a280 2,684 vs 2,685 (-0.04%), dsj1000 19,811,222 vs 20,241,642 (-2.13%). The margin
  is decisive only on dsj1000; kroA100 and a280 are within run-to-run noise. The capped
  comparator recomputes the full tour cost each iteration; the bundle's shipped CLI
  `ruin_recreate` at 300,000 epochs (5-seed dsj1000 median 20,247,142 over 31.7-42.6 s) lands
  near the capped comparator, so the comparator is not the driver of the decline, but the exact
  incremental shipped loop was not run at equal wall (lesson 40).
- **A1 (no-adapt, `rho=0`):** `alns` wins 3/3 by median: kroA100 +0.17%, a280 +0.12%, dsj1000
  +0.88% relative cost (0.94 percentage points of gap to optimum). The reviewer found A1 beats
  `alns` by mean on a280 (2,693 vs 2,702.6) and differs on kroA100 by one seed; only dsj1000
  shows a mean gap (0.66%). This is close to a tie, consistent with the Turkeš et al. (2021)
  +0.14% meta-analysis, not a robust adaptive-layer win.
- **A2 (greedy-only, no regret-k):** `alns` wins 3/3 (+0.29% / +1.51% / +2.39%); regret-k is the
  largest single contributor to the gain.
- **A3 (string+regret2):** by median `alns` wins 2/3 (kroA100 +36, dsj1000 +87,318) and loses a280
  (2,684 vs 2,670). The reviewer's per-seed audit shows A3 wins seeds 4/5 on dsj1000, 4/5 on a280,
  and 3/5 on kroA100, and matches or beats `alns` by mean on 3/3 (dsj1000 mean 19.869M vs 19.904M;
  a280 2,669 vs 2,702.6; kroA100 21,543.6 vs 21,553.6). The `alns` dsj1000 median edge rests on a
  seed-3 outlier (19,592,900). Under lesson 16 the portfolio is overhead around one operator pair.

### Secondary, determinism, degenerate

- **Secondary @5 s:** `ch150` `alns` 6,679 (+2.31%) vs `rr-capped` 6,733 (+3.14%); `gr120`
  (EXPLICIT) `alns` 7,035 (+1.34%) vs `rr-capped` 7,049 (+1.54%). The EXPLICIT backend runs
  without KD-tree assumptions.
- **Time-matched dsj1000 @1.04 s:** `alns` 20,711,262 (+10.99%) vs `rr-capped` 20,627,774
  (+10.54%) vs `or_opt` 20,921,296 (+12.12%). At this short budget `alns` trails `rr-capped` by
  0.40%: the heavier regret-k operator has not yet paid for itself.
- **A4 (+2opt polish, single-seed seed 1, reporting only):** `alns+2opt` / `rr-capped+2opt` /
  `nn+2opt` = berlin52 7,542 / 7,542 / 7,842; kroA100 21,282 / 21,282 / 21,946; a280 2,654 /
  2,672 / 2,756; dsj1000 19,823,980 / 19,437,052 / 20,529,572. On the dsj1000 seed-1 row the
  2-opt polish recovers `rr-capped` past `alns`, so the raw dsj1000 margin does not survive
  uncrossing on that single seed.
- **Determinism:** `--seed 7`, 500 fixed epochs, run twice on all four core instances: bit-
  identical routes and costs (8,062 / 22,109 / 2,774 / 20,758,680).
- **Degenerate:** n=0..7, duplicate coordinates, collinear, all-zero EXPLICIT, invalid
  `init_tour` all yield valid Hamiltonian cycles, finite costs, no NaN, across all five arms.

### Operator weights / usage

On dsj1000 (seed 1, 20,412 iterations) the adaptive weights down-weight D4 string removal (final
weight 6.43, the lowest of the four destroy ops) in favour of D1 random (12.83), D2 worst-edge
(12.54), and D3 Shaw (11.52); repair weights R2 regret-2 (12.16) and R3 regret-3 (11.85) outrank
R1 greedy (10.37). String removal (the `ruin_recreate` signature move) is the least-preferred
destroy operator on every instance.

### Timeout log

187 rows, 0 timeouts, 0 non-zero exits. Every wall-capped run stopped at its in-runner cap
(`stopped_by_wall=true`); iteration counts were stable per instance (e.g. `alns` dsj1000 20,328
to 20,742, `rr-capped` dsj1000 278,138 to 291,741).

### Limits

- The prototype is full-scan and dense; the production candidate-list / top-3-cache path is not
  built, so per-iteration cost is not directly comparable to a production build. The regret-k
  cache-vs-naive identity was not exercised (naive was used); it is a production correctness gate
  rather than a prototype measurement.
- Wall-capped results reflect dedicated serial compute; re-measuring under parallel load changes
  the iteration count for the same wall cap 2-4x (lesson 33). Even fully serial, a wall-capped seed
  is not bit-reproducible: the iteration count that fits the cap drifts ~1.6% run to run and a
  still-improving search turns that into ~0.4% of cost jitter (lesson 38). The five-seed medians
  absorb this; single-seed decisive rows should be re-run and compared at the median, not per-seed.
- Operator tie-breaking (destroy: lower position; repair R1: scan order) is a deterministic
  convention not stated in the note and is recorded here as a fixed, pre-declared choice.
- gr120/ch150 optima (6,942 / 6,528) are taken from the scout's note, not `bench/optima.json`.

### Independent verification (2026-12-19)

Verifier verdict: `discrepancy` (no `not-reproducible` row; nothing blocks on unreproducible
commands). All 15 manifest-listed files, the manifest, both local binary hashes, and the source
commit `62723441be210ef63366e5851539e23197844ca5` matched. All 187 unique rows matched the
regenerated command list (argv, hard timeout, wall time, exit status): zero timeouts, zero
non-zero exits, no hidden errors. Medians recomputed from the raw log match the manifest and
note. Fixed-epoch seed-7 determinism reproduced bit-identically 4/4. The wall cap held on all
138 wall-capped rows (at most 3.1 ms internal overshoot).

Decisive reruns, `dsj1000` seed 1, 30 s in-runner cap, `timeout 60`:

| arm | recorded cost | rerun cost | delta | wall recorded -> rerun | iterations recorded -> rerun | exit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `alns` | 20,295,368 | 20,311,252 | +15,884 (+0.08%) | 30.036 -> 30.049 s | 20,412 -> 20,043 | 0 |
| `ruin_recreate-capped` | 19,997,592 | 19,973,432 | -24,160 (-0.12%) | 30.032 -> 30.037 s | 291,741 -> 273,856 | 0 |
| `alns-no-adapt` (A1) | 19,986,240 | 20,176,104 | +189,864 (+0.95%) | 30.050 -> 30.044 s | 20,697 -> 20,846 | 0 |

Seed 1 lost to both controls in the raw log and rerun; the reported wins are five-seed medians.
A1's rerun cost moved more than the note's approximate 0.4% jitter despite a small iteration
change. Verifier findings: HIGH comparator fidelity (above), MEDIUM B2 fidelity (tie reward,
Shaw sort), LOW labels (A1 dsj1000 0.94 is percentage-point gap, not 0.94% relative; manifest
sample labels; degenerate log does not print costs for n=0..7). The verifier did not rerun the
full sweep, a280 A3 loss, secondary, or polish arms; those recorded values were checked against
the raw log.

### Prototyper verdict

`prototype-passes`. No falsifier triggers: the floor is cleared 4/4, `ruin_recreate-capped` is
beaten 3/3 unsaturated, A1 and A2 are beaten 3/3, A3 is beaten 2/3, determinism and the
degenerate suite pass, and no run timed out. The gain is real but narrow: it is concentrated on
dsj1000 (-2.13%), while kroA100 (-0.17%) and a280 (-0.04%) are statistical ties, and the single
`(D4, R2)` pair wins a280. The written sibling gate ("0.5% margin on two instances, or >= 1.0% on
dsj1000") passes on the dsj1000 branch (2.13% >= 1.0%) but not on the "two instances at 0.5%"
branch. Recommendation for the reviewer: weigh the concentrated dsj1000 gain against lesson 16
(the gain is largely regret-k, and a single `(D4, R2)` pair is near-equivalent) when deciding
"separate `meta` `Solvers` variant" versus "regret-k + adaptive weights as an enhancement inside
`ruin_recreate`". This is a prototyper verdict, not the workshop decision.

## Decision and reasons

**Declined** (2026-12-19, 3/3: scout, prototyper, reviewer; no adjudicator). The written bar
passed narrowly, but under lesson 16 the gain is carried by one operator pair inside the shipped
solver, so a separate `alns` `Solvers` variant is declined.

The reasons:

1. **The single pair is at least as strong as the portfolio (lesson 16).** A3 `string+regret-2`
   matches or beats full ALNS by mean on 3/3 unsaturated instances and wins 4/5 seeds on
   `dsj1000` and `a280`, 3/5 on `kroA100`. Full ALNS's only median win on `dsj1000` rests on a
   seed-3 outlier. The adaptive destroy/repair portfolio adds maintenance and parameter surface
   without robust gain over one pair.
2. **The sibling gain is narrow and fragile.** On medians, only `dsj1000` clears the bar
   (-2.13%); `kroA100` (-0.17%) and `a280` (-0.04%) are ties. The gain reverses at the 1.04 s
   time-matched `dsj1000` budget (+0.40% worse), after 2-opt polish on the seed-1 diagnostic, and
   on the published preview median (`ruin_recreate` 19,883,792 vs `alns` 19,811,222, 0.36%). It
   fails the "0.5% on two instances" branch of the written sibling gate.
3. **Adaptivity is close to a no-op.** A1 `rho=0` matches ALNS by median within 0.17% on
   `kroA100` and 0.12% on `a280`, and beats it by mean on `a280`; only `dsj1000` shows a
   meaningful mean gap (0.66%). This matches Turkeš et al. (2021) (+0.14% average).
4. **Single-route TSP collapses the VRP mechanisms (lesson 34).** Edge-level regret-k has no
   multi-route bottleneck leverage, Shaw relatedness reduces to metric distance, and the method
   lacks segment reversal, so it trails `gls`, `vns`, and `eax` and remains a teaching-tier
   variant. The shipped `ruin_recreate` with `gamma=0` (#925) already reaches
   7,542 / 21,573 / 2,666 / 20,006,674 without any new operator.
5. **Not a hold (lesson 32).** The unrun isolating cells (`random+regret-k` dominant pair,
   `ruin_recreate` string length `l=1..10` with regret-2, exact incremental shipped comparator)
   are internal measurements, so the session declines now and records them as revisit conditions.

**Revisit condition for standalone `alns`.** On quiescent serial equal-wall runs (lesson 38) and
fixed-epoch checks against the exact incremental `ruin_recreate` baseline (including `gamma=0`),
and against every single `(destroy, repair)` pair (`string+regret-2` at `l=1..10` and
`random+regret-2`), the full adaptive portfolio must beat both `ruin_recreate` and the best
single pair across seeds on at least 2 of 3 unsaturated core instances (`kroA100`, `a280`,
`dsj1000`) by at least 0.5% on both mean and median over at least 10 serial seeds, with `rho>0`
strictly beating `rho=0` (A1). Report mean, median, and per-seed win counts, plus the 1.04 s
time-matched and 2-opt polish rows (lesson 39).

**Follow-up (lesson 16).** Track `ruin-recreate-regret2` as a Proposed candidate row: add
regret-2 (and possibly regret-3) repair as an option inside `ruin_recreate`, coordinate with
`#925` (`gamma=0`), and test it against the exact shipped loop with `l=1..10` vs `q=4..20`,
serial equal-wall runs, >=10 seeds, mean/median/per-seed wins, and the time-matched and 2-opt
polish rows. By mean A3 already beats `ruin_recreate-capped` on 3/3 unsaturated instances
(-0.45% kroA100, -0.6% a280, -1.4% dsj1000), the cleanest gain in the bundle.

**Candidate row.** `alns` is recorded as `declined` in
[algorithm-candidates.md](../algorithm-candidates.md) with the measured reason, revisit
condition, and note link.

## Educational and novelty review

**Explainer verdict: `no-explainer`** for standalone `alns` while declined (do not add a
`/algorithms/alns/` page or explainer). **Conditional follow-up:** `explainer-later` for
Concept 1 (regret-2 vs greedy insertion) folded into the existing `ruin_recreate` explainer
issue [#929](https://github.com/timgluz/teeline/issues/929) only if a `ruin_recreate` regret-2
repair is researched and accepted. **Novelty: `marginal`.** Recommendation from the education
lens: decline, and route the regret-2 mechanism to `ruin_recreate`.

- **Learning objective:** choosing the next city to reinsert by opportunity cost
  (`regret-2 = delta_2 - delta_1`, inserting first whichever city has the steepest penalty if
  its best edge is taken) prevents early greedy insertions from consuming a shared bridge edge
  needed by another ruined city.
- **Misconception:** that cheapest-first greedy insertion is the best repair ordering, or that
  ALNS gains come primarily from adaptive roulette weights rather than regret-k ordering. A
  secondary misconception (lesson 34) is that single-cycle regret-k has the same bottleneck
  leverage as multi-route VRP regret.
- **Aha:** greedy insertion places whichever city looks cheapest now and can steal another
  city's only cheap edge; regret-2 places the city with the largest gap between its best and
  second-best slots first.
- **Concepts:** (1) regret-2 urgency vs greedy insertion (strongest candidate; transferable to
  `#929` if regret-2 ships in `ruin_recreate`); (2) ruin geometry: string vs worst-edge vs Shaw
  cluster vs random; (3) segmented roulette credit assignment (`sigma_1/sigma_2/sigma_3`,
  `rho`, `w_min`), whose empirical payoff is small and can lose to fixed `string+regret-2`.
- **Closest shipped explainers:** `sa` already teaches the Metropolis cooling wrapper;
  `or_opt` teaches relocating contiguous blocks; `popmusic` teaches exact window DP; `gls` and
  `aco` teach adaptive weights/penalties; `ruin_recreate` (with open explainer `#929`) owns
  contiguous-string ruin vs random ruin. No shipped explainer teaches opportunity-cost
  insertion ordering (`insertion` has no regret mode and no explainer).
- **New vs borrowed.** New to Teeline: edge-level regret-2/regret-3 insertion ranking (the
  primary active ingredient, proven by A2 losing 3/3), worst-edge saving removal, metric-only
  Shaw removal, and segmented operator roulette selection. Borrowed/reused: SA acceptance,
  `nn` seeding, best tracking, contiguous string removal, greedy insertion, and random removal
  (already tested and pruned as `B1-rand` in `sisr-tsp.md`). Under lesson 34, single-route TSP
  collapses VRP regret and multi-attribute Shaw to edge regret and metric distance.
- **Independent adoption and value.** ALNS has strong open-source adoption for VRP/PDPTW
  (`N-Wouda/alns`, C++/Rust implementations), and Turkeš et al. (2021) find only +0.14% average
  gain from adaptive weights across 25 studies. Standalone TSP adoption is negligible; modern
  baselines (LKH-3, EAX, Concorde, and Teeline's `vns`/`gls`/`eax`) dominate it. Value over
  shipped solvers: net negative for a separate solver, positive as a possible `ruin_recreate`
  regret-2 enhancement.
- **Decision response to `no-explainer` (lesson 31):** because no standalone explainer is built
  for `#974`, the `ruin_recreate` explainer issue `#929` remains the owner of the
  ruin-and-recreate curriculum; the regret-2 concept is recorded as a conditional extension
  there, not as an ALNS page.

## Reusable findings

- Single-route ALNS's active ingredient on TSP is regret-k repair ordering; the multi-destroy
  portfolio and adaptive roulette weights add little over a single `string+regret-2` pair
  (lessons 16, 25, 34).
- Five-seed medians can hide a seed-level reversal: A3 matched or beat full ALNS by mean 3/3
  while the median comparison favored ALNS 2/3 because of one outlier. Report mean and per-seed
  wins beside the median for decisive ablations (lesson 39).
- A capped reimplementation with different per-iteration costs is not an equal-wall comparator
  to the shipped loop; verify fixed-epoch parity and equal-wall throughput separately (lesson 40).
- Wall-capped equal-budget runs must be serial/quiescent on this host: concurrent runs changed
  iteration counts 2-4x and cost by ~0.4% (lesson 38).
- The evidence bundle is at
  [https://static.tspsolver.com/evidences/alns/INDEX.md](https://static.tspsolver.com/evidences/alns/INDEX.md)
  with source, run script, raw log, manifest hashes, and fixtures; local path
  `/tmp/opencode/research/alns/`.

## Review trail

- 2026-12-19 `algorithm-scout` (Gemini Hydrogen): framed the question, wrote the acceptance bar
  and research tree, recommended the `B2` prototype; pruned B1 (already `ruin_recreate`), B4
  (hybrid local search), and B5 (full VRP ALNS). Later voted `decline`.
- 2026-12-19 `algorithm-prototyper` (DeepSeek V4 Pro): built B2 and the controls, produced the
  evidence bundle, and reported `prototype-passes` with a narrow-gain caveat; at consensus voted
  `decline`, agreeing the follow-up belongs inside `ruin_recreate`.
- 2026-12-19 `algorithm-evidence-verifier` (GPT-6.2 Sol): verdict `discrepancy`; reproduced all
  decisive commands, hashes, labels, and determinism; found HIGH comparator fidelity, MEDIUM B2
  fidelity, and LOW label issues; no `not-reproducible`.
- 2026-12-19 `algorithm-reviewer` (Opus 5.5 via OpenRouter fallback after the Anthropic provider
  returned `invalid x-api-key`): voted `decline` under lesson 16; A3 mean/per-seed audit, noisy
  sibling margin, A1 near tie, missing cells; recommended the `ruin_recreate` regret-2 follow-up.
- 2026-12-19 `algorithm-education-reviewer` (Gemini Hydrogen): `no-explainer`, `marginal`
  novelty, advisory decline; conditional regret-2 concept inside `#929`.
- Consensus: **decline 3/3** (scout, prototyper, reviewer); no adjudicator needed. The verifier
  does not vote; the education review is advisory.

## Notes consulted

- `docs/research-notes/README.md`
- `docs/research-notes/lessons.md` (lessons 1, 4, 5, 7, 8, 10, 12, 14, 15, 16, 21, 23, 24,
  25, 27, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40)
- GitHub issues [#925](https://github.com/timgluz/teeline/issues/925) and
  [#929](https://github.com/timgluz/teeline/issues/929)
- `docs/research-notes/sisr-tsp.md` and `docs/research-notes/plans/sisr-tsp.md` (section 6 `B4`
  revisit condition and `ruin_recreate` Tier A outcome)
- `docs/research-notes/candidate-scan-2026-12.md` and `docs/algorithm-candidates.md`
- `src/tsp/ruin_recreate.rs`, `src/tsp/mod.rs`, `docs/algorithms/ruin-recreate.md`,
  `bench/solvers.json`, `bench/budgets.json`, `bench/optima.json`, `bench/runs/tier-a.jsonl`
- Literature: Ropke and Pisinger (2006), Pisinger and Ropke (2007, 2019), Shaw (1998),
  Schrimpf et al. (2000), Ruiz and Stützle (2007), Turkeš, Sörensen, and Hvattum (2021)
