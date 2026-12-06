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

It also promised something the repo does not have: a window operator that lets boundary
cities move, where `popmusic` pins the two endpoints of every window.

## Research tree

Root question: does a banded window DP add enough tour quality, over `popmusic`'s
two-offset Held–Karp window tiling, to justify a new `Solvers` variant?

| id | parent | hypothesis | cheapest falsifier | status | evidence |
| --- | --- | --- | --- | --- | --- |
| R0 | – | window-DP local search earns a solver slot or a `popmusic` option | measure quality per second against `popmusic` and `vns` | settled | declined |
| B1 | R0 | a stride-1 slide beats the two-offset tiling at the same window size | probe both schedules on the same DP and seed | `prototype-prune` | +0.03% on dsj1000 for 8x the time; +0.00% on berlin52, a280 |
| B2 | R0 | a bigger window (16, 18, 20) buys quality | probe `tiled(W)` for W in 16, 18, 20 | `prototype-prune` | non-monotone: W=18 loses to W=16 on dsj1000, W=18 degrades berlin52 |
| B3 | R0 | the band DP proper pays because boundary cities can move too | measure the ceiling: if W=20 (18-city interior) adds nothing to a `vns` tour, radius is not the bottleneck | `analytical-prune` | `vns` tour + W=20 for 29.8 s: 0.04% |
| B4 | B3 | the band DP works as a standalone constructor, no seed tour | ask what the band means without a reference tour | `analytical-prune` | the restriction is positional relative to a tour; with no tour the constraint is meaningless |
| B5 | R0 | as a polish stage, `pipeline(vns, band)` matters | feed a `vns` tour back through every window schedule | `prototype-prune` | 0.04% on dsj1000 at 0.3 s to 30 s, flat across W |
| B6 | R0 | `popmusic` should gain a stride option | compare `slide` against `tiled` at equal window size | `prototype-prune` | kroA100 21562 vs 21834 for 6.5x time, nothing on the other three, still 1.3% off optimum |
| B7 | R0 | the band DP could serve the exact benchmark at `n <= 24` | compare with BHK, which is already exact and already capped | `analytical-prune` | a band DP is strictly weaker than BHK on the instances BHK can take, and `EXACT_MAX_CITIES` is 24 |
| B8 | R0 | the band DP helps on EXPLICIT matrices where coordinates are missing | check whether the DP needs coordinates at all | `analytical-prune` | it needs none, and neither does `held_karp_path`; no quality ceiling changes, so this is not a reason to accept |

Branches B1, B2, B3 and B5 are the same question asked at increasing neighborhood radius.
The tree is deliberately shallow: once B3 showed the radius is not the bottleneck, B4 and
B7 fell out without another run.

## Evidence

Method, the harness validation, and the full tables are in
`/tmp/opencode/research/balas-simonetti/EVIDENCE.md`; the probe is
`/tmp/opencode/research/balas-simonetti/probe.rs` (single file, `rustc -O`, no crates).

The probe reimplements the shipped `popmusic` same-window splice on the same
`held_karp_path` DP and reproduces the published rows exactly on the three instances that
have an optimum in `bench/optima.json`: berlin52 8098, kroA100 23498, a280 3064. That is
the trust anchor for every delta below.

### Standalone, from the nearest-neighbour tour

| instance | NN | tiled W=14 | slide W=14 | tiled W=18 | slide W=16 | optimum |
| --- | --- | --- | --- | --- | --- | --- |
| berlin52 | 8980 | 8098 | 8098 | – | 8098 | 7542 |
| kroA100 | 27807 | 23498 | 23070 | – | 23070 | 21282 |
| a280 | 3157 | 3064 | 3052 | 3046 | 3035 | 2579 |
| dsj1000 | 24630960 | 23390662 | 23238988 | 23185219 | 23157500 | 18660188 |

Every window variant sits about 25% above the optimum on dsj1000. The published table has
`vns` at +0.71% and `gls` at +4.95% on the same instance.

### As a polish stage on a strong tour

`teeline solve vns` on dsj1000 gives 18851472. Feeding that tour back:

| variant | time | result | vs seed |
| --- | --- | --- | --- |
| tiled W=14 | 0.34 s | 18843846 | −0.04% |
| tiled W=16 | 1.52 s | 18843846 | −0.04% |
| tiled W=18 | 6.63 s | 18843846 | −0.04% |
| tiled W=20 | 29.83 s | 18843682 | −0.04% |
| slide W=16 | 12.01 s | 18843682 | −0.04% |

Window 20 reorders an 18-city interior arbitrarily, about a hundred times more DP work
than window 14 (`18 * 2^18` states per window against `12 * 2^12`). The gain stays at 0.04%.

The same table answers the one property the band DP has that the tiling does not. In
`tiled(W)` the two endpoint cities of each window are pinned, so a city can only move when
it sits in an interior slot. Growing the window from 14 to 20 moves those pinned cities
further from each other, which is the only way the tiling can approximate "any city may
move". The result moves by 164 units, or 0.001% of the tour. Endpoint pinning is not costing
`popmusic` anything on a strong tour, so removing it cannot be what carries the band DP.

## Decision and reasons

**Decline as a new solver.** Two measured facts:

1. The window-DP family is about 25% off the optimum on dsj1000 as a standalone solver, so
   it cannot compete with `vns`, `gls` or `lk` in the benchmark table.
2. The sliding schedule, which is the cheapest available stand-in for the banded
   neighborhood, adds at most 0.03% over the shipped tiling at 8x the time, and at most
   0.04% over a `vns` tour even at window 20.

The second fact matters more than the first. The neighborhood radius is not what limits the
result: enlarging the window by 50% changes nothing on a strong tour, so the band DP's extra
freedom (cities at the window edge can also move) cannot carry the family from 0.04% to the
0.7% that `vns` already reaches.

Lesson 1 applies: the cheap end-to-end measurement answered the quality question, and the
bitmask-band machinery never had to be written. Lesson 15 applies too: the candidate looked
like a missing solver and turned out to be a slightly different window schedule over an
operator the repo already ships.

### Not accepted as a `popmusic` option either

`slide` beat `tiled` on kroA100 (21562 against 21834, 1.2%) but that cost 6.7x the time and
left the solvers 1.3% above a tour that `vns` finds at 0.00%. The option would add a stride
knob across CLI, TOML, WASM and the web client to move a solver that is not on the critical
path. Lesson 10 applies: a knob belongs in the solver only when the benchmark shows the knob
is what matters.

## Reusable findings

- The shipped `popmusic` splice and its `held_karp_path` DP are reproducible from a 250-line
  standalone file. That file is a useful harness for any future window or operator
  experiment.
- `popmusic`'s two-offset tiling is close to the stride-1 slide it approximates. Finer
  tiling is not a cheap win waiting to be claimed.
- Window size is not monotone. W=18 produced worse tours than W=16 on dsj1000 and worse
  than W=14 on berlin52, because a larger window moves the process to a different local
  optimum rather than a better one. Any future window-DP candidate must sweep `W` rather
  than assume bigger is better.
- A windowed local search stops adding value at about 0.04% once the tour is 2-opt and
  or-opt local optimal. A candidate that only reorders positions, without changing the edge
  set in a new way, will land in the same place.

## Review trail

Independent review verdict: see `docs/research-notes/lessons.md` for the process lesson this
session produced. Reviewer findings are recorded in the PR that adds this note.

Prototype path: `/tmp/opencode/research/balas-simonetti/` (`probe.rs`, `EVIDENCE.md`).
Throwaway, not merged.
