# teeline-web design system: Night atlas

This document is the authoritative visual direction for `teeline-web`. Every agent and
contributor changing a public page reads it before editing and follows it in the same PR.
`AGENTS.md` links here from the "Web design and explainers" row.

The behavioral contract lives in the OpenSpec capability `web-design-language`. During the
redesign it is at
`openspec/changes/redesign-teeline-web-night-atlas/specs/web-design-language/spec.md`; after
archive it moves to `openspec/specs/web-design-language/spec.md`. This document explains the
visual system and the reason for each decision. Where the two disagree, the capability spec
wins.

## 1. Design read

Reading this as: a learning-oriented TSP solver for developers, students and researchers,
with the visual language of a survey instrument and a field guide, at dial ENERGY 2 /
RHYTHM 2 / MOTION 1.

| Dial | Value | Reason |
|---|---|---|
| ENERGY | 2 | The site is a working tool and a guide, so it should feel alert without becoming a campaign page. |
| RHYTHM | 2 | Dense docs and tables need a steady frame; the landing page and family guide need visible variation. |
| MOTION | 1 | Motion explains solver state only; reading and benchmarking stay calm. |

The test for every new section: swap the logo and product name for another TSP project. If
the page still looks like teeline because of route geometry, typography and composition, the
identity is working. If not, it is still a template.

## 2. Core identity

The TSP route is the brand. Use it as structure, not as a faint background:

- A route polyline with city dots is the shared section rule and page-header motif.
- The wordmark pairs the lowercase `teeline` text with a small glyph built from the real
  berlin52 tour, not an invented abstract logo.
- Metadata is presented like a map legend: city counts, distance type, family, version and
  benchmark coverage in mono, separated by thin route ticks.
- The solver canvas, benchmark plot, minimap and explainer plates are all route or data
  surfaces, never decorative illustration.

The product is a tool with a point of view, not a marketing shell. Do not add generic
illustrations, 3D characters, abstract blobs or stock icons.

## 3. Palette

Tokens are defined once in the `@theme` block of `teeline-web/src/styles/global.css`. Use
Tailwind utilities or the matching CSS variables. Never introduce a new hex value in a page
or component.

| Token | Value | Use |
|---|---|---|
| `canvas` | `#0C100E` | page background |
| `surface` | `#141A17` | plates, cards, panels |
| `surface-2` | `#1C2420` | hover and nested surfaces |
| `border` | `#2A3530` | 1px rules |
| `border-hover` | `#46564E` | hover border and focus support |
| `text` | `#F0ECE2` | primary text |
| `text-dim` | `#9AA69E` | secondary text and metadata |
| `accent` | `#E8873A` | survey amber: primary action and active route |
| `accent-ink` | `#0C100E` | text on amber |
| `accent-dim` | `rgba(232, 135, 58, 0.14)` | selected and hover fills |
| `route` | `#5EEAD4` | route lines, links and data focus |
| `route-dim` | `rgba(94, 234, 212, 0.14)` | chart hulls and route fills |
| `positive` | `#34D399` | improvement and success |
| `negative` | `#F87171` | errors and regression |
| `paper` | `#F2EDE3` | explainer field plate |
| `paper-ink` | `#1E241F` | text on paper |
| `paper-muted` | `#5B635C` | secondary text on paper |
| `paper-rule` | `#D6CDBA` | rules on paper |
| `paper-accent` | `#B4441F` | active state on paper |

Rules:

- Text on amber is `accent-ink`. White text on amber fails normal-size contrast.
- The working palette is neutral surfaces plus one amber action accent and one route-cyan
  data accent. Positive and negative are reserved for state.
- The chart family palette is a categorical data layer, not UI decoration:
  exact `#F87171`, constructive `#34D399`, local `#E8873A`, relaxation `#60A5FA`,
  meta `#A78BFA`, utility `#9AA69E`. Family meaning must stay constant across charts.
- No indigo brand color. No blue-to-purple or purple-to-pink gradient. No neon glow.
- Every text and control combination meets WCAG AA: 4.5:1 for normal text and 3:1 for large
  text, in both the dark shell and the paper plate.

