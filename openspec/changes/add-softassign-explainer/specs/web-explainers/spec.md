# Spec Delta

## ADDED Requirements

### Requirement: Softassign explainer is discoverable

The system SHALL serve the Softassign explainer at `/algorithms/softassign/explainer/`, link it from the Softassign documentation page, and list it on the algorithms index.

#### Scenario: Explainer route renders

- **WHEN** a visitor opens `/algorithms/softassign/explainer/`
- **THEN** the page renders the Softassign explainer with its title, five stage pills, the tie-break selector, and the playback controls

#### Scenario: Docs page links to the explainer

- **WHEN** a visitor opens `/algorithms/softassign/`
- **THEN** the page shows the standard "Open interactive explainer" link to `/algorithms/softassign/explainer/`

#### Scenario: Algorithms index lists the explainer

- **WHEN** a visitor opens `/algorithms/`
- **THEN** the Softassign row includes an interactive explainer link

### Requirement: Softassign five-stage storyboard

The Softassign explainer SHALL present one pinned run in five ordered stages: Permutation Matrix, Sinkhorn Relaxation, Annealing, Hungarian Rounding, and Subtour Patching. The initial frame SHALL be the Permutation Matrix frame in the default tie-break mode, paused.

#### Scenario: Initial state shows the binary permutation matrix

- **WHEN** a visitor opens the explainer
- **THEN** it shows the 8-city layout with the input tour `[0,1,2,3,4,5,6,7]` at cost `857.1` and the `8 x 8` matrix `P` with exactly one `1` per row and column at `P[i, (i+1) mod 8]`, every other entry `0`, and the diagonal marked as excluded

#### Scenario: Stepping forward follows the storyboard

- **WHEN** the visitor steps from the initial frame to the last frame
- **THEN** the stage label passes through the five stages in order, never moves backwards, and the run has 14 frames in each tie-break mode

#### Scenario: Stepping back restores a frame

- **WHEN** the visitor steps back from any later frame
- **THEN** the explainer restores the previous frame's matrix, sums, temperature marker, cover, costs, statistics, and live summary exactly

#### Scenario: Stage pills jump

- **WHEN** the visitor selects a stage pill
- **THEN** the explainer jumps to that stage's first frame and pauses playback

### Requirement: Softassign pinned teaching fixture

The explainer SHALL use one pinned 8-city instance in a `300 x 260` layout with three clusters `{0,1,2}`, `{3,4,5}`, `{6,7}`, unrounded Euclidean distances, the input order `[0..7]`, and the solver's default schedule `tau_steps = 20`, `sinkhorn_sweeps = 16`. The fixture SHALL NOT be generated, searched, or verified by enumeration at runtime.

#### Scenario: Schedule constants follow from the distances

- **WHEN** the distances are computed from the pinned coordinates
- **THEN** the largest off-diagonal distance is `cmax = 220.91`, `tau_0 = cmax / 2 = 110.45`, `tau_min = cmax / 10000 = 0.0221`, and the schedule has 20 geometric steps from `tau_0` to `tau_min`

#### Scenario: The optimum is pinned, not searched

- **WHEN** the explainer reports the exact optimum
- **THEN** it reads the pinned value `636.2` for the tour `[0,1,3,4,5,7,6,2]`, and a unit test, not the shipped module, confirms by exhaustive enumeration that no 8-city tour is shorter

### Requirement: Softassign Sinkhorn relaxation stage

The Sinkhorn Relaxation stage SHALL show three frames at `tau_0`: after the sweep 1 row pass, after the sweep 1 column pass, and after sweep 16. Each frame SHALL show `M`, every row and column sum, the log-sum-exp update applied, and the excluded diagonal. `M` SHALL derive from the distance matrix with zero initial potentials, never from normalizing `P` or the input tour.

#### Scenario: Relaxation starts from distance weights, not from P

- **WHEN** the relaxation is computed with zero initial potentials
- **THEN** the weights before the first update equal `exp(-C_ij / tau_0)` off the diagonal, with entries `0.135` to `0.584` and row sums `1.859` to `2.702`, which differ from `P`, and the row-pass frame equals those weights with each row rescaled to sum to `1`

#### Scenario: Input tour does not affect the relaxation

