# Balas–Simonetti sliding-window DP

Issue: none (the candidate lived only in `docs/algorithm-candidates.md`). Status: declined.

## What was proposed

A very large neighborhood built from a restricted TSP dynamic program. From a current
tour, relabel each city by its position, then find the cheapest tour in which every city
moves at most `k` positions. Because the band bounds how far the search can look, the DP
state at any position covers only `O(k)` live choices, so the neighborhood is exponential
in size while the pass costs `O(n · 4^k)`.

The candidate row claimed three things that made it attractive:

- deterministic output, no seed and no randomness;
- linear in `n`, exponential only in `k`;
- reuses the Held–Karp bitmask DP that already ships in `src/tsp/held_karp.rs`.

The band DP is a different neighborhood from a window splice. A window splice pins the two
endpoints of each window and reorders the interior; the band DP lets every city move up to
`k` positions at once, boundary cities included, and finds the best such tour in one pass
rather than settling for a sequence of splice improvements.

## Acceptance bar

Written before the probe:

- **The bar:** beat the shipped `popmusic` schedule by at least 1% on at least three of the
  four core instances (`berlin52`, `kroA100`, `a280`, `dsj1000`) at equal or lower wall
  clock, stay deterministic, and keep the result valid.
- **The sibling test:** because the candidate would improve an operator the repo already
  ships, it also has to earn a `popmusic` option on its own, not just look better than the
  nearest-neighbour tour.
- **What would falsify it:** a quality gain that is flat as the neighborhood radius grows,
  or a gain that only appears above `popmusic`'s runtime budget.

## Research tree

| id | parent | hypothesis | cheapest falsifier | status | evidence |
| --- | --- | --- | --- | --- | --- |
| R0 | – | window-DP local search earns a solver slot or a `popmusic` option | measure quality per second against `popmusic` and `vns` | settled | declined |
| B1 | R0 | a stride-1 slide beats the two-offset tiling at the same window size | probe both schedules on the same DP and seed | `prototype-prune` | −0.4% to −1.8% standalone at 7x to 9x the time; −0.03% from a `2opt` seed at 8x |
| B2 | R0 | a bigger window (16, 18, 20) buys quality | probe `tiled(W)` for W in 16, 18, 20 | `prototype-prune` | not monotone: from a `2opt` seed W=18 loses to W=16 on dsj1000 and berlin52; standalone W=18 beats W=16 on dsj1000 |
| B3 | R0 | the band DP proper pays because boundary cities can move too | measure the ceiling: if W=20 with an 18-city interior adds nothing to a `vns` tour, radius is not the bottleneck | `prototype-prune` | `vns --seed 42` tour: −0.03% at W=14, −0.05% at W=16, and the identical tour at W=16, 18 and 20 |
| B4 | B3 | the band DP works as a standalone constructor, no seed tour | ask what the band means without a reference tour | `analytical-prune` | the restriction is positional relative to a tour; with no tour the constraint is meaningless |
| B5 | R0 | as a polish stage, `pipeline(vns, band)` matters | feed a `vns` tour back through every window schedule | `prototype-prune` | same run as B3: 0.03% to 0.05%, identical tour from W=16 up, 0.3 s to 31.6 s |
| B6 | R0 | `popmusic` should gain a stride option | compare `slide` against `tiled` at equal window size | `prototype-prune` | from a `2opt` seed: kroA100 −1.2%, a280 −0.07%, dsj1000 −0.03%, berlin52 unchanged, at 6.7x to 8x the time |
| B7 | R0 | the band DP could serve the exact benchmark at `n <= 24` | compare with BHK, which is already exact and already capped | `analytical-prune` | a band DP is strictly weaker than BHK on the instances BHK can take, and `EXACT_MAX_CITIES` is 24 |
| B8 | R0 | the band DP helps on EXPLICIT matrices where coordinates are missing | check whether the DP needs coordinates at all | `analytical-prune` | it needs none, and neither does `held_karp_path`; the quality ceiling does not change, so this is not a reason to accept |

B1, B2, B3 and B5 ask the same question at increasing neighborhood radius. The tree is
purposefully shallow: once B3 showed the radius is not the bottleneck, B4 and B7 fell out
without another run.

## Method

- A single-file probe, `rustc -O`, no crates, archived with its run log and seed tours at
  <https://static.tspsolver.com/evidences/balas-simonetti-dp/> (`INDEX.md` says what each
  file is, `manifest.json` carries the hashes). It reimplements the shipped `popmusic`
  window splice, the `held_karp_path` fixed-endpoint DP, nearest neighbour from city 0, and
  the `1e-6 * max(|current|, 1)` acceptance epsilon, so the window schedule is the only
  variable. Its module doc lists the commands that reproduce every table below.
