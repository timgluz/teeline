# web-explainers Specification

## Purpose

Makes Teeline's solvers understandable in the browser by turning their construction steps, geometry, and state transitions into interactive, accessible visual explanations.

## Requirements

### Requirement: Space-Filling Curve explainer is discoverable

The system SHALL provide an interactive Space-Filling Curve explainer at the standard algorithm explainer route and SHALL link it from the solver's documentation page and the algorithms index.

#### Scenario: Explainer route renders

- **WHEN** a visitor opens `/algorithms/space_filling_curve/explainer/`
- **THEN** the page renders the Space-Filling Curve explainer with its title, controls, and visualization

#### Scenario: Docs page links to the explainer

- **WHEN** a visitor opens the Space-Filling Curve documentation page
- **THEN** the page shows the standard "Open interactive explainer" link to the explainer

#### Scenario: Algorithms index lists the explainer

- **WHEN** a visitor opens `/algorithms/`
- **THEN** the Space-Filling Curve row includes an interactive explainer link

### Requirement: Construction is staged

The explainer SHALL present the construction in four ordered stages: Project (cities to cells), Index (cells to curve index), Sort (index to visit order), and Connect (visit order to tour). The initial state SHALL be Project with no completed tour.

#### Scenario: Initial state is not a finished tour

- **WHEN** the explainer first loads
- **THEN** it shows the Project stage with cities and grid cells and no closed tour

#### Scenario: Stepping forward reveals the construction

- **WHEN** the visitor steps forward from Project
- **THEN** the explainer advances through Index, Sort, and Connect in that order

#### Scenario: Connect adds edges in visit order

- **WHEN** the construction reaches Connect
- **THEN** tour edges appear in visit order and the closing seam is added last

#### Scenario: Stepping back reverses the construction

- **WHEN** the visitor steps back from a later stage or edge
- **THEN** the explainer hides the last revealed edge or returns to the previous stage

### Requirement: Construction playback is controllable

The explainer SHALL provide Back, Step, Run/Pause, and Reset controls for the construction, and SHALL provide Pause and discrete minus/plus stepping for the grid-order subdivision. The grid-order slider and curve toggle SHALL remain usable while playback is paused.

#### Scenario: Run and Pause freeze a transition

- **WHEN** the visitor pauses during construction or subdivision playback
- **THEN** the current stage, edge, or grid order remains visible until the visitor resumes

#### Scenario: Reset restores the initial state

- **WHEN** the visitor presses Reset
- **THEN** the explainer returns to Project at the initial grid order and curve type

#### Scenario: Subdivision can be stepped

- **WHEN** the visitor uses the grid-order minus or plus control
- **THEN** the grid order changes by one and subdivision playback pauses

#### Scenario: Reduced motion skips animation

- **WHEN** the visitor's environment requests reduced motion
- **THEN** Run jumps to the completed Connect stage and subdivision playback jumps to the final grid order

### Requirement: City-to-cell-to-index mapping is visible

The explainer SHALL show each city's projected cell, curve index, and visit order, and SHALL state that the tour connects cities in index order rather than following the curve path.

#### Scenario: Project shows the cell assignment

- **WHEN** the explainer is in the Project stage
- **THEN** occupied grid cells are visible and shared cells show how many cities they contain

#### Scenario: Index shows the curve index

- **WHEN** the explainer enters the Index stage
- **THEN** each occupied cell shows its curve index and the curve that defines it

#### Scenario: Sort shows the visit order

- **WHEN** the explainer enters the Sort stage
- **THEN** the sort table and 1D index strip order the cities by curve index

#### Scenario: The curve is distinguished from the tour

- **WHEN** the explainer explains the construction
- **THEN** it states that the curve supplies a 1D sort key and the tour connects the sorted cities, rather than following the curve's line

### Requirement: 1D index strip and sort table

The explainer SHALL display a 1D index strip below the canvas and a compact sort table with visit, city, cell, and index columns. Cities at the same index SHALL stack on the strip and SHALL be grouped in the table.

#### Scenario: Strip ticks follow the curve index