- **WHEN** the frames are built with a different tour on the Permutation Matrix frame
- **THEN** every Sinkhorn, Annealing, and Hungarian Rounding frame is unchanged, and the row-pass copy states that `M` is built from the distances rather than by normalizing `P`

#### Scenario: Row pass normalizes rows only

- **WHEN** the visitor reaches the sweep 1 row-pass frame
- **THEN** every row sum reads `1.000`, the column sums range from `0.810` to `1.209`, the largest entry is `0.273`, and the copy names the `u_i` row update

#### Scenario: Column pass normalizes columns and unbalances rows

- **WHEN** the visitor steps to the sweep 1 column-pass frame
- **THEN** every column sum reads `1.000`, the row sums range from `0.952` to `1.037`, and the copy names the `v_j` column update

#### Scenario: Sixteen sweeps balance both

- **WHEN** the visitor reaches the sweep 16 frame
- **THEN** every row and column sum reads `1.000` and the largest entry is `0.258`

#### Scenario: Frames are point-in-time

- **WHEN** the row-pass frame is shown
- **THEN** its matrix and sums use the updated `u` with the previous `v`, and no value from the column pass or a later sweep appears on it

### Requirement: Softassign annealing stage

The Annealing stage SHALL show the Hot (step 1 of 20), Warm (step 5), and Cold (step 20) matrices on a 20-step geometric cooling curve, with the current step marked, completed steps drawn as history, and the Cold matrix still fractional on the 3-city blocks.

#### Scenario: Cooling sharpens the matrix

- **WHEN** the visitor steps through Hot, Warm, and Cold
- **THEN** the temperature reads `110.45`, `18.38`, and `0.0221`, and the largest entry reads `0.258`, `0.745`, and `1.000`

#### Scenario: Cold is fractional on the symmetric cycles

- **WHEN** the Cold frame is shown
- **THEN** every within-cluster entry of `{0,1,2}` and `{3,4,5}` reads `0.500`, the `{6,7}` entries read `1.000`, every other off-diagonal entry reads `0.000`, and the copy states that the matrix is not yet a permutation

#### Scenario: Warm does not show Cold values

- **WHEN** the Warm frame is shown
- **THEN** the curve marks step 5 as current, steps 1 to 4 as history, steps 6 to 20 as not yet run, and the matrix shows the step 5 values

### Requirement: Softassign rounding stage shows the tie

The Hungarian Rounding stage SHALL first show that the Cold matrix ties the two orientations of each 3-city block, state that symmetric distances make this tie exact, and state which tie-break the current mode applies. It SHALL then draw the resulting cycle cover with each cycle's direction and cost.

#### Scenario: Tie is named with its entries

- **WHEN** the visitor reaches the first Hungarian Rounding frame
- **THEN** the explainer highlights `M[3][4]` and `M[3][5]` (both `0.500`), states the computed difference between them (below the `1e-9` snap threshold, so the orientations are an exact tie), and states that 4 cycle covers tie for the maximum assignment score

#### Scenario: Rounding returns a cycle cover in scan-order mode

- **WHEN** the visitor reaches the cover frame in `Solver scan order` mode
- **THEN** the explainer draws `C1 = 0 -> 1 -> 2`, `C2 = 3 -> 4 -> 5`, and `C3 = 6 -> 7 -> 6`, reports `succ = [1,2,0,4,5,3,7,6]`, 3 cycles, and cover cost `589.9`

#### Scenario: Rounding returns a cycle cover in other-orientation mode

- **WHEN** the visitor reaches the cover frame in `Other orientation of C2` mode
- **THEN** the explainer draws `C2 = 3 -> 5 -> 4`, reports `succ = [1,2,0,5,3,4,7,6]`, 3 cycles, and cover cost `589.9`

#### Scenario: Cover cost is below the optimum

- **WHEN** the cover frame is shown in either mode
- **THEN** the explainer shows `193.15 + 194.83 + 201.95` for the three cycles, the cover cost `589.94`, and states that it is below the optimum `636.2` because three subtours are not one tour

### Requirement: Softassign tie-break modes

