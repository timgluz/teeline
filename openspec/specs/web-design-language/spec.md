# web-design-language Specification

## Purpose

Defines the public teeline-web presentation: a coherent Night atlas identity, one shared
page shell and component language, content-driven page composition, honest data, functional
motion, and accessible behavior across every public route.

## Requirements

### Requirement: Shared public shell

Every public page SHALL render inside one shell that provides a skip link, a topbar with the
same destinations, a main landmark, and a footer. The shell SHALL expose the current page in
the navigation and SHALL keep the mobile menu operable without a mouse.

#### Scenario: Every page has the shared landmarks

- **WHEN** any public page renders
- **THEN** it contains a skip link, a header with site navigation, one main landmark, and the shared footer

#### Scenario: Navigation exposes the current destination

- **WHEN** a visitor opens `/algorithms/` or any `/algorithms/<id>/` page
- **THEN** the Algorithms navigation item carries `aria-current="page"` and a visible active state

#### Scenario: Mobile menu closes with Escape

- **WHEN** the mobile menu is open and the visitor presses Escape
- **THEN** the menu closes and focus returns to the menu toggle

#### Scenario: Footer is consistent across routes

- **WHEN** the landing page, an index page, a docs page, and the blog render
- **THEN** each shows the same footer navigation and no bare version string

### Requirement: Night atlas visual identity

The public site SHALL use the Night atlas identity: warm dark ink surfaces, cream primary
text, one amber action accent, one route-cyan data accent, and neutral hairline borders. It
SHALL NOT use an indigo brand color or a blue-purple gradient as its default treatment.

#### Scenario: Night atlas tokens replace legacy indigo

- **WHEN** any public page renders
- **THEN** its canvas, surfaces, text, borders and actions use Night atlas tokens, and no legacy indigo brand color remains

#### Scenario: Text meets WCAG AA

- **WHEN** an automated contrast check runs over the dark shell and the paper plate
- **THEN** normal text reaches at least 4.5:1 and large text reaches at least 3:1

#### Scenario: Palette stays bounded

- **WHEN** a page is reviewed for color usage
- **THEN** decorative colors are limited to the neutral surfaces plus the amber action accent and cyan data accent, with positive and negative reserved for state

### Requirement: Route motif and wordmark

The public site SHALL express its identity through the TSP route: route-line rules, city-dot
markers, coordinate-style metadata, and a wordmark glyph built from the real berlin52 tour.
The motif SHALL NOT be a generic geometric logo or a stock icon set.

#### Scenario: Wordmark carries the route glyph

- **WHEN** the topbar renders
- **THEN** it shows the route glyph beside the lowercase `teeline` wordmark with an accessible name

#### Scenario: Route geometry is structural

- **WHEN** page headers and section rules render
- **THEN** at least the shared page header uses route geometry with city-dot markers, rather than a decorative background pattern

#### Scenario: No stock icon language

- **WHEN** site chrome and page sections render
- **THEN** no emoji, text glyph, or generic icon-library set is used as decoration; any glyph present is route-specific or communicates a real state

### Requirement: Page header and composition

Every public page SHALL have exactly one H1 inside a shared page header, with a metadata
strip when real metadata exists. Section composition SHALL follow the content instead of a
repeated eyebrow, heading and equal-card-grid template.

#### Scenario: Every page has one H1

- **WHEN** the algorithms index, a problem page, the solver page, a blog post, and the 404 page render
- **THEN** each page shows exactly one visible H1

#### Scenario: Shared header treatment

- **WHEN** an index, docs or tool page renders
- **THEN** its title, standfirst and metadata strip use the shared page-header component

#### Scenario: No template section rhythm

- **WHEN** the landing page is reviewed
- **THEN** it has no eyebrow pill above the H1 and no sequence of identical 2x2 feature card grids; the algorithm families use a content-driven guide layout

#### Scenario: Metadata comes from source data

- **WHEN** a metadata strip shows an algorithm count, problem size, type or version
- **THEN** the value is derived from `nav-data`, the content collection or package metadata, not a hardcoded copy

### Requirement: Component language

The public site SHALL use one set of button, link, plate, table, status and metadata styles.
Primary actions SHALL use the amber action accent with accessible label contrast, secondary
actions SHALL use a hairline border, and decorative arrows or pill badges SHALL NOT appear by
default.

#### Scenario: Buttons share shape and states

- **WHEN** primary and secondary actions render
- **THEN** they share the same shape, hover, active, disabled and focus treatments, and the primary action uses dark text on amber

#### Scenario: Arrows only where they mean something

- **WHEN** a same-site action renders
- **THEN** it has no decorative arrow; an external or cross-page link may use one arrow with an accessible label

#### Scenario: Plates frame real data

- **WHEN** a benchmark chart, problem minimap or explainer renders
- **THEN** it is framed as a plate with a caption and, where applicable, provenance text

#### Scenario: Tables share one treatment

- **WHEN** the algorithms, problems or results tables render
- **THEN** they share header, row, hover and focus treatment and scroll inside their plate on narrow viewports

### Requirement: Explainer field plate