- **WHEN** the index strip is displayed
- **THEN** each city appears as a tick at its curve index, and same-index cities stack

#### Scenario: Table exposes the sort key

- **WHEN** the visitor reads the sort table
- **THEN** the visit, city, cell, and index columns identify the sort key for every city

#### Scenario: Hover is synchronized

- **WHEN** the visitor hovers or focuses a city, tick, or table row
- **THEN** the same city is highlighted in the canvas, strip, and table

#### Scenario: Playhead follows the tour

- **WHEN** the Connect stage advances an edge
- **THEN** the strip playhead highlights the current city's index and the current edge endpoints

### Requirement: Grid order is adjustable from 1 to 8

The explainer SHALL start at `p = 3` and SHALL let the visitor change the grid order from 1 through 8, updating the projection, curve, strip, table, tour, and statistics.

#### Scenario: Initial grid order is legible

- **WHEN** the explainer first loads
- **THEN** the grid order is 3, the curve is traceable, and at least one cell is shared by multiple cities

#### Scenario: Slider updates every view

- **WHEN** the visitor moves the grid-order slider
- **THEN** the projection, curve, strip, table, tour, and statistics reflect the selected order

#### Scenario: Play subdivision steps the order

- **WHEN** the visitor starts subdivision playback
- **THEN** the explainer steps the grid order toward 8 and stops at 8

### Requirement: Order changes are explained

When the grid order or curve type changes, the explainer SHALL identify the cities whose visit order changed and SHALL explain that finer grids split cells and same-cell cities use input order.

#### Scenario: Grid change highlights moved cities

- **WHEN** the visitor changes the grid order
- **THEN** the cities whose visit position changed are highlighted and the number of changed cities is reported

#### Scenario: Shared-cell ties use input order

- **WHEN** several cities share a grid cell
- **THEN** the table groups them and labels their relative order as input order

#### Scenario: Curve change updates the diff

- **WHEN** the visitor switches between Hilbert and Morton
- **THEN** the visit order, strip, table, and changed-city explanation update for the selected curve

### Requirement: Hilbert and Morton curves can be compared

The explainer SHALL let the visitor switch between Hilbert and Morton curve types and SHALL show how the choice changes the city ordering and the resulting tour.

#### Scenario: Switching curve type redraws the explainer

- **WHEN** the visitor switches the curve type
- **THEN** the curve, city order, tour, and statistics update for the selected curve type

#### Scenario: Morton quadrant crossings are called out

- **WHEN** the Morton curve is selected
- **THEN** the quadrant-crossing jumps are drawn in a distinct dashed style and explained

#### Scenario: Long curve jumps are counted

- **WHEN** the selected curve contains consecutive cells that are not grid neighbours
- **THEN** those jumps are counted in the long-curve-jump statistic

### Requirement: Seam, longest edge, and 2-opt preview

The explainer SHALL identify the tour's closing seam edge, SHALL identify the longest tour edge when it differs from the seam, and SHALL explain why an SFC tour is commonly improved with a 2-opt pass. It SHALL provide a preview of the best seam-removing 2-opt move.

#### Scenario: Closing edge is highlighted

- **WHEN** a tour is displayed
- **THEN** the edge from the last city back to the first is highlighted and labelled as the seam

#### Scenario: Longest edge is surfaced separately

- **WHEN** the longest tour edge is not the closing seam edge
- **THEN** the longest edge is highlighted separately from the seam

#### Scenario: Overlapping classifications remain visible

- **WHEN** the seam is also the longest edge
- **THEN** the stroke or halo still communicates both classifications

#### Scenario: 2-opt preview shows the actual swap

- **WHEN** the visitor enables the 2-opt preview
- **THEN** the seam and its best partner edge are ghosted, the two replacement edges are drawn, and the actual tour-length delta for the fixture is reported

#### Scenario: No fabricated improvement

- **WHEN** the 2-opt preview is shown
- **THEN** every length and delta is computed from the fixture coordinates

### Requirement: Teaching statistics expose the mechanism

