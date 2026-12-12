# Guided Local Search (GLS) Explainer Design

Visual mockups and specification for the Teeline `gls` interactive explainer (`/algorithms/gls/explainer/`, GitHub issue #818), following the `guided-local-search` solver (`src/tsp/guided_local_search.rs`), `docs/algorithms/guided-local-search.md`, and `.agents/skills/explainer-workflow/SKILL.md`.

## 1. Learning Objective and Misconception

**Learning objective.** After stepping through all six stages, the visitor understands how Guided Local Search builds an edge-keyed penalty field `p_e` on high-utility edges (`c_e / (1 + p_e)`), scales penalties to the instance via `lambda = alpha * g / n`, pushes 2-opt out of a local optimum by minimizing the augmented cost `h = g + lambda * sum(p_e)` even when true cost `g` temporarily rises, tracks the best true-cost tour separately, and finishes with an unpenalized 2-opt polish.

**Misconception corrected.** A metaheuristic does **not** need random worse-tour acceptance (as simulated annealing does) to escape a local optimum. GLS is completely deterministic and accepts a worse true-cost move (`Delta g > 0`) only because removing a penalized edge lowers the augmented cost (`Delta h < 0`), while `best` is updated strictly under `argmin_g` so no penalty step can ever degrade the final tour.

## 2. Six-Stage Storyboard Mapped to Mockups

| Stage | Name | Mockup | What the visitor sees | What changes |
| --- | --- | --- | --- | --- |
| 1 | Local Optimum | `01-local-optimum.svg` (left) | Pinned 10-city 2-opt local optimum `s0 = [0,9,4,1,7,5,3,8,2,6]` with true cost `g = 814.4`, every edge labeled with Euclidean length `c_e`, and the 3 cheapest 2-opt swaps (`+14.4`, `+20.8`, `+24.6`) rejected. | Establishes that plain 2-opt is deterministically stuck because all 35 non-adjacent pairs have `Delta g > 0`. |
| 2 | Edge Utilities | `01-local-optimum.svg` (right) | Utility table `u_e = c_e / (1 + p_e)` for all 10 edges of `s0`; `(0,9)` wins uniquely at `116.7` and increments `p(0,9): 0 -> 1` under the tie-all maximum-utility rule, halving its future utility to `58.4`. | Shifts the objective from pure length `c_e` to penalty-discounted utility and introduces city-pair keying. |
| 3 | Penalty Field | `02-penalty-field.svg` | `lambda = alpha * g / n` (`22.15` to `25.06` at `alpha = 0.30`), on-tour vs. off-tour `p = 1` badges after 5 epochs, top comparison cards (`g = 748.2`, `h = 793.1`, `best = 738.2`), divergence chart, and Epoch 0..5 table. | Makes it visually obvious that `h(s)` climbs above `g(s)` whenever penalized edges remain in the tour while `best(g)` never rises. |
| 4 | Escape Move | `03-escape.svg` (left), `04-narrow.svg` | Epoch 1 penalized 2-opt move: removes `(0,9)` (`p = 1`) and `(2,6)`, adds `(0,2)` and `(6,9)`. Shows `Delta g = +20.8` (`814.4 -> 835.2`), `Delta p = -1`, `Delta h = -3.6` (`838.8 -> 835.2`), and resulting local optimum `s1` under `h` while `best` stays at `814.4`. | Proves `Delta g > 0` is accepted deterministically via `Delta h < 0`, not by random chance. |
| 5 | Best Tracking | `03-escape.svg` (middle) | Epoch 2 penalizes `(0,2)` and triggers a 3-move cascade (`+2.9 -> -54.4 -> -45.6`) to `[0,1,4,7,5,3,8,9,2,6]` (`g = 738.2`, `-9.4%`), updating `best = 738.2`. Epochs 3..5 show `g` escaping again in Ep 4 (`738.2 -> 748.2`) while `best` stays protected at `738.2`. | Separates exploration trajectory `s` (under `h`) from incumbent `best` (under `g`). |
| 6 | Final Polish | `03-escape.svg` (right) | Unpenalized 2-opt (`p = 0`) runs on `best`, confirms 0 improving moves (exact 10-city optimum `738.2`), displays the 2x3 honest stats panel, and shows post-run utilities where `(0,1)` dropped `114.0 -> 57.0` and `(5,7)` dropped `98.2 -> 49.1`. | Closes the loop: `two_opt(best)` guarantees penalties never block a genuine true-cost improvement on the returned tour. |

## 3. Interaction Model

- **What the visitor changes:**
  - **Stage pills (`1. Local Optimum` through `6. Final Polish`):** jump directly to the first frame of that stage and pause auto-playback.
  - **Playback controls (`Back`, `Step`, `Run / Pause`, `Reset`):** step frame-by-frame through utility evaluation, penalty increment, individual 2-opt moves, and final polish. Under `prefers-reduced-motion: reduce`, `Run` jumps cleanly to the final frame.
  - **`alpha` slider (the one pedagogical knob, `0.10` to `0.80`, pinned default `0.30`):** rebuilds all frames after Stage 1 from the fixed starting tour `s0`:
    - `alpha = 0.10` (`lambda = 8.14`): too gentle to unlock `+20.8` in Epoch 1; GLS must accumulate 6 penalties across `s0` before moving at Epoch 6 (`g = 828.78`).
    - `alpha = 0.30` (`lambda = 24.43`, default): immediately unlocks the Epoch 1 escape (`Delta g = +20.8, Delta h = -3.6`) and discovers `738.2` by Epoch 2.
    - `alpha = 0.80` (`lambda = 65.15`): escapes `s0` in Epoch 1, reaches `738.2` in Epoch 2, and kicks even harder out of `738.2` in Epoch 3 (`792.55`) while `best` still protects `738.2`.
- **What is pinned for reproducibility:**
  - The 10-city coordinates (`CITIES`), Euclidean unrounded distances, starting local optimum `S0`, deterministic `(i, j)` best-improvement 2-opt tie-break, tie-all max-utility rule, and `5`-epoch horizon (`alpha = 0.30` default).
  - No WASM call, no production Rust solver invocation, and no arbitrary instance uploads.

## 4. Pinned Fixture and Required Invariants

**Coordinates (`300 x 260` local coordinate space, `n = 10`):**

```ts
export const CITIES: [number, number][] = [
  [260, 195], // 0
  [150, 225], // 1
  [215, 90],  // 2
  [105, 35],  // 3
  [115, 165], // 4
  [65, 120],  // 5
  [250, 130], // 6
  [40, 215],  // 7
  [135, 70],  // 8
  [175, 115], // 9
]

export const S0 = [0, 9, 4, 1, 7, 5, 3, 8, 2, 6]
export const DEFAULT_ALPHA = 0.3
```

**Exact computed numbers (`alpha = 0.3`, unrounded Euclidean `f64` matching `src/tsp/guided_local_search.rs`):**

- **Starting 2-opt local optimum `S0`:** cost `g(S0) = 814.3957` (`814.4`).
  - Edges in tour order: `(0,9) 116.726`, `(4,9) 78.102`, `(1,4) 69.462`, `(1,7) 110.454`, `(5,7) 98.234`, `(3,5) 93.941`, `(3,8) 46.098`, `(2,8) 82.462`, `(2,6) 53.151`, `(0,6) 65.765`.
  - Smallest unpenalized 2-opt deltas on `S0` (all 35 moves `> 0`):
    1. remove `(1,7),(4,9)` -> add `(1,9),(4,7)`: `Delta g = +14.388` (`+14.4`)
    2. remove `(0,9),(2,6)` -> add `(0,2),(6,9)`: `Delta g = +20.845` (`+20.8`)
    3. remove `(2,8),(4,9)` -> add `(2,4),(8,9)`: `Delta g = +24.643` (`+24.6`)
- **Epoch 1:**
  - Unique max utility on `S0`: `(0,9)` (`u = 116.73`), `p(0,9): 0 -> 1` (`total p = 1`, `on-tour p = 1`).
  - `lambda = 0.3 * 814.3957 / 10 = 24.4319` (`24.43`).
  - `h(S0) = 814.3957 + 24.4319 * 1 = 838.8276` (`838.8`).
  - Move 1 (`i=0, j=8` on `S0`, removing `(0,9),(2,6)` and adding `(0,2),(6,9)`):
    `Delta g = +20.8450` (`+20.8`), `Delta p = -1`, `Delta h = -3.5869` (`-3.6`).
  - Post-2opt tour `s1 = [0,2,8,3,5,7,1,4,9,6]`: `g = 835.2407` (`835.2`), `h = 835.2407` (`835.2`, `on-tour p = 0`), `best = 814.4`.
- **Epoch 2:**
  - Unique max utility on `s1`: `(0,2)` (`c = 114.237`), `p(0,2): 0 -> 1` (`total p = 2`, `on-tour p = 1`).
  - `lambda = 0.3 * 835.2407 / 10 = 25.0572` (`25.06`), `h(s1) = 860.2979` (`860.3`).
  - 3-move cascade: `Delta g = +2.90` (`Delta h = -22.16`), `-54.37`, `-45.59`.
  - Post-2opt tour `s2 = [0,1,4,7,5,3,8,9,2,6]`: `g = 738.1852` (`738.2`, `-9.4%` vs `S0`), `h = 738.1852` (`738.2`), `best` updates to `738.2` (which also equals the brute-force exact 10-city optimum).
- **Epoch 3:**
  - Unique max utility on `s2`: `(0,1)` (`c = 114.018`), `p(0,1): 0 -> 1` (`total p = 3`, `on-tour p = 1`).
  - `lambda = 0.3 * 738.1852 / 10 = 22.1456` (`22.15`), `h = 760.3308` (`760.3`), `0` moves, `best = 738.2`.
- **Epoch 4:**
  - Unique max utility on `s2`: `(5,7)` (`c = 98.234`), `p(5,7): 0 -> 1` (`total p = 4`, `on-tour p = 2`).
  - `lambda = 22.1456` (`22.15`), `h(pre) = 782.4763` (`782.5`).
  - 1 move: removes `(1,4),(5,7)`, adds `(1,7),(4,5)` with `Delta g = +10.028` (`+10.0`), `Delta p = -1`, `Delta h = -12.118` (`-12.1`).
  - Post-2opt `s4 = [0,1,7,4,5,3,8,9,2,6]`: `g = 748.2133` (`748.2`), `h = 770.3589` (`770.4`, `on-tour p = 1`), `best` remains `738.2`.
- **Epoch 5:**
  - Unique max utility on `s4`: `(1,7)` (`c = 110.454`), `p(1,7): 0 -> 1` (`total p = 5`, `on-tour p = 2`).
  - `lambda = 0.3 * 748.2133 / 10 = 22.4464` (`22.45`), `h(pre) = 793.1061` (`793.1`).
  - 1 move: removes `(1,7),(4,5)`, adds `(1,4),(5,7)` with `Delta g = -10.028`, `Delta p = 0`, `Delta h = -10.028`.
  - Post-2opt `s5 = [0,1,4,7,5,3,8,9,2,6]`: `g = 738.1852` (`738.2`), `h = 783.0780` (`783.1`, `on-tour p = 2`), `best = 738.2`.
- **Final unpenalized 2-opt polish (`p = 0`):**
  - Runs on `best = [0,1,4,7,5,3,8,9,2,6]`, makes `0` moves, returns `g = 738.2` (`-76.2`, `-9.4%` vs `S0`).
  - Post-run utilities on `best`: `(3,5) = 93.9`, `(4,7) = 90.1`, `(1,4) = 69.5`, `(0,6) = 65.8`, `(8,9) = 60.2`, `(0,1) = 57.0` (`p=1`, down from `114.0`), `(2,6) = 53.2`, `(5,7) = 49.1` (`p=1`, down from `98.2`), `(2,9) = 47.2`, `(3,8) = 46.1`.

**Invariants `gls-algo.test.ts` must assert:**

1. `S0` is a valid 10-city permutation and a true-cost 2-opt local optimum (`all 35 valid 2-opt deltas > 0`, minimum `+14.38`).
2. At `alpha = 0.3`, Epoch 1 penalizes `(0,9)` uniquely (`p = 1`) and accepts a move with `Delta g > +20` and `Delta h < 0`.
3. `h(s)` equals `g(s) + lambda * sum_{e in s} p_e` at every pre-search and post-search snapshot, and `best_g` is monotone non-increasing (`814.4 -> 738.2`) even during Epoch 1 (`835.2`) and Epoch 4 (`748.2`) when `g` increases.
4. Penalties follow unordered city pairs `(min(a,b), max(a,b))` across 2-opt reversals rather than tour positions.
5. Final `polished` tour is valid, 2-optimal under `g`, and strictly cheaper than `S0` (`738.2 < 814.4`).
6. Separate unit test covers the **tie-all maximum-utility rule** (e.g., an equilateral / symmetric 4-city square where multiple edges tie for `max_utility` and all tied edges receive `+1` in one epoch) since our pinned 10-city fixture has unique maxima in Epochs 1..5.

## 5. Visual Language

Follows `docs/web-design.md` dark-theme tokens with a scoped semantic palette for GLS:

- **Surfaces & text:** canvas `#0A0A0B`, surface `#141416`, nested `#1C1C20`, hairline `#232327`, primary text `#F5F5F6`, secondary `#8A8A92`, muted `#686872`.
- **Scoped GLS edge & metric encoding:**
  - Indigo `#6366F1`: current tour edges and `g(s)` curve.
  - Amber `#F59E0B` / `#FBBF24`: penalized edges (`p=1` pill badges, solid when on-tour and contributing to `h`, dashed when off-tour), utility winner row, and `h(s)` curve.
  - Red `#F87171` (dashed): removed 2-opt edges and worsening `Delta g > 0` / rejected move readout.
  - Emerald `#22D3A5`: added 2-opt edges, improving `Delta h < 0`, and `best` true-cost tour / monotone envelope.
- **Typography:** `Inter` (`<= 600` headings) for titles and explanations; `JetBrains Mono` for tour arrays, edge lengths, utilities, `lambda`, `g`, `h`, deltas, and stats tiles.
- **Narrow layout (`390x844`):** stacks the stage pill + `alpha` tag, misconception banner, Escape map + delta strip, `2x3` stats grid, best-tour protection card, 2-row legend, and `2x2` touch controls with zero horizontal overflow.

## 6. Honesty Rule

Every length, utility, `lambda`, penalty count, `Delta g`, `Delta h`, and tour cost in the mockups and the future `gls-algo.ts` module is computed directly from the pinned 10-city coordinates using the exact GLS equations from `src/tsp/guided_local_search.rs`. No fabricated improvements, no random tie-breaks, and no benchmark tables are shown inside the explainer. Because the pinned 10-city fixture has unique max-utility edges in Epochs 1..5, the tie-all rule (`utility == max_utility`) is noted explicitly in Stage 2 and verified by a dedicated unit test in `gls-algo.test.ts`.

## 7. Risks and Open Questions

1. **Unique max utility vs. tied max utility in Epoch 1:** Our pinned 10-city fixture gives a unique max-utility edge `(0,9)` in Epoch 1, which keeps the first penalty decision visually unambiguous. A symmetric fixture (such as a square or regular ring) would trigger the tie-all rule in Stage 2 immediately, at the cost of making `Delta p` larger (`-2` or more) on the first move. Confirm during `openspec-propose` whether keeping a unique Epoch 1 winner plus a unit-test-backed note for tie-all is preferred.
2. **Showing best-tour tracking without implying monotone improvement:** In Epoch 1 (`814.4 -> 835.2`) and Epoch 4 (`738.2 -> 748.2`), the active tour `g(s)` deliberately moves *up* while `best` stays flat. The divergence chart (`02-penalty-field.svg`) and guard log (`03-escape.svg`) show all three lines (`h`, `g`, `best`) simultaneously so visitors do not assume `g` improves monotonically.
3. **Final unpenalized polish in `S0` vs. `polish_moves > 0`:** In this fixture, `best` (`738.2`) happens to already equal the exact 10-city optimum, so `two_opt(best)` performs `0` polish moves. Stage 6 should state honestly that `two_opt(best)` ran at `p = 0` and confirmed `0` moves (or note that on larger instances, a penalty can block a small `g`-improving move until the final `p = 0` polish unlocks it).
4. **Light vs. dark container on docs pages:** Existing explainers (`eax.tsx`, `popmusic.tsx`) render inside a light card (`#ffffff`) on PicoCSS docs pages while `docs/web-design.md` defines the `#0A0A0B` dark palette. Confirm before implementation whether `gls.tsx` should use CSS custom properties keyed to the docs container or match the dark canvas directly.