Explainer routes SHALL present the existing interactive explainer inside a paper field plate
with a caption and shared tokens. Explainer controls, simulation behavior and accessible
summaries SHALL remain unchanged.

#### Scenario: Explainer is framed as a plate

- **WHEN** a visitor opens `/algorithms/2opt/explainer/`
- **THEN** the interactive surface appears inside a paper plate with a caption, while the surrounding shell stays Night atlas dark

#### Scenario: Explainer behavior is preserved

- **WHEN** the explainer end-to-end specs run after the redesign
- **THEN** every stage, control and simulation assertion still passes

#### Scenario: Plate text meets contrast

- **WHEN** explainer labels, controls and status text render on the paper plate
- **THEN** normal text reaches at least 4.5:1 and large text reaches at least 3:1

#### Scenario: Plate remains usable on mobile

- **WHEN** an explainer is viewed at 390px wide
- **THEN** the page has no horizontal overflow and its controls remain operable

### Requirement: Functional motion with control

The public site SHALL use motion only to communicate state. The hero tour animation SHALL
have a labelled pause and resume control, and SHALL start static when reduced motion is
requested. No scroll-triggered or decorative looping animation SHALL ship.

#### Scenario: Hero animation can be paused

- **WHEN** the hero tour is running and the visitor activates Pause
- **THEN** the tour stops at its current state and a Resume control continues it

#### Scenario: Reduced motion starts static

- **WHEN** the visitor requests reduced motion
- **THEN** the hero shows a static solved tour, no pulsing status dot runs, and no looping animation starts

#### Scenario: No decorative scroll motion

- **WHEN** a visitor scrolls any public page
- **THEN** no fade-up, parallax, count-up or looping decorative animation runs

### Requirement: Keyboard and navigation access

All public interactive controls SHALL be keyboard operable with a visible focus indicator.
The benchmark chart SHALL expose every plotted point to keyboard users and SHALL provide a
data-table alternative.

#### Scenario: Chart points are focusable

- **WHEN** a keyboard user tabs through the benchmark chart
- **THEN** each plotted point receives focus, shows its detail, and exposes an accessible name with solver, runtime and quality

#### Scenario: Data table mirrors the chart

- **WHEN** the visitor activates the chart's data-table control
- **THEN** a table shows the same solver, runtime and quality values as the plotted points

#### Scenario: Focus is always visible

- **WHEN** any link, button, input, select or chart point receives focus
- **THEN** a visible focus indicator remains, with contrast against its background

#### Scenario: Mobile menu is keyboard operable

- **WHEN** a keyboard user opens the mobile menu
- **THEN** every item is reachable, Escape closes the menu, and focus returns to the toggle

### Requirement: Content honesty

The public site SHALL derive displayed counts and versions from their source of truth and
SHALL NOT present invented terminal output, statistics, testimonials or claims. Benchmark
numbers SHALL keep their measured provenance.

#### Scenario: Algorithm counts match the registry

- **WHEN** the landing page or TSP guide displays an algorithm count
- **THEN** the count equals `ALGORITHM_COUNT`

#### Scenario: No stale release string

- **WHEN** the footer renders
- **THEN** it shows no hardcoded release version; if a version is shown, it matches package metadata

#### Scenario: Example output is not fake evidence

- **WHEN** an access example shows command output
- **THEN** any timing or iteration value is omitted or explicitly labelled as illustrative, never presented as a measured result

#### Scenario: Benchmark provenance remains visible

- **WHEN** a benchmark chart or table renders
- **THEN** the measured data and its budget or provenance notes remain visible

### Requirement: Responsive public pages

Every public page SHALL remain usable from 320px to 1440px wide without horizontal overflow,
clipped content or interactive targets smaller than 44px. Dense tables SHALL scroll inside
their plate rather than widening the document.

#### Scenario: Narrow viewports have no overflow

- **WHEN** the landing page, solver, algorithms index, problem page and blog render at 320px and 390px
- **THEN** the document has no horizontal overflow and text stays inside its container

#### Scenario: Touch targets meet the minimum

- **WHEN** interactive controls render on a narrow viewport
- **THEN** each target provides at least a 44px by 44px activation area

#### Scenario: Tables scroll inside their plate

- **WHEN** a dense table is viewed on a narrow viewport
- **THEN** the table scrolls horizontally inside its plate and the page itself does not

### Requirement: Authoritative design direction

`docs/web-design.md` SHALL be the authoritative Night atlas direction. It SHALL state the
design dials, palette, type roles, composition rules, motion policy and accessibility
constraints, and SHALL record the removed bento-grid, icon-library and Linear/Vercel rules.

#### Scenario: Dials are explicit

- **WHEN** a reviewer reads `docs/web-design.md`
- **THEN** it states ENERGY 2, RHYTHM 2 and MOTION 1 with a one-line reason for each

#### Scenario: Removed rules are recorded

- **WHEN** the document is searched for bento, Lucide, Phosphor or Linear/Vercel mandates
- **THEN** none is presented as a current rule, and the removal is recorded

#### Scenario: Decisions are traceable

- **WHEN** a reviewer questions a color, type, layout, icon or motion decision
- **THEN** the document gives a one-line reason for that decision