## 4. Typography

| Role | Family | Weights | Reason |
|---|---|---|---|
| Display | Fraunces variable | 500, 600 | A soft serif gives the atlas an editorial voice instead of the default dev-tool grotesque. |
| Body and UI | IBM Plex Sans | 400, 500, 600 | Technical and readable, paired with Plex Mono, without using the AI-default Inter. |
| Data and code | IBM Plex Mono | 400, 500 | Tabular numerics for tour lengths, gaps, runtimes, IDs, file extensions and code. |

- Self-host through Fontsource. No third-party font CDN.
- Scale: 13px metadata, 15px compact UI, 16px body, 18px lead, 24px H3, 32px H2, 40px docs
  H1, 52px landing H1. Never go beyond 56px.
- Display tracking is `-0.02em`. Mono labels stay in normal case with `0.02em`; never use
  wide-tracked uppercase eyebrows.
- Body line height is 1.6. Headings use 1.1 to 1.2.
- Numbers, algorithm IDs, file extensions and metrics always use Plex Mono with tabular
  numerals.

## 5. Shell and page composition

One shell owns every public page: skip link, topbar, main landmark, footer. `BaseLayout` is
that shell. `DocsLayout` adds the documentation sidebar inside it. There is no separate
landing layout.

### Page header

Every page has exactly one H1 in a shared page header. The header may carry a standfirst and
a metadata strip. The metadata strip uses mono text, route ticks and real values only. Do not
put a pill or label above the H1 that repeats the H1.

### Landing

1. Asymmetric hero: copy on the left, live tour plate on the right. The H1 is the focal
   point. The tour plate owns the solver status and the pause control.
2. Algorithm family guide: a route-ordered list, one row per family, with its reason and real
   solver links. It is not a grid of equal cards.
3. Benchmark plate: one wide measured chart with provenance and budget notes.
4. Access legend: a definition list of the real access surfaces with example code.
5. Shared footer.

No "How it works" three-step row, no logo strip, no testimonial, no pricing card, no
fake terminal window.

### Indexes

Algorithms and problems use the shared page header, then content-driven groups with the
shared table treatment. Group markers are route dots, not emoji. Counts come from
`nav-data` or the content collection.

### Solver

`/solve/` is the tool's own screen. It has an H1, a route-line stepper, plate-based drop
zones and a result plate. The wizard never becomes the landing hero. Mobile keeps compact
step labels visible.

### Docs

The sidebar groups carry route markers and a clear active row. The breadcrumb uses the shared
metadata style. Prose headings use Fraunces, code uses Plex Mono, and links use the route
color. The explainer action sits in the page header as a secondary action and keeps the
accessible name `Open interactive explainer for <name>`.

### Blog, auth and utility pages

Blog, API key, WebMCP, the TSP guide and the 404 page use the same header, prose and footer.
Blog entries show real dates and tags. Back links are breadcrumbs, not arrow buttons.

## 6. Components

Use the shared classes in `global.css`; do not restyle a button or card inline.

- **Primary action**: amber background, `accent-ink` text, 4px radius, visible hover,
  active, disabled and focus states.
- **Secondary action**: transparent surface, 1px `border`, text color, same shape and states.
- **Quiet action**: text only, route color, underline on hover.
- **Plate**: `surface` background, 1px `border`, 8px radius, optional caption and provenance
  line. Plates frame real content, not decoration.
- **Paper plate**: the explainer inset, with the paper tokens and a caption.
- **Data table**: shared header, row, hover and focus treatment; scrolls inside its plate on
  narrow screens.
- **Status**: text plus a small shape or route glyph, never color alone.
- **Metadata**: mono, separated by route ticks, no pill background.

Arrows appear only when they mean direction: an external link or a cross-page jump. They are
not the default decoration on every button. Do not use text glyphs such as `▶`, `⬇`, `↻` or
emoji as icons. Use a small inline SVG that communicates the action.

## 7. Motion

One animated thing per page, and only when it communicates solver state.