The explainer SHALL display statistics that make the grid projection and curve locality legible: cities and cells used, the largest same-cell bucket, tour length, seam length, longest edge length, long curve jumps, and the number of cities whose order changed since the previous setting. A long curve jump is a step between consecutive curve cells that are not grid neighbours.

#### Scenario: Grid resolution effect is visible

- **WHEN** the visitor changes the grid order
- **THEN** the cells-used, largest-bucket, and changed-city statistics update

#### Scenario: Curve locality effect is visible

- **WHEN** the visitor switches between Hilbert and Morton
- **THEN** the long-curve-jump statistic reflects the locality difference between the two curves

#### Scenario: Tour statistics appear with the tour

- **WHEN** the construction reaches Connect
- **THEN** the tour, seam, and longest-edge statistics are displayed

### Requirement: Explainer is accessible and responsive

The explainer SHALL be operable by keyboard, expose a text alternative for the visualization, and remain usable on supported viewport sizes.

#### Scenario: Keyboard operation

- **WHEN** a visitor uses only the keyboard
- **THEN** every stage, playback, slider, toggle, and preview control can be reached and operated

#### Scenario: Table semantics

- **WHEN** a screen reader reads the sort table
- **THEN** it receives a caption, column headers, and grouped shared-cell rows

#### Scenario: Screen-reader summary

- **WHEN** a screen reader encounters the visualization
- **THEN** it receives the current stage, curve, grid order, bucket summary, city order, and tour statistics

#### Scenario: Narrow viewport

- **WHEN** the explainer is viewed on a narrow viewport
- **THEN** the canvas, strip, table, controls, and statistics remain usable without horizontal scrolling

### Requirement: Explainer simulation is deterministic

The explainer SHALL produce the same projection, curve, city order, tour, sort table, strip, and changed-city result for the same city layout, stage, grid order, curve type, and previous setting.

#### Scenario: Repeated renders agree

- **WHEN** the visitor selects the same stage, grid order, and curve type more than once
- **THEN** the explainer shows the same mapping, order, and tour each time

#### Scenario: Same-cell order follows input order

- **WHEN** several cities map to the same grid cell
- **THEN** their relative order follows the cities' input order

### Requirement: EAX explainer is discoverable

The system SHALL provide an interactive EAX explainer at `/algorithms/eax/explainer/`, link it from the EAX documentation page, and list it on the algorithms index.

#### Scenario: Explainer route renders

- **WHEN** a visitor opens `/algorithms/eax/explainer/`
- **THEN** the page renders the EAX explainer with its title, six-stage storyboard, and controls

#### Scenario: Docs page links to the explainer

- **WHEN** a visitor opens the EAX documentation page
- **THEN** the page shows the standard "Open interactive explainer" link

#### Scenario: Algorithms index lists the explainer

- **WHEN** a visitor opens `/algorithms/`
- **THEN** the Memetic EAX row includes an interactive explainer link

### Requirement: Six-stage storyboard

The explainer SHALL present one crossover event in six ordered stages: Compare Parents, Union Graph, AB-Cycles, Select E-set, Apply E-set, and Patch Subtours. The initial state SHALL be Compare Parents with two complete parent tours and no union graph.

#### Scenario: Initial state shows both parents

- **WHEN** the explainer first loads
- **THEN** it shows Parent A and Parent B, their tour lengths, and their shared-edge count

#### Scenario: Shared edges stay distinguishable

- **WHEN** the two parents share an edge
- **THEN** both tours remain visible on that edge (offset or alternating stroke) before the union graph fades it

#### Scenario: Stepping forward follows the storyboard

- **WHEN** the visitor steps forward
- **THEN** the explainer advances through the six stages in order, revealing each stage's edges and annotations

#### Scenario: Stepping back reverses the storyboard

- **WHEN** the visitor steps back from a later stage or sub-step
- **THEN** the explainer hides the last revealed operation and returns to the previous state

#### Scenario: Stage buttons jump

- **WHEN** the visitor selects a stage button
- **THEN** the explainer jumps to that stage's first frame and pauses playback

#### Scenario: Selection changes rebuild later frames

