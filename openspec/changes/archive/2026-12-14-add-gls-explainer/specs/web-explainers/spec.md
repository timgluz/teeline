# Spec Delta

## ADDED Requirements

### Requirement: GLS explainer is discoverable

The system SHALL serve the Guided Local Search explainer at `/algorithms/gls/explainer/`, link it from the GLS documentation page, and list it on the algorithms index.

#### Scenario: Explainer route renders

- **WHEN** a visitor opens `/algorithms/gls/explainer/`
- **THEN** the page renders the GLS explainer with its title, six stage pills, the `alpha` slider, and the playback controls

#### Scenario: Docs page links to the explainer

- **WHEN** a visitor opens `/algorithms/gls/`
- **THEN** the page shows the standard "Open interactive explainer" link to `/algorithms/gls/explainer/`

#### Scenario: Algorithms index lists the explainer

- **WHEN** a visitor opens `/algorithms/`
- **THEN** the Guided Local Search row includes an interactive explainer link

### Requirement: GLS six-stage storyboard

The GLS explainer SHALL present one pinned GLS run in six ordered stages: Local Optimum, Edge Utilities, Penalty Field, Escape Move, Cascade and Best Tracking, and Final Unpenalized Polish. The initial frame SHALL be the Local Optimum frame at the default `alpha = 0.30`, paused.

#### Scenario: Initial state shows the stuck local optimum

- **WHEN** a visitor opens the explainer
- **THEN** it shows the pinned 10-city tour `s0`, its true cost `g = 814.4`, every tour edge labelled with its length, the statement that all 35 2-opt moves raise `g`, and `lambda = 0` with `h = g`

#### Scenario: Stepping forward follows the storyboard

- **WHEN** the visitor steps from the initial frame to the last frame
- **THEN** the stage label passes through the six stages in order and never moves backwards

#### Scenario: Stepping back restores a frame

- **WHEN** the visitor steps back from any later frame
- **THEN** the explainer restores the previous frame's tour, penalties, `lambda`, `g`, `h`, `best`, and statistics exactly

#### Scenario: Stage pills jump

- **WHEN** the visitor selects a stage pill
- **THEN** the explainer jumps to that stage's first frame and pauses playback

### Requirement: GLS pinned teaching fixture

The explainer SHALL use one pinned 10-city instance with Euclidean distances, the pinned starting tour `s0 = [0,9,4,1,7,5,3,8,2,6]`, and a pinned horizon of 6 epochs. The fixture SHALL NOT be generated or searched at runtime.

#### Scenario: Starting tour is a strict 2-opt local optimum

- **WHEN** every move in the solver's 35-move 2-opt set is evaluated on `s0` with distances computed from the coordinates
- **THEN** every move has `Delta g > 0`, and the four smallest are `+14.4`, `+20.8`, `+24.6`, and `+24.8`

#### Scenario: Epoch 1 escape at the default alpha

- **WHEN** the run is simulated at `alpha = 0.30`
- **THEN** Epoch 1 uniquely penalizes `(0,9)`, and the accepted move removes `(0,9)` and `(2,6)`, adds `(0,2)` and `(6,9)`, has `Delta g = +20.8`, `Delta p = -1`, and `Delta h = -3.6`

#### Scenario: The cheapest swap does not touch the penalized edge

- **WHEN** the four cheapest swaps on `s0` are compared after `(0,9)` is penalized
- **THEN** the `+14.4` swap does not remove `(0,9)` and keeps `Delta h = Delta g`, while only the swaps that remove `(0,9)` receive `Delta p = -1`

#### Scenario: The run finds the optimum and keeps it

- **WHEN** the run is simulated at `alpha = 0.30`
- **THEN** `best` reaches `738.2` in Epoch 2, `g` rises to `748.2` in Epoch 4 while `best` stays `738.2`, and `738.2` equals the exact optimum of the 10 cities

### Requirement: GLS simulation follows the shipped move rule

The simulation SHALL apply the shipped `gls` solver's inner loop: best-improvement 2-opt under `h` over position pairs `i < j - 1` excluding `(0, n-1)`, choosing the smallest `Delta h` with ties broken by the smallest `(i, j)`, and accepting only `Delta h < -1e-9`.

#### Scenario: Smallest augmented delta wins

