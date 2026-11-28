# Spec Delta

## ADDED Requirements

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