- **WHEN** the visitor changes a cycle or the strategy while paused
- **THEN** the frames after the selection are rebuilt from the new E-set

### Requirement: Union graph and AB-cycle decomposition

The explainer SHALL render the union multigraph of both parents, fade shared edges, highlight A-only and B-only edges separately, and decompose the symmetric difference into non-trivial alternating AB-cycles with even length.

#### Scenario: Shared and unique edges are distinguished

- **WHEN** the visitor reaches the Union Graph stage
- **THEN** shared edges are muted, A-only edges and B-only edges are drawn in distinct colours, and the difference edges show degree two at every active city (the union graph degree is two, three, or four)

#### Scenario: Cycles alternate origin

- **WHEN** the visitor reaches the AB-Cycles stage
- **THEN** every discovered cycle alternates A-only and B-only edges, has even length, and carries a cycle badge

#### Scenario: The fixture has two legible cycles

- **WHEN** the explainer loads its pinned 16-city fixture
- **THEN** every active city has difference degree two, the symmetric difference decomposes into exactly two non-trivial AB-cycles, and the parents share 68.75% of their edges

### Requirement: Interactive E-set selection

The explainer SHALL let the visitor select the crossover E-set with `1-AB`, `Rand`, or by clicking a cycle, SHALL keep at least one cycle selected, SHALL keep selected cycles visually distinct from unselected ones, and SHALL make `Rand` reproducible for a given seed.

#### Scenario: One-AB selects one cycle

- **WHEN** the visitor selects `1-AB`
- **THEN** exactly the pinned cycle C1 is active (the others dimmed), and the explainer notes that the solver picks this cycle at random while the explainer pins it for reproducibility

#### Scenario: Rand selects a seeded subset

- **WHEN** the visitor selects `Rand` with a given seed
- **THEN** the same seed selects the same cycle subset on every run and at least one cycle is active

#### Scenario: Clicking a cycle toggles it

- **WHEN** the visitor clicks a cycle badge or legend row
- **THEN** that cycle joins or leaves the E-set and the visualization updates

#### Scenario: The last cycle cannot be deselected

- **WHEN** the visitor tries to deselect the only active cycle
- **THEN** it stays selected and the explainer explains that at least one cycle is required for a crossover

### Requirement: Symmetric difference and subtours

The explainer SHALL apply the selected E-set to Parent A as a symmetric difference, animate A-edge removal and B-edge insertion, and identify the resulting connected components as subtours.

#### Scenario: A-edges dissolve and B-edges activate

- **WHEN** the visitor reaches the Apply E-set stage
- **THEN** A-edges in the E-set are removed, B-edges in the E-set are added, and every city keeps degree two

#### Scenario: Default selection produces subtours

- **WHEN** the visitor accepts the default `1-AB` selection
- **THEN** the apply stage yields exactly two subtours, so the patching stage is reachable

#### Scenario: Subtours are colour-coded

- **WHEN** the symmetric difference produces more than one component
- **THEN** each component is labelled and visually distinguished as a distinct subtour without reusing the AB-cycle badge palette

#### Scenario: Selecting every cycle reproduces Parent B

- **WHEN** the E-set contains every AB-cycle
- **THEN** the result is exactly Parent B, the explainer says no patching is needed, and the child is not presented as a patched crossover

#### Scenario: One component needs no patching

- **WHEN** the selected E-set already forms one connected cycle
- **THEN** the explainer says no patching is needed and moves to the final tour

### Requirement: Greedy subtour patching

The explainer SHALL merge subtours one bridge at a time, starting with the smallest component and choosing the cheapest reconnection among candidate edges, and SHALL report the exact cost delta of each bridge.

#### Scenario: Smallest subtour is patched first

- **WHEN** more than one subtour remains
- **THEN** the smallest component is highlighted before the bridge is applied

#### Scenario: Cheapest bridge is shown

- **WHEN** a patch step is active
- **THEN** the chosen removed edge pair and the two replacement edges are drawn, and their exact length delta is reported

#### Scenario: Patching ends in one tour

