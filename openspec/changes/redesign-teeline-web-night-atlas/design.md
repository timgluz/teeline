# Design

## Context

See `proposal.md` for motivation and `specs/web-design-language/spec.md` for the contract.

teeline-web is a static Astro 7 site with Tailwind v4 configured CSS-first in
`src/styles/global.css`. `BaseLayout` owns head metadata and the topbar for most routes;
`LandingLayout` duplicates fonts, head tags and the topbar for `/`; `DocsLayout` adds a
sidebar. Inter and JetBrains Mono are self-hosted through Fontsource. Tailwind utilities are
used directly in pages and components, with a layer of component classes for the solver UI.

The 24 Preact explainers are client islands. Each carries its own CSS string and light
palette, and the explainer page places that light surface inside the dark shell. Charts draw
with hardcoded axis and family colors. Playwright specs pin headings, control names, chart
framing, minimap attributes and explainer behavior. `scripts/gen-og-images.mjs` renders
problem cards on a `#f6f8fa` background.

The redesign must change presentation without changing solver behavior, routes, benchmark
data, explainer controls, API contracts or the published WebAssembly output. The site stays
static, and fonts stay self-hosted.

## Goals / Non-Goals

**Goals:**

- One token set, one shell, one component language across all public routes.
- A specific Night atlas identity that would not survive a logo swap onto another product.
- Content-driven page composition with a varied section rhythm.
- A deliberate paper field-plate surface for explainers instead of an accidental light page.
- Honest content, functional motion and keyboard access on every redesigned surface.
- A design document that explains every major decision in one line.

**Non-Goals:**

- Rewriting explainer simulation logic, class names used by tests, or algorithm fixtures.
- Changing routes, page data, benchmark schema, API endpoints or WASM behavior.
- Adding a light/dark theme toggle. Night atlas is a deliberate fixed dark theme; the paper
  plate is the only light surface.
- Adding new product features, navigation destinations or content sections.
- Replacing Astro, Tailwind, Preact or the content collections.
- Redesigning the Qt, CLI or API surfaces.

## Decisions

### 1. Direction and dials

Night atlas: a dark survey-instrument and field-guide language. The dials are fixed at
ENERGY 2 / RHYTHM 2 / MOTION 1.

| Dial | Value | One-line reason |
| --- | --- | --- |
| ENERGY | 2 | The site is a working tool and a learning guide, so it should feel alert but not like a campaign page. |
| RHYTHM | 2 | Dense docs and tables need a steady frame, while the landing page and family guide need visible variation. |
| MOTION | 1 | Motion only explains solver state; reading and benchmarking must stay calm. |

Alternatives considered: a light field-guide theme (rejected because all charts, explainers,
Shiki code and OG assets would need a second verified theme), and keeping the existing
near-black and indigo tokens (rejected because it preserves the generic developer-template
look the change exists to remove).

### 2. Palette and tokens

Replace every color token in `@theme`. Raw hex values are allowed only in the token block,
the chart data palette and generated assets.

| Token | Value | Use |
| --- | --- | --- |
| `canvas` | `#0C100E` | page background |
| `surface` | `#141A17` | plates, cards, panels |
| `surface-2` | `#1C2420` | hover, nested surfaces |
| `border` | `#2A3530` | 1px rules |
| `border-hover` | `#46564E` | hover and focus support |
| `text` | `#F0ECE2` | primary text |
| `text-dim` | `#9AA69E` | secondary text and metadata |
| `accent` | `#E8873A` | survey amber, primary action and active route |
| `accent-ink` | `#0C100E` | text on amber |
| `accent-dim` | `rgba(232, 135, 58, 0.14)` | selected and hover fills |
| `route` | `#5EEAD4` | route lines, data focus, links |
| `route-dim` | `rgba(94, 234, 212, 0.14)` | chart hulls and route fills |
| `positive` | `#34D399` | improvement and success |
| `negative` | `#F87171` | errors and regression |
| `paper` | `#F2EDE3` | explainer plate |
| `paper-ink` | `#1E241F` | text on paper |
| `paper-muted` | `#5B635C` | secondary text on paper |
| `paper-rule` | `#D6CDBA` | rules on paper |
| `paper-accent` | `#B4441F` | active state on paper |

