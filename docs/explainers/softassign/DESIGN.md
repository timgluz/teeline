# Softassign / Sinkhorn Relaxation Explainer Design

Visual mockups for the Teeline `softassign` interactive explainer (`relaxation` family, shipped in PR #887). These wireframes define the storyboard, pinned 8-city fixture, matrix heatmap representation, and honest statistics contract before opening an OpenSpec change.

## 1. Learning Objective and Misconception

**Learning objective.** After stepping through all five stages, the visitor understands how Softassign converts a discrete TSP tour problem into a continuous doubly stochastic matrix inside the Birkhoff polytope, sharpens it through annealed Sinkhorn row and column normalization, rounds the cooled matrix via exact assignment to a cycle cover, and repairs the subtours into a single valid tour via greedy successor swaps.

**Misconception corrected.** Rounding a doubly stochastic relaxation does **not** automatically produce a valid TSP tour, and the subtour patcher is **not** a full 2-opt local search. Exact assignment returns a permutation (a cycle cover that often contains multiple disjoint subtours), and `succ.swap(a, b)` can only rewire outgoing successors without reversing a segment.

## 2. Five-Stage Storyboard

| Stage | Name | Mockup | What the visitor sees | What changes |
| --- | --- | --- | --- | --- |
| 1 | Permutation Matrix | `01-relaxation.svg` (left) | Pinned 8-city layout with initial input tour `[0,1,2,3,4,5,6,7]` (cost `857.1`) paired with its `8x8` binary permutation matrix `P` (`P[i, succ[i]] = 1`, zero diagonal). | Establishes the bijection between a discrete tour and a permutation matrix with self-loops excluded. |
| 2 | Sinkhorn Relaxation | `01-relaxation.svg` (right) | Continuous `8x8` matrix `M` at `tau_0 = 110.45` (`cmax / 2`) after 1 Sinkhorn sweep, with row sums (`0.95` to `1.04`) and column sums (`1.00`) updating via alternating log-sum-exp passes (`u_i`, `v_j`), plus the 20-step geometric schedule strip. | Discrete `{0,1}` constraints relax into `[0,1]` inside the Birkhoff polytope `B_n` while keeping the diagonal locked to `0`. |
| 3 | Annealing | `02-annealing.svg` | Three side-by-side matrix snapshots at Hot (`step 1/20, tau=110.45`), Warm (`step 5/20, tau=18.38`), and Cold (`step 20/20, tau=0.0221`), transition arrows (`u_i, v_j` normalization), a log-scale cooling curve, and a geometric Birkhoff polytope inset. | Cooling drives mass from diffuse uniform-like weights (`max 0.26`) to cluster blocks (`max 0.74`) and finally a sharp block-diagonal matrix (`0.50/0.50` on the two 3-cycles, `1.00` on the 2-cycle). |
| 4 | Hungarian Rounding | `03-rounding-patching.svg` (left) | Exact Hungarian assignment on `-M` (diagonal penalized at `1e9`) produces `succ = [1,2,0,5,3,4,7,6]`: 3 colored cycles (`C1: 0->1->2->0`, `C2: 3->5->4->3`, `C3: 6<->7`) on the city layout with total cover cost `589.9` (`92.7%` of exact opt `636.2`). | Continuous midpoint `0.5*P_cw + 0.5*P_ccw` snaps to a discrete corner of `B_n`, revealing that a permutation matrix is generally a multi-cycle cover, not one tour. |
| 5 | Subtour Patching | `03-rounding-patching.svg` (middle & right), `04-narrow.svg` | Cheapest successor swap (`swap(1,6)`, `Delta = +104.6`) highlighted and applied to leave 2 cycles (`694.5`), then Merge 2 (`swap(1,5)`, `Delta = -6.8`) produces the single tour `[0,1,4,3,5,7,6,2]` at cost `687.7` (`+8.1%` gap vs exact opt `636.2`). | Highlights the locked amber detour `1->4->3->5`, paired with the explicit callout that `succ.swap` cannot reverse `C2` (`3->5->4` into `3->4->5`) and ships with no 2-opt polish. |

## 3. Interaction Model

- **What the visitor changes:**
  - **Stage navigation:** 5 stage pills (`1. Permutation Matrix` through `5. Subtour Patching`) jump directly to the first frame of that stage and pause playback.
  - **Playback controls:** `Back`, `Step`, `Run / Pause`, and `Reset` advance or rewind frame-by-frame across sweeps, cooling snapshots, rounding, and each merge step. Respects `prefers-reduced-motion` by jumping to the final frame on `Run`.
  - **Schedule inspection (Stage 2–3):** Stepping through selected schedule checkpoints (Hot, Warm, Cold) or toggling between row-pass / column-pass subframes updates `M`, the `Row Sum` and `Col Sum` readouts, and the active marker on the temperature strip.
- **What is pinned for reproducibility:**
  - The 8-city coordinates (`CITIES`), Euclidean distance matrix (`cmax = 220.91`), initial input order `[0..7]`, and default schedule (`tau_steps = 20`, `sinkhorn_sweeps = 16`) are pinned constants.
  - No runtime solver or WASM call, no arbitrary uploaded instances, and no benchmark table fabrication.

## 4. Pinned Fixture and Required Invariants

**Coordinates (`300 x 260` local viewBox):**

```ts
const CITIES = [
  { x: 48,  y: 58  }, // 0 (Cluster C1)
  { x: 108, y: 42  }, // 1 (Cluster C1)
  { x: 80,  y: 108 }, // 2 (Cluster C1)
  { x: 190, y: 68  }, // 3 (Cluster C2)
  { x: 250, y: 50  }, // 4 (Cluster C2)
  { x: 232, y: 116 }, // 5 (Cluster C2)
  { x: 86,  y: 198 }, // 6 (Cluster C3)
  { x: 186, y: 212 }, // 7 (Cluster C3)
]
```

**Exact computed numbers (verified against the algorithm in `src/tsp/softassign.rs`):**

- `cmax = 220.91`, `tau_max = 110.45`, `tau_min = 0.0221`.
- Initial input tour `[0,1,2,3,4,5,6,7]`: cost `857.1` (`+34.7%` vs optimum).
- Rounded cover (`succ = [1,2,0,5,3,4,7,6]`): 3 cycles `C1=[0,1,2]` (`193.2`), `C2=[3,5,4]` (`194.8`), `C3=[6,7]` (`202.0`); cover cost `589.9` (`92.7%` of exact opt).
- Merge 1 (`swap(1,6)`): removes `(1->2)` and `(6->7)`, adds `(1->7)` and `(6->2)`, `Delta = +104.6`, cover cost `694.5`, 2 cycles remain (`[0,1,7,6,2]` and `[3,5,4]`).
- Merge 2 (`swap(1,5)`): removes `(1->7)` and `(5->4)`, adds `(1->4)` and `(5->7)`, `Delta = -6.8`, final tour `[0,1,4,3,5,7,6,2]`, cost `687.7`.
- Exact 8-city optimum (`[0,1,3,4,5,7,6,2]`): cost `636.2`.
- Optimality gap of final tour: `+8.1%` (`+51.6`).

**Invariants `softassign-algo.test.ts` must assert:**

1. `M` is finite, non-negative, has exact `0` on the diagonal `i == j`, and converges to row/column sums within `1e-9` of `1.0` at Cold (`k = 19`).
2. Rounding forbids self-loops and returns a valid permutation of length 8.
3. The rounded cover has **exactly 3 cycles** (`3 + 3 + 2` cities) with cover cost strictly below the exact TSP optimum.
4. Greedy patching requires **exactly 2 merges** and ends in 1 valid tour whose cost (`687.7`) is strictly greater than the exact 8-city optimum (`636.2`), directly demonstrating the non-reversing successor-swap limitation.
5. Every displayed matrix entry, row/column sum, edge delta, and tour cost matches the deterministic simulation output.

## 5. Visual Language

Follows `docs/web-design.md` dark-theme tokens with a scoped categorical palette for cycles:

- **Surfaces & text:** canvas `#0A0A0B`, card `#141416`, nested `#1C1C20`, hairline `#232327`, primary text `#F5F5F6`, secondary `#8A8A92`.
- **Heatmap ramp (`M[i,j] in [0,1]`):** diagonal excluded `#101013` with `x` mark; off-diagonal indigo ramp `#16161B` (`0.00`) -> `#2C3066` (`0.20`) -> `#4F46E5` (`0.50`) -> `#6366F1` (`0.75`) -> `#A5B4FC` (`1.00`).
- **Cycle cover & patching strokes:** `C1` sky `#38BDF8`, `C2` (and locked detour `1->4->3->5`) amber `#F59E0B`, `C3` violet `#A78BFA`, removed edges dashed red `#F87171`, added bridges emerald `#22D3A5`, final tour indigo `#6366F1`.
- **Badges & stats:** `JetBrains Mono` for all matrix cells, `Row Sum` / `Col Sum` readouts (`#22D3A5` when within `0.002` of `1.00`, `#FBBF24` while normalizing), tour costs, and `+8.1%` gap (`#F87171`).
- **Narrow layout (`390x844`):** stacks the stage banner, side-by-side `Cover -> Final` mini-maps, `2x3` stats grid, honest limitation callout, 2-row legend, and `2x2` touch controls without horizontal overflow.

## 6. Honesty Rule and Patcher Limitation

Every number in the mockups and the future `softassign-algo.ts` module is computed directly from the pinned 8-city coordinates. The explainer never claims Softassign finds the optimal tour and never ships a hidden 2-opt polish. Instead, Stage 5 makes the patcher's two constraints explicit:

1. **Greedy and order-dependent:** `cheapest_merge` scans cycle pairs in lowest-city-id order and commits to the first cheapest `(a, b)` swap without lookahead.
2. **Cannot reverse a segment:** `succ.swap(a, b)` only swaps outgoing pointers, so when `C2` rounds as `3 -> 5 -> 4 -> 3`, patching cannot reverse the 3-cycle to `3 -> 4 -> 5` and leaves a visible `+8.1%` detour (`1 -> 4 -> 3 -> 5`).

## 7. Risks and Open Questions

1. **Symmetry tie-break on `C2` (`3->5->4` vs `3->4->5`):** Because `C` is symmetric, the Cold matrix assigns `0.50` to both directions of `C2`. In `softassign.rs`, Hungarian breaks the zero-gap tie deterministically via scan order; `softassign-algo.ts` must either mirror the exact Jonker-Volgenant / Kuhn-Munkres scan order of `src/tsp/assignment.rs` or slightly perturb one coordinate by `0.5px` if needed so JavaScript `float64` rounding never flips `C2` to `3->4->5` across engines (which would collapse the `8.1%` teaching gap to `0%`).
2. **Light vs. dark container on docs pages:** Existing explainers (`eax.tsx`, `popmusic.tsx`) render inside a white card (`#ffffff`) on PicoCSS docs pages while `docs/web-design.md` defines the `#0A0A0B` dark theme used by the main app. Before `openspec-propose`, confirm whether new explainers should keep the dark token palette or support the docs light surface.
3. **Interactive sweep granularity:** Stage 2 shows `Sweep 1 of 16` so row sums visibly differ from `1.00` (`0.95` to `1.04`). Decide in `softassign-algo.ts` whether the visitor steps through sweeps `1, 2, 16` at `tau_0` or scrubs the 20 temperature steps directly, to keep total frame count concise (around 12 to 16 frames total).