- **WHEN** every subtour has been merged
- **THEN** the explainer shows one connected Hamiltonian tour and its total cost

### Requirement: 2-opt polish preview

The explainer SHALL offer an optional one-move 2-opt preview on the patched child, showing the removed edges, the replacement edges, and the exact length delta.

#### Scenario: Preview shows the actual move

- **WHEN** the visitor enables the 2-opt preview
- **THEN** one best improving move on the child is drawn with its exact old/new lengths

#### Scenario: No fabricated improvement

- **WHEN** the preview is shown
- **THEN** every length and delta is computed from the fixture coordinates

#### Scenario: No improving move

- **WHEN** the child has no improving 2-opt move
- **THEN** the preview reports that the child is already 2-opt-local and draws no replacement edges

### Requirement: Teaching statistics explain quality preservation

The explainer SHALL display statistics that make edge inheritance legible: shared edges and ratio, AB-cycle count and lengths, E-set size, subtour count, bridges added, child versus parent costs, and the child's edge inheritance as a partition (`shared`, `from A`, `from B`, `new`).

#### Scenario: Edge inheritance is visible

- **WHEN** the final child tour is shown
- **THEN** the statistics report how many child edges are shared, from A, from B, and new

#### Scenario: Cost comparison is visible

- **WHEN** the final child tour is shown
- **THEN** the child's cost is compared with both parent costs using the fixture's exact distances

### Requirement: EAX explainer is accessible and responsive

The explainer SHALL be operable by keyboard, expose a text alternative for the visualization, and remain usable on supported viewport sizes.

#### Scenario: Keyboard operation

- **WHEN** a visitor uses only the keyboard
- **THEN** every stage, playback control, cycle toggle, strategy toggle, and preview toggle can be reached and operated

#### Scenario: Screen-reader summary

- **WHEN** a screen reader encounters the visualization
- **THEN** it receives the current stage, parent tours, AB-cycle summary, selected E-set, subtours, patches, and final statistics

#### Scenario: Cycle toggles expose their state

- **WHEN** a screen reader reads the cycle legend
- **THEN** each cycle toggle is a button whose selected state is exposed

#### Scenario: Narrow viewport

- **WHEN** the explainer is viewed on a narrow viewport
- **THEN** the graph, legend, controls, and statistics remain usable without horizontal scrolling

### Requirement: EAX explainer simulation is deterministic

The explainer SHALL produce the same parents, union graph, AB-cycles, E-set (for a given seed), subtours, bridge sequence, and child tour for the same fixture and selections.

#### Scenario: Repeated renders agree

- **WHEN** the visitor selects the same stage, strategy, seed, and cycle selection more than once
- **THEN** the explainer shows the same graph, cycles, subtours, patches, and costs each time

#### Scenario: Seeded Rand is stable

- **WHEN** the visitor reloads the explainer with the same `Rand` seed
- **THEN** the same cycles are selected

### Requirement: POPMUSIC explainer is discoverable

The system SHALL provide the POPMUSIC explainer at `/algorithms/popmusic/explainer/`, link it from the POPMUSIC documentation page, and list it on the algorithms index.

#### Scenario: Explainer route renders

- **WHEN** a visitor opens `/algorithms/popmusic/explainer/`
- **THEN** the page renders the POPMUSIC explainer with its title, five-stage storyboard, and controls

#### Scenario: Docs page links to the explainer

- **WHEN** a visitor opens the POPMUSIC documentation page
- **THEN** the page shows the standard "Open interactive explainer" link

#### Scenario: Algorithms index lists the explainer

- **WHEN** a visitor opens `/algorithms/`
- **THEN** the POPMUSIC row includes an interactive explainer link

### Requirement: POPMUSIC five-stage storyboard

The POPMUSIC explainer at `/algorithms/popmusic/explainer/` SHALL present one improvement run in five ordered stages: Seed Tour, Pin and Cut, Offset-0 Scan, Half-Shift Repair, and Tolerance and Convergence. The initial state SHALL be Seed Tour with no window cut.

#### Scenario: Initial state shows the seed tour