- TSPLIB EUC_2D from `data/tsplib/`, distances `nint(sqrt(dx^2 + dy^2))`, the same metric as
  the published rows. An anchor check confirms it: the probe's `tiled(14)` reproduces the
  shipped solver exactly on the three instances with a published optimum,
  `berlin52 8098`, `kroA100 23498`, `a280 3064`.
- Two schedules: `tiled(W)` is the shipped two-offset tiling (offsets `0` and `W/2`, stride
  `W`, at most four passes, stop on a pass with no splice). `slide(W)` is the same DP with a
  stride-1 schedule over every start position.
- Determinism: `tiled(14)` run twice on `berlin52`, `a280` and `dsj1000` produced identical
  tour hashes (`3fde4eaff33b76ed`, `93ce56368e29d8a9`, `83bc4a1588ea7f87`).
- The `vns` seed tour is pinned with `--seed 42`, because unseeded `vns` is stochastic and
  would make the ceiling row unreproducible. The generated evidence bundle records the seed
  and the tour.
- Known probe gap: it reads coordinate TSPLIB only, and would underflow on `n < 3`. Small-n
  guards, EXPLICIT matrices and duplicate-point inputs were not exercised. This does not
  weaken the verdict, but it is a gap, not a check that passed.
- `dsj1000` differs from the CLI by 498 units in the nearest-neighbour seed (f64 versus f32
  distance storage flips a few roundings). Every comparison below is measured inside the
  probe against the same seed, so the deltas are unaffected.

## Evidence

### Standalone, from the nearest-neighbour tour

Times in parentheses.

| instance | NN | tiled W=14 | slide W=14 | tiled W=16 | tiled W=18 | slide W=16 | optimum |
| --- | --- | --- | --- | --- | --- | --- | --- |
| berlin52 | 8980 | **8098** (0.02 s) | **8098** (0.12 s) | – | – | **8098** (0.63 s) | 7542 |
| kroA100 | 27807 | 23498 (0.05 s) | 23070 (0.46 s) | – | – | **23070** (1.78 s) | 21282 |
| a280 | 3157 | 3064 (0.14 s) | 3052 (0.94 s) | 3055 (0.63 s) | 3046 (2.87 s) | **3035** (3.26 s) | 2579 |
| dsj1000 | 24630960 | 23390662 (0.52 s) | 23238988 (3.48 s) | 23347054 (2.26 s) | 23185219 (10.18 s) | **23157500** (17.74 s) | 18660188 |

The sliding schedule is a real, consistent improvement here: 0.4% on `a280`, 0.65% on
`dsj1000`, 1.8% on `kroA100`, for 7x to 9x the runtime. It also widens the window's reach
without the extra states, which is why `slide(14)` beats `tiled(16)` at 1.5x the time on
`dsj1000` (23238988 against 23347054).

Every variant still sits about 25% above the optimum on `dsj1000`. That is the family's
ceiling, not this candidate's failure: the shipped `popmusic` is at +25.4% on the same
instance. The comparison that matters is against `popmusic`, and it is the next table.

### As a polish stage on a `2opt` tour

Seed tours from `teeline solve 2opt`. Times in parentheses.

| instance | `2opt` seed | +tiled W=14 | +tiled W=16 | +tiled W=18 | +slide W=14 | +slide W=16 |
| --- | --- | --- | --- | --- | --- | --- |
| berlin52 | 7842 | 7745 (0.02 s) | 7745 (0.10 s) | 7749 (0.37 s) | 7745 (0.13 s) | 7745 (0.65 s) |
| kroA100 | 21946 | 21929 (0.05 s) | 21834 (0.27 s) | 21834 (0.71 s) | 21834 (0.35 s) | **21562** (1.78 s) |
| a280 | 2756 | 2749 (0.11 s) | 2751 (0.47 s) | 2749 (1.91 s) | 2749 (0.65 s) | 2749 (3.34 s) |
| dsj1000 | 20529072 | 20327093 (0.51 s) | **20213814** (2.27 s) | 20277924 (6.82 s) | 20252770 (4.68 s) | 20206956 (18.07 s) |

Two things to note. The slide still wins on `kroA100` (21562 against 21834, 1.2%) at 6.7x
the time. And window size is not monotone: `tiled(18)` is worse than `tiled(16)` on
`dsj1000` (20277924 against 20213814) and on `berlin52` (7749 against 7745), because a
larger window moves the process to a different local optimum rather than a better one.

### The ceiling, measured on a `vns` tour

`teeline solve vns --seed 42` on `dsj1000` gives 18765012. Feeding that tour back:

