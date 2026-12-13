# Spec Delta

## ADDED Requirements

### Requirement: LK explainer is discoverable as a chain-search lesson

The system SHALL serve the Lin-Kernighan explainer at `/algorithms/lk/explainer/`, link it from the LK documentation page, and list it on the algorithms index. Its metadata description, header, and footer SHALL describe sequential LK chain search with double-bridge ILS and SHALL NOT describe the inner search as 2-opt.

#### Scenario: Explainer route renders

- **WHEN** a visitor opens `/algorithms/lk/explainer/`
- **THEN** the page renders the LK explainer with its title, the `LK Chain` tab selected, and the chain storyboard controls

#### Scenario: Docs page links to the explainer

- **WHEN** a visitor opens `/algorithms/lk/`
- **THEN** the page shows the standard "Open interactive explainer" link to `/algorithms/lk/explainer/`

#### Scenario: Algorithms index lists the explainer

- **WHEN** a visitor opens `/algorithms/`
- **THEN** the Lin-Kernighan row includes an interactive explainer link

#### Scenario: No 2-opt framing of the inner search

- **WHEN** the explainer page and its metadata description are read
- **THEN** no text calls the inner search "2-opt" or "simplified 2-opt", except where the depth-1 run is labelled as the 2-opt baseline

### Requirement: LK explainer has a chain tab and an ILS tab

The explainer SHALL offer two tabs in this order: `LK Chain` (selected on load) and `Double-Bridge ILS`. Each tab SHALL keep its own playback position when the visitor switches away and back.

#### Scenario: Default tab is the chain lesson

- **WHEN** a visitor opens the explainer
- **THEN** `LK Chain` is the selected tab and `Double-Bridge ILS` is the second tab

#### Scenario: Tabs keep their position

- **WHEN** the visitor steps the chain tab forward, switches to `Double-Bridge ILS`, and switches back
- **THEN** the chain tab shows the same frame it showed before the switch

### Requirement: LK chain six-stage storyboard

The `LK Chain` tab SHALL present one chain search in six ordered stages: Break Edge, Candidate & Break, Prune & Backtrack, Extend Chain, Close & Validate, and Apply & Compare. The initial frame SHALL be the first Break Edge frame. Stepping SHALL advance one search event at a time (a probe, a push, a close test, a pop, a validity check, or the apply).

#### Scenario: Initial state breaks the first edge

- **WHEN** a visitor opens the chain tab
- **THEN** the explainer shows the pinned starting tour, its length, the broken edge `(t1, t2)` with `t2` the tour successor of `t1`, the starting gain `g0 = d(t1, t2)`, and depth 0

#### Scenario: Stepping follows the storyboard

- **WHEN** the visitor steps forward from the initial frame to the last frame
- **THEN** the stage label passes through the six stages in order and never moves backwards

#### Scenario: Stepping back restores a frame

- **WHEN** the visitor steps back from any later frame
- **THEN** the explainer restores the previous frame's chain, gain, depth, and statistics exactly

#### Scenario: Stage pills jump

- **WHEN** the visitor selects a stage pill
- **THEN** the explainer jumps to that stage's first frame and pauses playback

### Requirement: LK pinned chain fixture

The chain tab SHALL use one pinned 14-city layout and one pinned starting tour, a candidate list of the 5 nearest neighbours per city, and `max_depth` 5 for the LK mode. The fixture SHALL NOT be generated or searched at runtime.

#### Scenario: Starting tour is 2-opt optimal

- **WHEN** every 2-opt move on the pinned starting tour is evaluated with distances computed from the coordinates
- **THEN** none shortens the tour

#### Scenario: Depth-1 stalls and depth-5 improves

- **WHEN** the chain search runs on the pinned tour with depth limit 1 and with depth limit 5
- **THEN** the depth-1 search finds no move, and the depth-5 search returns a valid chain of depth between 2 and 5 whose application shortens the tour

#### Scenario: The winning search prunes and backtracks

- **WHEN** the depth-5 search on the pinned tour is traced
- **THEN** the trace contains at least one gain-bound prune and at least one backtrack before the winning chain closes