- **WHEN** more than one move has `Delta h < -1e-9`
- **THEN** the move with the smallest `Delta h` is applied, and among equal `Delta h` the one with the smallest `(i, j)`

#### Scenario: Same move set as the solver

- **WHEN** the moves on a 10-city tour are enumerated
- **THEN** there are exactly 35, and the closing-edge move at positions `i = 0`, `j = 9` is excluded

### Requirement: GLS simulation follows the shipped penalty rule

The simulation SHALL compute utilities `c_e / (1 + p_e)` over the current tour edges, penalize every edge whose utility equals the maximum, compute `lambda = alpha * g(s) / n` after the penalty step, key penalties by the unordered city pair, and replace `best` only when `g` is strictly lower.

#### Scenario: Penalty follows the city pair

- **WHEN** a 2-opt move reverses a segment that contains a penalized edge
- **THEN** the edge keeps its penalty, because penalties are keyed by the city pair and not by tour position

#### Scenario: Tied maximum utilities are all penalized

- **WHEN** several tour edges tie for the maximum utility
- **THEN** every tied edge gets `+1` in the same epoch; the pinned fixture never ties, so this branch is covered by a unit test on a symmetric four-city square and named in the Edge Utilities copy

#### Scenario: Equal cost does not replace best

- **WHEN** an epoch ends with `g` equal to `best` but not strictly lower
- **THEN** `best` is not replaced and the frame says the tour equals `best` rather than improving it

### Requirement: GLS edge utilities stage

The Edge Utilities stage SHALL rank every edge of the current tour by `u_e = c_e / (1 + p_e)`, mark the maximum, apply the penalty, and show how the penalty halves that edge's future utility.

#### Scenario: Utility winner is shown with its arithmetic

- **WHEN** the visitor reaches the Edge Utilities stage at any `alpha`
- **THEN** the table lists all 10 edges of `s0`, `(0,9)` is marked as the unique maximum at `116.73`, its penalty moves from `0` to `1`, and its future utility is shown as `116.73 / (1 + 1) = 58.36`

#### Scenario: Tie-all rule is stated

- **WHEN** the Edge Utilities stage is shown
- **THEN** the copy states that every edge tied for the maximum utility is penalized in the same epoch

### Requirement: GLS penalty field and candidate-swap arithmetic

The Penalty Field stage SHALL show `lambda = alpha * g / n` with its operands, the augmented cost `h = g + lambda * sum(p_e)` over the on-tour penalties, and a candidate-swap strip whose rows show `Swap`, `Delta g`, `lambda * Delta p`, `Delta h`, and a verdict, with the identity `Delta h = Delta g + lambda * Delta p` visible.

#### Scenario: Lambda and h are derived

- **WHEN** the visitor reaches the Penalty Field stage at `alpha = 0.30`
- **THEN** the explainer shows `lambda = 0.30 * 814.4 / 10 = 24.43` and `h = 814.4 + 24.43 * 1 = 838.8`, with `h` drawn above `g`

#### Scenario: The refund is selective

- **WHEN** the candidate-swap strip is shown on the Penalty Field or Escape Move stage at `alpha = 0.30`
- **THEN** the `+14.4` and `+24.6` rows show `lambda * Delta p = 0`, the `+20.8` row shows `-24.43` and `Delta h = -3.6` with verdict `selected`, and the `+24.8` row shows `-24.43` and `Delta h = +0.3` with verdict `rejected`

#### Scenario: Local Optimum shows true cost only

- **WHEN** the candidate-swap strip is shown on the Local Optimum stage
- **THEN** each row shows its `Delta g` with verdict `rejected`, and the penalty columns read `0` because no edge is penalized yet

### Requirement: GLS escape move is deterministic

The Escape Move stage SHALL draw the removed and added edges of each Epoch 1 move, show the move's arithmetic `Delta h = Delta g + lambda * Delta p` with its operands, and state that the move is chosen by the deterministic best-improvement rule rather than by chance.

#### Scenario: A worse true-cost move is accepted

- **WHEN** the visitor reaches the Escape Move stage at `alpha = 0.30`
- **THEN** the explainer shows `Delta h = +20.8 + 24.43 * (-1) = -3.6`, `h` falling from `838.8` to `835.2`, `g` rising from `814.4` to `835.2`, and `best` staying `814.4`

#### Scenario: No escape when lambda is too small