- The hero tour is a TS-only 2-opt replay. It has a labelled Pause/Resume control and starts
  static when `prefers-reduced-motion: reduce` matches.
- Status changes may use a short color or text transition. No pulsing dot.
- Hover changes border and surface, not scale or glow.
- No scroll-triggered fade-up, stagger, count-up or parallax.
- Nothing moves for more than 5 seconds without a pause control.

## 8. Explainer field plates

The 24 Preact explainers keep their light working surface, but it is framed as a paper field
plate inside the Night atlas shell. This is a deliberate inset, not a second theme.

- `ExplainerPlate` provides the paper background, caption and plate number.
- Explainer CSS uses the scoped `--plate-*` variables instead of hardcoded light hex values.
- Simulation logic, class names used by tests, control labels and accessible summaries do not
  change.
- Emoji in explainer status chips and legends become plain state words such as `improved`,
  `rejected`, `accepted` or `paused`.
- Each explainer is checked at 1440px and 390px for contrast, overflow, readable legends and
  operable controls.

## 9. Accessibility

- Every page has a skip link, one `main`, one H1, `header`/`nav` and `footer` landmarks.
- Every interactive element is keyboard reachable with a visible focus ring.
- The mobile menu closes with Escape and returns focus to its toggle.
- The benchmark chart exposes every plotted point to keyboard focus and has a data-table
  alternative built from the same data.
- Interactive targets are at least 44 by 44 CSS pixels on narrow screens.
- Disabled controls use `cursor: not-allowed`; enabled controls use `cursor: pointer`.
- No `user-scalable=no` or `maximum-scale=1`.
- Images have `alt`; decorative images use `alt=""`.

## 10. Content integrity

- Counts and versions come from their source of truth: `nav-data`, the content collection or
  package metadata. No hardcoded algorithm counts.
- Benchmark visuals use real published data and keep their provenance and budget notes.
- Do not invent terminal output, timings, iterations, statistics, testimonials or customer
  claims. If an example needs output, label it as illustrative or leave it out.
- No bare version string in the footer.
- Hand-written site copy uses no em dashes. Existing blog and algorithm body prose keeps its
  author voice; do not mechanically rewrite it in a design change. Structural frontmatter and
  displayed metadata may change when the page shell moves them. A duplicate source H1
  may stay for readers of the raw markdown and be hidden by the docs shell.
- Avoid AI marketing words: seamless, powerful, next generation, revolutionary, cutting edge,
  effortless.

## 11. Removed rules

These were in the previous direction and are no longer valid:

- **Bento grid**: removed. Section composition follows the content. A large tile is allowed
  only when one item genuinely dominates, not as the default layout.
- **Lucide/Phosphor icon set**: removed. No icon library is installed. Use route-specific or
  state-specific inline SVG, or no icon.
- **Linear/Vercel as the reference floor**: removed. The near-black canvas, indigo accent and
  mono-label template is the look this direction replaces.
- **Pulsing live status dot**: removed. Status is text plus a static shape.
- **Backdrop blur on the topbar**: removed. The topbar is solid canvas with a hairline.
- **Pill-shaped controls**: removed. Controls use a small consistent radius.
- **Equal-weight feature card grids**: removed. Use a guide, list, table or plate that fits
  the content.

## 12. Review checklist

Before opening a web PR, check:

- [ ] The page uses the Night atlas tokens and the three type roles.
- [ ] There is one H1 and the shared page header.
- [ ] The section composition follows the content, not a repeated card template.
- [ ] Every displayed count, version and benchmark number has a real source.
- [ ] Every interactive element works, is keyboard reachable and has a visible focus state.
- [ ] The page has no horizontal overflow at 320px and 390px.
- [ ] Motion is functional and stops under reduced motion.
- [ ] The change includes the antislop Delivery Gate report with element-by-element
      click-through evidence.
- [ ] `docs/web-design.md` and the `web-design-language` capability spec agree.

When a page needs to deviate from this document, the PR states the reason in one line and
updates this document in the same PR. A deviation without a written reason is a regression.