#### Scenario: Candidate order is unambiguous

- **WHEN** the candidate lists are built from the pinned coordinates
- **THEN** no two of the five candidates of any city are at equal distance, so the candidate order does not depend on a tie-break

### Requirement: LK chain search follows the shipped rules

The chain simulation SHALL apply the shipped `lk` solver's sequential rules: roots in tour order trying the successor then the predecessor as `t2`; candidates probed in ascending distance; a candidate whose running gain is not above `1e-6` stops the scan; used cities and tour-edge candidates are skipped; the next broken edge is forced to `(t_next, successor of t_next)`; a close is tested from depth 1; the depth never exceeds the limit.

#### Scenario: Added and broken edges alternate

- **WHEN** any chain in the trace is read in order
- **THEN** broken edges and added edges alternate, starting with a broken edge and ending with the closing added edge

#### Scenario: No city repeats in a chain

- **WHEN** any chain in the trace is inspected
- **THEN** every city in it appears at most once

#### Scenario: Running gain stays positive

- **WHEN** a candidate edge is accepted into a chain
- **THEN** the running gain after subtracting its length is greater than `1e-6`

#### Scenario: Depth limit holds

- **WHEN** the search runs with depth limit 1 or 5
- **THEN** no pushed chain exceeds that depth

### Requirement: LK prune and backtrack are visible

The Prune & Backtrack stage SHALL show the first candidate whose running gain is not positive, label it as the gain-bound stop (the list is distance-sorted, so later candidates cannot do better), and then pop the dead branch back to the previous open end.

#### Scenario: Gain bound stops the scan

- **WHEN** the visitor reaches the prune frame
- **THEN** the explainer shows the candidate edge, its negative or zero running gain, and a `g <= 0` stop badge, and draws no candidate after it from that city

#### Scenario: Branch is popped

- **WHEN** the visitor steps past the prune
- **THEN** the popped added and broken edges disappear from the chain, a `pop` badge marks the return, and the depth drops by one

### Requirement: LK chain closes into one valid tour

The Close & Validate stage SHALL show the closing edge from the open end back to `t1`, the closing gain (running gain minus the closing edge length), and the single-cycle check: every city has degree 2 and a walk from `t1` visits all cities.

#### Scenario: Positive close passes validation

- **WHEN** the depth-5 search reaches its winning close
- **THEN** the closing gain is greater than `1e-6`, the check reports degree 2 for every city and a walk of 14 cities, and the verdict is valid

#### Scenario: Earlier closes that lose are shown

- **WHEN** a close test at depth 1 or deeper has a closing gain not above `1e-6`
- **THEN** the explainer shows that closing gain with its sign and continues the search instead of applying the chain

### Requirement: LK depth toggle runs a real depth-1 baseline

The chain tab SHALL offer a toggle between `Depth-5 LK` (default) and `Depth-1 (2-opt baseline)`. Both modes SHALL run the same simulation on the same pinned tour with only the depth limit changed. Changing the mode SHALL pause playback and rebuild the frames from the first Break Edge frame.

#### Scenario: Depth-1 stalls on the same root

- **WHEN** the visitor selects `Depth-1 (2-opt baseline)` and steps through the first root
- **THEN** each accepted candidate closes at a loss, the depth limit forces a pop instead of an extension, and the root ends without a move

#### Scenario: Depth-1 reports the full scan

- **WHEN** the visitor reaches Apply & Compare in depth-1 mode
- **THEN** the explainer reports the number of roots tried, prunes, backtracks, and rejected closes from the real depth-1 run, states that no move was found, and shows the tour length unchanged

#### Scenario: Mode change rebuilds the frames

- **WHEN** the visitor changes the depth mode on any frame
- **THEN** playback pauses, the explainer returns to the first Break Edge frame, and the following frames follow the selected depth limit

### Requirement: LK subtour rejection is explained

The explainer SHALL show that a positive closing gain is not enough: when a close passes the gain test but the result splits into more than one cycle, the solver abandons that root. On the pinned fixture this SHALL be shown from the depth-1 run's rejected closes.

#### Scenario: Rejected close is drawn