- **WHEN** the visitor reaches the Escape Move stage at an `alpha` whose Epoch 1 has no move with `Delta h < 0`
- **THEN** the explainer draws no replacement edges, shows the smallest refunded `Delta h` with its sign, and states that this epoch makes no move

### Requirement: GLS keeps best separate from the current tour

The Cascade and Best Tracking stage SHALL step through Epochs 2 to 6 one penalty or move at a time and SHALL show the current tour `s`, its `g` and `h`, and `best` as separate values. A `g` / `h` / `best` chart SHALL plot one point per epoch end, starting from `s0`.

#### Scenario: Cascade reaches the optimum

- **WHEN** the visitor steps through Epoch 2 at `alpha = 0.30`
- **THEN** the explainer penalizes `(0,2)`, applies three moves with `Delta g` of `+2.9`, `-54.4`, and `-45.6`, ends at `g = 738.2` (`-9.4%` against `s0`), and updates `best` to `738.2`

#### Scenario: Current tour rises while best holds

- **WHEN** the visitor reaches the end of Epoch 4 at `alpha = 0.30`
- **THEN** `g` reads `748.2`, `best` reads `738.2`, and the chart shows the `g` line above the flat `best` line

#### Scenario: Zero-move epochs keep the frame sequence clean

- **WHEN** an epoch in Stage 5 makes no move
- **THEN** it shows its penalty frame followed directly by its close frame, with no `no-move` frame; `no-move` is shown only in Stage 4 when Epoch 1 makes zero moves

#### Scenario: Best never rises

- **WHEN** any two consecutive frames are compared at any `alpha`
- **THEN** `best` in the later frame is less than or equal to `best` in the earlier frame

### Requirement: GLS final unpenalized polish

The Final Unpenalized Polish stage SHALL run 2-opt on `best` with every penalty treated as `0`, report the number of moves it makes, and show the final tour, its cost, its change against `s0`, and the post-run utilities of the final tour's edges with their penalties.

#### Scenario: Honest zero-move polish

- **WHEN** the visitor reaches the Final Unpenalized Polish stage at `alpha = 0.30`
- **THEN** the explainer states that the polish ran at `p = 0` and made 0 moves, reports the final cost `738.2` (`-76.2`, `-9.4%` against `s0`), and explains that the polish exists because a penalty can block a true-cost improvement during the search

#### Scenario: Post-run utilities show the penalty effect

- **WHEN** the final frame is shown at `alpha = 0.30`
- **THEN** the utility table shows `(0,1)` at `57.0` (from `114.0`), `(5,7)` at `49.1` (from `98.2`), and `(3,5)` at `47.0` (from `93.9`), each with `p = 1`, and lists the off-tour penalized edges separately

#### Scenario: Polish frames use the polished tour without penalties

- **WHEN** the Final Unpenalized Polish stage is shown at any `alpha`
- **THEN** the `polish` and `summary` frames use the polished tour as the current tour, set `lambda = 0` so `h = g`, and retain the post-run penalty map for the total penalty count and the post-run utility table

#### Scenario: Polish improvement branch is unit tested

- **WHEN** the pinned fixture never produces a polish move at any slider value
- **THEN** a unit test covers a synthetic case where a penalty blocks a true-cost improvement under `h` and the unpenalized polish applies it

### Requirement: GLS alpha slider rebuilds the epochs

The explainer SHALL offer an `alpha` slider from `0.10` to `0.80` in steps of `0.05`, default `0.30`. The instance, `s0`, distances, move tie-break, tie-all rule, and 6-epoch horizon SHALL stay pinned. Changing `alpha` SHALL pause playback and rebuild the frames from the first Penalty Field frame onward; the Local Optimum and Edge Utilities frames are the same for every `alpha`.

#### Scenario: Change on a later stage rebuilds

- **WHEN** the visitor changes `alpha` on the Penalty Field stage or later
- **THEN** playback pauses, the explainer returns to the first Penalty Field frame, and the following frames follow the new `alpha`

#### Scenario: Change on an early stage keeps the position

- **WHEN** the visitor changes `alpha` on the Local Optimum or Edge Utilities stage
- **THEN** playback pauses and the current frame stays, because those frames use `lambda = 0` and do not depend on `alpha`

#### Scenario: Weak penalties stall, then escape

