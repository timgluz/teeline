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