- **WHEN** the visitor reaches the depth-1 rejected-close frame for the root whose result contains a three-city cycle
- **THEN** the explainer shows the positive closing gain, draws both resulting cycles, reports the cycle sizes, and states that the root is abandoned

#### Scenario: Rejection is not applied

- **WHEN** a close is rejected by the single-cycle check
- **THEN** the tour length and the move count do not change

### Requirement: LK apply and compare

The Apply & Compare stage in depth-5 mode SHALL apply the winning chain, redraw the tour as the new single cycle, and report the length before and after, the improvement, the depth used, and the number of edges exchanged, next to the depth-1 result on the same starting tour.

#### Scenario: Improvement equals the closing gain

- **WHEN** the visitor reaches Apply & Compare in depth-5 mode
- **THEN** the reported improvement equals the starting length minus the new length and equals the winning closing gain to two decimals

#### Scenario: Baseline comparison is shown

- **WHEN** the depth-5 apply frame is shown
- **THEN** the explainer shows that the depth-1 search on the same starting tour found no move

### Requirement: LK chain statistics are honest

Every length, gain, depth, and count in the chain tab SHALL be computed from the pinned coordinates and the simulation trace. The chain tab SHALL show the running gain with its sign and a text label, not by colour alone.

#### Scenario: Statistics panel contents

- **WHEN** any chain frame is shown
- **THEN** the panel reports the stage, depth, running gain, current chain as a city sequence, tour length, prunes, and backtracks so far

#### Scenario: No fabricated numbers

- **WHEN** any length, gain, depth, or count is displayed
- **THEN** it equals the value recomputed from the fixture coordinates and the trace, and no number is hard-coded in the copy

### Requirement: LK Double-Bridge ILS tab keeps its statistics

The `Double-Bridge ILS` tab SHALL keep its 15-city fixture, seed, epoch cap, plateau limit of 5, and its five statistics: current distance, best distance, epoch, plateau with its limit, and step. Its inner optimisation SHALL be the same depth-5 chain pass the chain tab teaches, and its labels SHALL NOT call that pass 2-opt.

#### Scenario: ILS statistics are present

- **WHEN** the visitor opens the `Double-Bridge ILS` tab
- **THEN** the panel shows current distance, best distance, epoch, plateau with limit 5, and step

#### Scenario: ILS run still finishes

- **WHEN** the visitor steps the ILS tab to its last frame
- **THEN** the run ends with a done label, the best distance never increased along the way, and it is no worse than the starting tour

### Requirement: LK explainer is accessible and responsive

The explainer SHALL be operable by keyboard alone, expose the pressed state of stage pills and the depth toggle, announce each chain frame in a polite live summary, keep the canvas decorative with a text summary, respect reduced motion, and fit a 320 px viewport without horizontal scrolling.

#### Scenario: Keyboard operation

- **WHEN** a visitor uses only the keyboard
- **THEN** the tabs, stage pills, depth toggle, and Back, Step, Run or Pause, and Reset controls can each be focused and activated

#### Scenario: Live summary names the frame

- **WHEN** the chain frame changes
- **THEN** a polite live region names the stage, the edge added or broken, the running gain, the depth, and any prune, pop, or validity verdict

#### Scenario: Reduced motion

- **WHEN** the visitor prefers reduced motion and presses Run
- **THEN** the explainer jumps to the last frame of the current mode without animating, and Step still advances one frame

#### Scenario: Narrow viewport

- **WHEN** the explainer is shown at 320 px wide
- **THEN** the canvas, controls, chain strip, and statistics stack in one column and the page does not scroll horizontally

### Requirement: LK chain simulation is deterministic

The chain simulation SHALL be a pure function of the pinned fixture and the depth limit. Building the frames twice for the same mode SHALL produce identical frames, and the simulation SHALL NOT call WASM or the Rust solver.

#### Scenario: Repeat builds are equal

- **WHEN** the frames for the same depth mode are built twice
- **THEN** the two frame lists are deep-equal

#### Scenario: No solver or WASM import

- **WHEN** the chain module's imports are inspected
- **THEN** it imports neither `teeline-wasm` nor any generated solver binding