Primary buttons use `accent` with `accent-ink` text. White on amber is rejected because it
would not reach AA at normal label sizes. Body text, `text-dim`, amber and cyan are checked
against `canvas`; paper inks are checked against `paper`.

The chart family palette is a data-visualization layer, not UI decoration: exact `#F87171`,
constructive `#34D399`, local `#E8873A`, relaxation `#60A5FA`, meta `#A78BFA`, utility
`#9AA69E`. Family meaning stays fixed across the landing chart and algorithm pages.

Alternative considered: keep the exact black/indigo palette and change only layout. Rejected
because the palette is the strongest reason the site reads as a Linear-style template.

### 3. Typography

| Role | Family | Weights | Reason |
| --- | --- | --- | --- |
| Display | Fraunces variable | 500, 600 | A soft serif gives the atlas an editorial voice instead of the default dev-tool grotesque. |
| Body and UI | IBM Plex Sans | 400, 500, 600 | Technical, readable and paired with Plex Mono, without being the AI-default Inter. |
| Data and code | IBM Plex Mono | 400, 500 | Tabular numerics for tour lengths, gaps, runtimes, IDs and file extensions. |

Fonts stay self-hosted through Fontsource. Add `@fontsource-variable/fraunces`,
`@fontsource/ibm-plex-sans` and `@fontsource/ibm-plex-mono`; remove Inter and JetBrains Mono.
Load only the listed weights. No third-party font CDN.

Type scale: 13px metadata, 15px compact UI, 16px body, 18px lead, 24px H3, 32px H2, 40px
docs H1, 52px landing H1. Display tracking is `-0.02em`; mono labels use normal case and
`0.02em`, never wide-tracked uppercase eyebrows. Body line height is 1.6.

Alternative considered: keep Inter for body and add only a serif display. Rejected because
the pair still reads as the same template with a new hat. Fraunces plus Plex is a complete
voice, and Plex Mono keeps the numeric character.

### 4. Shell and component language

`BaseLayout` becomes the only document shell. It owns the head, skip link, topbar, `main`
and footer. `LandingLayout` is removed and `/` uses `BaseLayout`. `DocsLayout` keeps its
sidebar as a variant that renders inside `BaseLayout`.

New shared Astro components:

- `SkipLink`: first focusable element, targets `#main`.
- `SiteHeader` / `Topbar`: same destinations, `aria-current` from `Astro.url.pathname`,
  solid canvas background, no backdrop blur, inline SVG menu icon.
- `SiteFooter`: nav, MIT, source link and a real statement about local execution. No version
  string.
- `PageHeader`: one H1, optional standfirst and `MetaStrip`.
- `MetaStrip`: mono metadata separated by route ticks, not pill badges.
- `Plate`: framed figure with optional caption and provenance.
- `SectionRule`: route polyline with city dots, used once per major section.
- `ExplainerPlate`: paper field-plate wrapper for explainer islands.

Buttons, links, plates, tables and status text get shared classes in `global.css`:
`.btn`, `.btn--primary`, `.btn--secondary`, `.btn--quiet`, `.plate`, `.plate__caption`,
`.meta-strip`, `.data-table`, `.status`. Pages use utilities for layout only, not for
one-off button or card styling.

Topbar behavior: same five destinations (Algorithms, Solver, Problems, Blog, GitHub). The
mobile menu is a disclosure with `aria-expanded`, closes on Escape, closes on outside click,
and returns focus to the toggle. No new nav destinations are introduced.

Alternative considered: a component library such as shadcn or DaisyUI. Rejected because the
site already has a small Tailwind layer, the redesign needs a specific identity rather than a
library look, and a new dependency would enlarge the bundle for little gain.

### 5. Page composition

Landing: asymmetric hero with copy and the live tour plate; a family guide laid out as a
route-ordered list with one row per family and solver links; a wide benchmark plate; an access
legend as a definition list with example code; shared footer. No eyebrow labels, no repeated
2x2 grids, no pulsing status.