The explainer SHALL offer a tie-break selector with two pinned modes: `Solver scan order` (default; ties within `1e-9` go to the lowest column, as the solver's assignment scans) and `Other orientation of C2` (the same cover with the cycle through city 3 reversed). Stages 1 to 3 SHALL be identical in both modes.

#### Scenario: Change on Stage 4 or 5 rebuilds

- **WHEN** the visitor changes the mode on the Hungarian Rounding or Subtour Patching stage
- **THEN** playback pauses, the explainer returns to the first Hungarian Rounding frame, and the following frames follow the new mode

#### Scenario: Change on an early stage keeps the position

- **WHEN** the visitor changes the mode on Stage 1, 2, or 3
- **THEN** playback pauses and the current frame stays, because those frames do not depend on the tie-break

#### Scenario: Both modes are equally optimal roundings

- **WHEN** the two modes' covers are compared
- **THEN** they have the same assignment score and the same cover cost, and the copy states that neither is more correct than the other

#### Scenario: The default matches the solver on this instance

- **WHEN** the `Solver scan order` mode is shown
- **THEN** the copy states that the shipped solver breaks exact ties by scan order, and that its result on a near-tie can depend on last-digit floating-point noise

### Requirement: Softassign patching follows the shipped merge rule

The Subtour Patching stage SHALL merge cycles with the solver's `cheapest_merge` rule: cycles ordered by lowest city id, each cycle starting at its lowest city, every pair `(a, b)` from two different cycles scored by `Delta = c(a, succ b) + c(b, succ a) - c(a, succ a) - c(b, succ b)`, the first strict minimum applied as `swap(succ[a], succ[b])`, repeated until one cycle remains.

#### Scenario: Scan-order mode merges reach the optimum

- **WHEN** the visitor steps through Subtour Patching in `Solver scan order` mode
- **THEN** merge 1 applies `swap(1,5)` with `Delta = +102.76` to cost `692.7` and 2 cycles, merge 2 applies `swap(5,6)` with `Delta = -56.53` to the single tour `[0,1,3,4,5,7,6,2]` at `636.2`, and the copy states that no cycle was reversed

#### Scenario: Other-orientation merges lock a detour

- **WHEN** the visitor steps through Subtour Patching in `Other orientation of C2` mode
- **THEN** merge 1 applies `swap(1,6)` with `Delta = +104.57` to `694.5`, merge 2 applies `swap(1,5)` with `Delta = -6.77` to `[0,1,4,3,5,7,6,2]` at `687.7`, and the explainer highlights the `1 -> 4 -> 3 -> 5` detour

#### Scenario: The patcher cannot reverse a cycle

- **WHEN** the final frame is shown in `Other orientation of C2` mode
- **THEN** the copy states that a successor swap keeps every cycle's direction, so `3 -> 5 -> 4` cannot become `3 -> 4 -> 5`, and that Softassign ships no 2-opt polish that could reverse the segment

#### Scenario: Merge effects land on the applied frame

- **WHEN** a merge's candidate frame is shown
- **THEN** the cover, cost, cycle count, and merge count are still those before the merge, the frame is labelled `before merge k`, and only the following `after merge k` frame shows the new cover and the added `Delta`

### Requirement: Softassign candidate merge inspection

On each merge's candidate and applied frames the explainer SHALL list the four cheapest candidate swaps in a semantic table with `Swap`, `Removed`, `Added`, `Delta`, and verdict columns, plus the total candidate count. Each row SHALL be an operable control that previews its removed and added edges and its arithmetic in a reserved, separately labelled preview panel without changing the frame.

#### Scenario: Candidate table names the winner and the count

- **WHEN** the merge 1 candidate frame is shown in `Other orientation of C2` mode
- **THEN** the table has 4 rows with `swap(1,6)` `+104.57` marked `cheapest`, states `4 of 21 candidates`, and the other rows are marked `not cheapest`

#### Scenario: Inspecting a row does not move the frame

- **WHEN** the visitor hovers, focuses, or activates a candidate row
- **THEN** the preview panel shows that swap's removed and added edges on the cover it describes, labelled with that cover, and its arithmetic, while the frame index, cover, cost, and statistics do not change

#### Scenario: Preview never shifts its trigger

- **WHEN** a preview appears or disappears at 320 px or 390 px wide, by hover or by tap
- **THEN** the candidate rows and the playback controls keep their positions, and the preview panel has the same height for its default state and for every row, because the panel always renders its mini-map and reserves its arithmetic line

#### Scenario: Applied frames preview the cover before the merge

- **WHEN** the visitor inspects a candidate row on an `after merge k` frame
- **THEN** the preview panel is captioned `Preview on the cover before merge k` and draws that swap on the pre-merge cover, while the main map keeps showing the post-merge cover unchanged

#### Scenario: Rows are keyboard operable

- **WHEN** a visitor uses only the keyboard
- **THEN** each row can be focused and activated, exposes its pressed state, and its swap and `Delta` reach the screen-reader summary

### Requirement: Softassign statistics are honest

Every matrix entry, sum, temperature, cost, `Delta`, count, and gap SHALL be computed from the pinned coordinates and the simulation trace. The final payoff SHALL be computed once per mode, and every surface that reports it SHALL read that value.

#### Scenario: Final payoff agrees across surfaces

- **WHEN** the final frame is shown in either mode
- **THEN** the statistics panel, the final comparison line, the mode comparison table, and the live summary report the same final cost and gap: `636.2`, `0.0`, `0.0%` in `Solver scan order` and `687.7`, `+51.6`, `+8.1%` in `Other orientation of C2`, with zero values never shown as `-0.0` or `+0.0`

#### Scenario: Mode comparison table shows both outcomes

- **WHEN** the final frame is shown in either mode
- **THEN** a semantic table lists both modes with their `C2` direction, cover cost `589.9`, merges `2`, final cost, and gap, and marks the current mode

#### Scenario: Displayed arithmetic is exact

- **WHEN** any merge or cover arithmetic line is shown
- **THEN** its operands and result are each rounded from unrounded values, every displayed nonzero `Delta` keeps its sign, and a line whose rounded operands do not re-add to the rounded result says the operands are rounded

#### Scenario: No fabricated numbers

- **WHEN** any number, verdict, or count is displayed
- **THEN** it equals the value recomputed from the fixture and the trace, and none is typed into the copy

### Requirement: Softassign controls are accessible

The Softassign-specific controls SHALL be operable and announced: the tie-break selector is a labelled native radio group, the matrix is a semantic table with row and column headers and its sums, candidate rows are buttons with a pressed state, and the polite live summary names the stage, the frame's event, and its key values.

#### Scenario: Matrix table structure

- **WHEN** any matrix frame is shown
- **THEN** the matrix table has 8 body rows, a header row of city ids, a row-sum column, and a column-sum row, and the excluded diagonal cells have a text label

#### Scenario: Live summary names the frame

- **WHEN** the frame changes
- **THEN** the polite live summary names the stage, the event (row pass, column pass, temperature step, tie, cover, merge candidate, merge applied, or final), and that frame's sums, temperature, cover cost, or `Delta`

#### Scenario: Narrow viewport

- **WHEN** the explainer is shown at 320 px and at 390 px wide
- **THEN** the map, matrix table, curve, candidate table, preview panel, statistics, and controls stack in one column, every control is fully inside the viewport, and the page does not scroll horizontally

#### Scenario: Matrix is not clipped by the plate

- **WHEN** the matrix table is shown at 320 px and at 390 px wide
- **THEN** the matrix sits in a keyboard-focusable horizontal scroll region whose box lies inside the plate's content box, every column can be scrolled into view inside that region, and nothing is hidden by the plate's overflow clipping

#### Scenario: Matrix cell text meets contrast

- **WHEN** any matrix frame is shown
- **THEN** every matrix cell's text has a contrast ratio of at least 4.5:1 against that cell's rendered fill, including the Warm entries just above `0.5`

### Requirement: Softassign simulation is deterministic

The simulation SHALL be a pure function of the pinned fixture and the tie-break mode. Building the frames twice for the same mode SHALL produce identical frames, and the simulation SHALL NOT call WASM or the Rust solver.

#### Scenario: Repeat builds are equal

- **WHEN** the frames for the same mode are built twice
- **THEN** the two frame lists and payoffs are deep-equal

#### Scenario: No solver, WASM, or runtime search

- **WHEN** the Softassign simulation module is inspected
- **THEN** it imports neither `teeline-wasm` nor any generated solver binding, and it contains no permutation enumeration or brute-force search