| variant | time | result | vs seed |
| --- | --- | --- | --- |
| tiled W=14 | 0.34 s | 18758821 | −0.03% |
| tiled W=16 | 1.51 s | 18755148 | −0.05% |
| tiled W=18 | 6.73 s | 18755148 | −0.05% |
| tiled W=20 | 31.61 s | 18755148 | −0.05% |
| slide W=16 | 12.42 s | 18755148 | −0.05% |

Window 20 reorders an 18-city interior arbitrarily, about a hundred times more DP work than
window 14 (`18 * 2^18` states per window against `12 * 2^12`). Windows 16, 18 and 20 and the
slide all land on the identical tour (`tour_hash=a73384cba5f47563`), so the extra radius
changes nothing at all. A second, separately seeded `vns` tour gave 0.02% instead of 0.05%,
which is the same ceiling from a different starting point.

The same table answers the one property the band DP has that the tiling does not. In
`tiled(W)` the two endpoints of each window are pinned, so a city can only move when it
sits in an interior slot. Growing the window from 14 to 16 frees more of them and gains
3,673 units, 0.02% of the tour. Growing it further, to 20, gains nothing. Endpoint pinning
is not costing anything on a strong tour.

## Decision and reasons

**Decline as a new solver.** Three measured facts, one per slot the candidate could take.

1. **Standalone decomposition solver:** the slide improves on the shipped tiling, but only at
   7x to 9x the runtime. At `popmusic`'s own 0.5 s budget on `dsj1000` the best window
   variant is 23390662, and reaching 23238988 takes 3.5 s. Quality per second is worse than
   what the repo already ships, so it cannot take this slot.
2. **Polish on a strong tour:** a tour that is already 2-opt and or-opt local optimal gains
   0.05%, and that number does not move when the window grows from 16 to 20. The radius is
   not the binding constraint on a saturated tour, so the band DP's one difference, a larger
   simultaneous displacement rather than a new edge structure, has no room to pay.
3. **`popmusic` option:** see the next section.

Lesson 1 applies: the cheap end-to-end measurement answered the quality question, and the
bitmask-band machinery never had to be written. Lesson 15 applies too: the candidate looked
like a missing solver and turned out to be a different window schedule over an operator the
repo already ships.

The 25% standalone gap is context, not a rejection reason. `popmusic` carries the same gap;
the family's job in the catalogue is to be a decomposition template, not to chase `vns`.

### Not accepted as a `popmusic` option either

The slide is measurably better on `kroA100` (21562 against 21834, 1.2%) and marginally better
on `a280` and `dsj1000`, for 6.7x to 8x the runtime. That does not earn a stride knob across
CLI, TOML, WASM and the web client: it would move a solver that is 24 points behind the
metaheuristics and make its published rows 7x slower. Lesson 10 applies, a knob belongs in a
solver only when the benchmark shows the knob is what matters.

Recorded for a later session: if `popmusic` ever becomes load-bearing rather than a
decomposition template, `slide(14)` is the cheap upgrade. The numbers are in the two tables
above.

## Reusable findings

- The shipped `popmusic` splice and its `held_karp_path` DP are reproducible from a 250-line
  standalone file. That file is a useful harness for any future window or operator
  experiment.
- A stride-1 schedule dominates a bigger tiling at equal cost. On `dsj1000`, `slide(14)`
  reaches 23238988 in 3.5 s while `tiled(16)` needs 2.3 s for 23347054. Finer tiling buys
  more than a wider window.
- Window size is not monotone. From a `2opt` seed, `tiled(18)` produced worse tours than
  `tiled(16)` on `dsj1000` and `berlin52`. Any window-DP candidate must sweep `W`.
- A windowed local search stops adding value at 0.03% to 0.05% once the tour is 2-opt and
  or-opt local optimal. An operator that only reorders positions, without changing which
  edges exist, will land in the same place.

## Review trail

Two independent reviews, both recorded before merge.

- **Research reviewer:** decline a new solver variant, decline the `popmusic` stride option.
  Its main correction was that the 25% standalone gap is an unfair rejection reason, because
  `popmusic` carries the same gap and its published role is "beats `nn`". That correction is
  applied above: the gap is now context, and the decision rests on the ceiling and the
  budget. It also flagged that `slide(1)` is not the band DP, only its cheapest surrogate,
  so the ceiling is strong evidence rather than a proof. That is stated as such.
- **`ocr` PR review:** asked for the seed and window behind every headline number to be
  visible, for the `2opt` polish table to appear in the note rather than only in the probe
  bundle, and for the reviewer verdict to be recorded here instead of pointing at
  `lessons.md`. All three are fixed in this revision.

Evidence bundle: <https://static.tspsolver.com/evidences/balas-simonetti-dp/>. It carries
the probe, `run-evidence.sh`, the raw `results.txt` with the command behind every row, the
seed tours, and `manifest.json`. Re-running it reproduces the anchor rows and the determinism
hashes above, so the tables can be re-checked on any machine.