Algorithms index: page header with the live count and benchmark manifest link; one section per
family with a short reason and a table. Family headings use the route marker, not emoji or
wide-tracked labels. Interactive explainer links keep the accessible name
`Open interactive explainer for <name>`.

Problems index: page header with the real instance count; four size groups with a route dot
and a count; table. Emoji size icons are removed.

Solver: page header with H1 `Solver` and a one-line standfirst; the stepper becomes a route
line with numbered city dots; drop zones, config, checklist and results use plates. The
result tour plate and download actions keep their IDs and behavior. Mobile labels stay
visible in compact form.

Docs: sidebar groups get route markers and a clear active row; breadcrumb uses the shared
metadata style; the page header comes from frontmatter; the explainer action moves into the
page header as a secondary action while keeping the existing accessible name. Prose styles
use the new tokens, Fraunces headings and Plex Mono code.

Blog, API key, WebMCP and TSP guide: page header, prose, shared footer. Blog entries show real
dates and tags. Back links become breadcrumbs, not arrow buttons.

404: one H1, a dead-end route line, and destination plates.

Alternative considered: keep the existing landing section order and only restyle cards.
Rejected because uniform section rhythm and equal card grids are the main template tells.

### 6. Explainer field plates

`ExplainerPlate` wraps every explainer in a `<figure class="plate plate--paper">` with a
caption and optional plate number. The paper surface defines scoped CSS variables
(`--plate-bg`, `--plate-ink`, `--plate-muted`, `--plate-rule`, `--plate-accent`,
`--plate-positive`, `--plate-negative`). Each explainer's CSS string replaces hardcoded light
colors with those variables. Simulation code, class names used by tests, control labels and
accessible summaries stay unchanged.

Emoji in explainer status chips and legends are replaced with plain state words (`improved`,
`rejected`, `accepted`, `paused`) or route-specific glyphs. This is a copy and chrome change,
not a simulation change. The per-explainer audit covers: canvas background, axis labels,
city labels, active and inactive states, legend markers, status chips, buttons, sliders,
tables and the narrow viewport.

Alternative considered: dark-theme every explainer to match the shell. Rejected because each
explainer has its own SVG palette and visual encoding, so a dark conversion would require
re-validating every chart and would risk breaking meanings. The paper plate makes the light
surface intentional and keeps the change reviewable.

### 7. Charts and data

`family-palette.ts` keeps the same family meanings and maps them to the new data palette.
SVG axis, label and text colors come from CSS variables instead of constants. The chart
remains driven by the published shards and the existing fixtures. A `Plate` caption carries
the provenance and budget notes already present.

Keyboard access: plotted points become focusable SVG elements with accessible names; focus
shows the same detail as hover. A `Show data table` control toggles a table with solver,
runtime and quality. The table is generated from the same `series.points` array, so it cannot
drift from the plot. The family filter stays as buttons with `aria-pressed`; the last visible
family still cannot be hidden.

Alternative considered: replace the custom SVG chart with a chart library. Rejected because
the existing chart is real, tested, accessible enough to extend, and a new dependency would
not improve the identity.

### 8. Motion and reduced motion

The hero tour keeps one animation: a 2-opt replay on the real berlin52 fixture. Add a
labelled Pause/Resume control next to the tour plate. The animation starts static when
`prefers-reduced-motion: reduce` matches and shows the solved tour. Remove the pulsing status
dot. Hover uses color and border changes only, with no scale or glow.

Global CSS disables non-essential animation under `prefers-reduced-motion: reduce`; the hero
script also branches explicitly so it does not rely on CSS alone. No scroll listeners or
intersection-triggered reveals are added.

Alternative considered: keep the loop without a pause control. Rejected because a loop longer
than five seconds without a pause control fails the accessibility bar, and the control also
serves visitors who want to inspect the tour.

### 9. Content honesty