- **WHEN** a visitor opens `/algorithms/popmusic/explainer/`
- **THEN** the explainer shows the seed tour on the map and on a cyclic tour ring, its total length, and a note that POPMUSIC improves an existing tour (a pipeline warm start, or `nn` when there is none)

#### Scenario: Stepping forward follows the storyboard

- **WHEN** the visitor steps forward from the initial state
- **THEN** the explainer advances through the five stages in order, one window evaluation per step during the scans

#### Scenario: Stepping back reverses the storyboard

- **WHEN** the visitor steps back from a later frame
- **THEN** the explainer restores the previous frame, including the tour order and the statistics it showed

#### Scenario: Stage pills jump

- **WHEN** the visitor selects a stage pill
- **THEN** the explainer jumps to that stage's first frame and pauses playback

### Requirement: POPMUSIC pinned teaching fixture

The explainer SHALL use one pinned 16-city cyclic tour and a pinned teaching window length `R = 6` with offsets `0` and `3`, three window starts per offset, and a cap of four passes. The fixture SHALL NOT be generated or searched at runtime.

#### Scenario: Fixture makes the lesson visible

- **WHEN** the explainer simulates the pinned fixture with both offsets
- **THEN** at least one offset-0 window splices a strict improvement, the offset-0 scan leaves a crossing on the seam between two adjacent windows, an offset-3 window removes that crossing with a strict improvement, and the next full pass makes zero splices

#### Scenario: Last window wraps

- **WHEN** the explainer lays out the windows for 16 cities and `R = 6`
- **THEN** at least one window in each offset wraps across the `15 -> 0` seam of the cyclic tour and overlaps the first window

### Requirement: POPMUSIC windows pin their endpoints

Each window SHALL be `R` consecutive tour positions whose first and last cities stay fixed. Only the `R - 2` interior cities may be reordered, and a splice SHALL change only interior positions, so the outside tour stays a valid cycle without re-patching.

#### Scenario: Pin and cut highlights the window

- **WHEN** the visitor reaches the Pin and Cut stage
- **THEN** the first window's two endpoints carry anchor badges, its four interior cities are highlighted, and the tour outside the window is dimmed

#### Scenario: A splice preserves the endpoints

- **WHEN** a window splices a new interior order
- **THEN** both endpoint cities keep their tour positions, every city still appears once, and the removed and added edges are drawn

### Requirement: POPMUSIC offset-0 scan exposes seam blindness

The Offset-0 Scan stage SHALL evaluate the offset-0 windows in scan order, splice the improving interior tangle, and show that a crossing straddling the boundary between two adjacent windows survives because neither window can move its pinned endpoint.

#### Scenario: Interior tangle is spliced

- **WHEN** the scan reaches the window whose interior contains the clean tangle
- **THEN** the explainer reports `current`, `candidate`, and a negative delta, splices the new order, and lowers the total length by exactly that delta

#### Scenario: Seam crossing survives

- **WHEN** the offset-0 scan completes
- **THEN** the seam crossing is still drawn, the two windows on either side of it both report `unchanged`, and the explainer names the boundary they share

### Requirement: POPMUSIC half-shift scan repairs the seam

The Half-Shift Repair stage SHALL run the offset-`R/2` windows, show that the shifted window straddles the old offset-0 boundary and contains both crossing edges, and splice its exact interior order. It SHALL include a window that wraps across the `15 -> 0` seam.

#### Scenario: Shifted window removes the crossing

- **WHEN** the half-shift scan reaches the window that straddles the old boundary
- **THEN** the explainer reports a negative delta, splices the order, and the crossing disappears from the tour

#### Scenario: Wrapping window is shown

- **WHEN** the half-shift scan reaches the window that starts at position 15
- **THEN** the ring shows the window bracket wrapping across the `15 -> 0` seam and the window's verdict

### Requirement: POPMUSIC tolerance guard and early stop

Every window SHALL be judged by the solver's guard: `unchanged` when the exact order equals the current order, `within eps` when a different order does not satisfy `candidate < current - eps` with `eps = 1e-6 · max(|current|, 1)`, and `splice` otherwise. A pass with zero splices SHALL stop the run before the four-pass cap.