- **WHEN** the visitor sets `alpha = 0.10` and runs to the end
- **THEN** `lambda = 8.14` in Epoch 1, Epochs 1 to 5 make no move, Epoch 6 removes two penalized edges with `Delta g = +14.4`, `Delta p = -2`, and `Delta h = -1.9` to reach `g = 828.8`, and the final cost is `814.4` with the copy stating that no improvement on `s0` was found within 6 epochs

#### Scenario: Strong penalties kick out of the optimum

- **WHEN** the visitor sets `alpha = 0.80` and runs to the end
- **THEN** `lambda = 65.15` in Epoch 1, `best` reaches `738.2` in Epoch 2, Epoch 3 moves `g` up to `792.6` while `best` stays `738.2`, and the final cost is `738.2`

### Requirement: GLS candidate-swap inspection

Each candidate-swap row SHALL be an operable control. Hovering, focusing, or activating a row SHALL preview that swap's removed and added edges on the map and its arithmetic, without changing the playback position, the tour, or the statistics.

#### Scenario: Inspected swap is previewed

- **WHEN** the visitor activates the `+14.4` row on the Penalty Field stage
- **THEN** the map previews removal of `(1,7)` and `(4,9)` and addition of `(1,9)` and `(4,7)` as a labelled preview, the row shows `Delta h = +14.4` and `rejected`, and the frame index, `g`, `h`, and `best` do not change

#### Scenario: Rows are keyboard operable

- **WHEN** a visitor uses only the keyboard
- **THEN** each row can be focused and activated, exposes its pressed state, and its details reach the screen-reader summary

### Requirement: GLS statistics are honest

Every length, utility, `lambda`, penalty count, delta, and cost SHALL be computed from the pinned coordinates and the simulation trace. The statistics panel SHALL always show `g`, `h`, `best`, `lambda`, the on-tour penalty sum and count, the total penalty count, and the epoch. The final payoff SHALL be computed once per `alpha` and every surface that reports it SHALL read that value.

#### Scenario: h identity holds on every frame

- **WHEN** any frame is shown
- **THEN** the displayed `h` equals `g + lambda * (on-tour penalty sum)` for that frame's `lambda`

#### Scenario: Final payoff agrees across surfaces

- **WHEN** the final frame is shown at `alpha = 0.30`, `0.10`, or `0.80`
- **THEN** the statistics panel, the final comparison line, the chart's last `best` point, and the live summary report the same final cost and the same change against `s0`, and zero-valued changes render as `0.0` and `0.0%`, never `-0.0`

#### Scenario: Off-tour penalties are retained but not counted in h

- **WHEN** a penalized edge has left the current tour
- **THEN** it is drawn as an off-tour penalty with its badge, it counts in the total penalty count, and it does not count in the on-tour sum used by `h`

#### Scenario: No fabricated numbers

- **WHEN** any number is displayed
- **THEN** it equals the value recomputed from the fixture and the trace, and no number, verdict, or move count is typed into the copy

### Requirement: GLS controls are accessible

The GLS-specific controls SHALL be operable and announced: the `alpha` slider is a labelled native range input whose value is announced, the swap rows are buttons with a pressed state, and the polite live summary names the stage, epoch, penalized edge, move arithmetic, `g`, `h`, and `best`.

#### Scenario: Slider is labelled

- **WHEN** a screen reader focuses the `alpha` slider
- **THEN** it announces the label and the current value, and arrow keys change the value by `0.05`

#### Scenario: Live summary names the frame

- **WHEN** the frame changes
- **THEN** the polite live summary names the stage, the epoch, the edge penalized or the move applied with its `Delta g`, `Delta p`, and `Delta h`, and the current `g`, `h`, and `best`

#### Scenario: Narrow viewport

- **WHEN** the explainer is shown at 320 px and at 390 px wide
- **THEN** the map, swap strip, statistics, chart, and controls stack in one column and the page does not scroll horizontally

### Requirement: GLS simulation is deterministic

The simulation SHALL be a pure function of the pinned fixture and `alpha`. Building the frames twice for the same `alpha` SHALL produce identical frames, and the simulation SHALL NOT call WASM or the Rust solver.

#### Scenario: Repeat builds are equal

- **WHEN** the frames for the same `alpha` are built twice
- **THEN** the two frame lists are deep-equal

#### Scenario: No solver or WASM import

- **WHEN** the GLS simulation module's imports are inspected
- **THEN** it imports neither `teeline-wasm` nor any generated solver binding