Algorithm counts come from `ALGORITHM_COUNT` in `nav-data.ts`. Problem counts come from the
content collection. The footer version string is removed. Access examples lose invented CLI
output; any remaining sample output is labelled as illustrative. The benchmark chart keeps
its measured data and provisional-budget notes. No testimonials, logo strips or fabricated
metrics are added.

Hand-written site copy avoids em dashes. Existing blog and algorithm markdown keeps its
author voice; a mechanical em dash sweep of content collections is not part of this change.

Alternative considered: add a site version pulled from `package.json`. Rejected because the
package version is not a user-facing release fact and the old `v0.2.1` string had already
drifted.

### 10. Testing and verification

Add `tests/design-system.spec.ts` covering: skip link, active nav, mobile menu Escape, hero
pause, reduced motion, chart keyboard focus and data table, no horizontal overflow at 320px
and 390px, and computed contrast for the main text, dim text, primary button and paper plate.
Update existing Playwright copy expectations where headings or control names change, without
weakening the behavioral assertions.

Token contrast is checked against rendered CSS with a small contrast helper in the spec, not
a duplicated palette. Font loading, dark-only rendering and the paper plate are checked in
the same suite.

Alternative considered: a visual snapshot suite. Rejected for this change because the
project has no snapshot baseline, and adding one would create a large binary review surface.
The click-through and the focused e2e suite give better evidence with less churn.

### 11. Delivery shape

The implementation lands as three stacked PRs from one change:

1. Foundation and public shell: tokens, fonts, shell, components, landing, indexes, solver,
   blog, auth, TSP guide, 404, docs page headers.
2. Docs and assets: prose, sidebar, algorithm and problem pages, OG template and favicon
   regeneration.
3. Explainer plates: wrapper, CSS token migration, status copy, per-explainer audit.

Each PR builds and passes its slice of the suite. The stack keeps review focused and lets the
shell land before the 24 explainer files move.

## Risks / Trade-offs

- **[Risk] Fraunces changes heading metrics and can break tight layouts.** → Check every page
  at 320, 390, 768 and 1440 in the e2e suite; use a fluid H1 cap of 52px and avoid fixed
  heading heights.
- **[Risk] A 24-file explainer migration can break a visual encoding or a test selector.** →
  Change colors and chrome only, keep class names and simulation logic, and run each
  explainer's existing spec after its file changes.
- **[Risk] The dark identity can still read as a generic developer template.** → The serif
  display, route geometry, bounded amber/cyan accents and varied page composition are the
  differentiators; the design-system e2e and the Delivery Gate check them.
- **[Risk] Keyboard chart points and the data table add markup that can disturb the layout.** →
  Keep the table in a collapsible region below the plot, size it inside the plate, and assert
  the chart's existing fixture behavior.
- **[Risk] The paper plate can look like an unfinished light mode.** → Give it a caption,
  plate number, paper rule and matching OG card background; state in the design document that
  it is an intentional inset, not a theme.
- **[Risk] Removing the footer version loses a release cue.** → The footer links to the
  repository and the MIT license; release facts stay in the README and package metadata.
- **[Risk] Regenerating minimap OG cards needs staged data that CI does not have.** → Update
  the generator and the default brand card template; run the minimap regeneration where the
  staged data exists and treat missing data as a documented local step, not a build failure.
- **[Risk] The redesign touches SEO-sensitive headings and copy.** → Keep canonical URLs,
  titles, descriptions, JSON-LD and `og:*` fields unchanged except where a heading becomes
  more specific; update only the tests that pin changed copy.

## Migration Plan

1. Add the font packages and replace the token block, type roles and component classes.
2. Replace `LandingLayout` usage with the unified shell, then add `PageHeader`, `Plate`,
   `MetaStrip`, `SectionRule` and the footer.
3. Recompose the landing and top-level pages, then the docs and explainer shells.
4. Migrate explainer CSS to the plate variables and audit each explainer.
5. Update the design document, favicon, OG template and e2e specifications.
6. Run `npm run build`, `npm test`, `npm run test:e2e`, `npm run format:check` and the
   Delivery Gate click-through before opening the stack. Rollback is a revert of the token and
   shell commit; no data or API migration is involved.