#### Scenario: Converged pass stops early

- **WHEN** the explainer runs the pass after the seam repair
- **THEN** every window reports `unchanged` or `within eps`, the pass records zero splices, and the explainer states that the run stops at pass 2 of at most 4

#### Scenario: Tolerance is visible

- **WHEN** a window verdict is shown
- **THEN** the explainer shows that window's `eps` alongside `current` and `candidate`

#### Scenario: Within-eps branch is unit tested

- **WHEN** the pinned fixture never produces a `within eps` verdict
- **THEN** the branch is covered by a unit test on a mirror-symmetric window whose exact order differs but whose cost ties, and the legend still explains the verdict

### Requirement: POPMUSIC scan mode toggle

The explainer SHALL offer a Scan mode toggle between `Offset 0 + R/2` (default) and `Offset 0 only`. Changing it SHALL pause playback and rebuild the frames from the Offset-0 Scan stage onward; the seed, pin, and offset-0 scan frames SHALL show the same tour, window, and statistics in both modes, with only the pending half-shift slots differing.

#### Scenario: Offset 0 only leaves the crossing

- **WHEN** the visitor selects `Offset 0 only` and runs to the end
- **THEN** the run stops after a pass with zero splices, the seam crossing is still drawn, and the final length is higher than in the default mode by the repair's delta

#### Scenario: Default mode removes the crossing

- **WHEN** the visitor runs to the end in `Offset 0 + R/2`
- **THEN** the final tour has no crossing and its length equals the seed length plus every accepted delta

#### Scenario: Mode change rebuilds later frames

- **WHEN** the visitor changes the scan mode on the Half-Shift Repair or Tolerance and Convergence stage
- **THEN** playback pauses, the explainer returns to the first frame of the Offset-0 Scan stage, and the frames after it follow the selected mode

#### Scenario: Mode change keeps an offset-0 scan position

- **WHEN** the visitor changes the scan mode while on the Offset-0 Scan stage
- **THEN** playback pauses and the current frame stays, because the seed, pin, and offset-0 scan frames show the same tour, window, and statistics in both modes; only the pending half-shift slots differ

### Requirement: POPMUSIC window inspection

The cyclic tour ring SHALL show every window of the current pass as an operable slot. Hovering, focusing, or activating a slot SHALL show its pinned endpoints, interior cities, `current` and `candidate` open-path costs, and verdict, without changing the playback position.

#### Scenario: Slot reports its window

- **WHEN** the visitor activates the slot of a window that the current frame has already evaluated
- **THEN** the explainer shows that window's endpoints `(u, v)`, interior set, `current`, `candidate`, delta, and verdict from the simulation, and the playback position does not change

#### Scenario: Pending slot reveals no costs

- **WHEN** the visitor inspects a window that the current frame has not evaluated yet
- **THEN** the explainer shows its endpoints and interior and says it is not yet evaluated, without showing `current`, `candidate`, or a verdict

#### Scenario: Slots are keyboard operable

- **WHEN** a visitor uses only the keyboard
- **THEN** each window slot can be focused and activated, exposes its selected state, and its details reach the screen-reader summary

### Requirement: POPMUSIC statistics are honest

Every length, delta, tolerance, and count SHALL be computed from the pinned fixture coordinates. The statistics SHALL state that the explainer uses a teaching `R = 6` (`4 · 2^4 = 64` DP states) while production uses `R = 14` (`12 · 2^12 = 49,152` states).

#### Scenario: Statistics panel contents

- **WHEN** a scan frame is shown
- **THEN** the panel reports the pass, offset, active window, `current`, `candidate`, delta, splices accepted, and total length

#### Scenario: Teaching R is disclosed

- **WHEN** the visitor reaches the Pin and Cut stage
- **THEN** the explainer shows the teaching `R = 6` versus production `R = 14` note with both state counts

#### Scenario: No fabricated improvement

- **WHEN** any delta or total length is displayed
- **THEN** it equals the value recomputed from the fixture coordinates, and the total length changes only on a `splice` verdict
