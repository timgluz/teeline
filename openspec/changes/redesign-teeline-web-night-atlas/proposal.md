# Proposal

## Why

The public teeline-web site reads as an AI-generated dark developer template: near-black
canvas with an indigo accent, the same eyebrow, heading and card grid on every landing
section, identical 2x2 feature cards, emoji and text-glyph icons, and an all-light
interactive explainer embedded in a dark shell. Page headers, footers, button styles and
metadata differ from route to route, so the site does not feel like one product.

`docs/web-design.md` is part of the cause. It mandates a bento grid, a Lucide/Phosphor icon
set and Linear/Vercel as the craft reference, which are the same generic patterns the
redesign must remove. The product has a strong, specific subject (routes, tours, maps,
measured benchmarks) that the current presentation barely uses.

## What Changes

- Replace the visual direction with **Night atlas**: a dark survey-instrument identity built
  from ink-green surfaces, warm cream text, a survey amber accent, a route-cyan data accent,
  an editorial display serif and mono numerics. No blue-purple gradient, no indigo brand.
- Make the TSP route the structural identity motif, not a faint background: a route-line
  rule, city-dot markers, coordinate metadata strips, and a wordmark glyph built from the
  real berlin52 tour.
- Unify the public shell: one layout owns head metadata, skip link, topbar, footer and main
  landmark. `LandingLayout` stops duplicating `BaseLayout`; docs pages keep their sidebar as
  a variant of the same shell.
- Introduce one component language: page header, section, plate/figure, button and link
  styles, metadata row, table, status text and focus treatment. Remove one-off indigo
  buttons, pill tags and card variants.
- Recompose the public pages around their content: landing, algorithms index, problems
  index, solver, algorithm and problem docs, blog index and post, API key, WebMCP, TSP
  guide, 404.
- Treat explainers as **field plates**: keep the existing light working surface, but frame it
  as an intentional paper inset with a caption and shared tokens instead of an accidental
  light page inside a dark shell. Explainer simulation logic and controls stay unchanged.
- Remove anti-slop patterns: eyebrow pills above headings, the pulsing "live" badge,
  equal-weight card grids, decorative arrows on every CTA, backdrop blur on the topbar,
  emoji and text-glyph icons in site chrome, and fabricated terminal output.
- Make displayed facts derive from real sources: algorithm counts from `nav-data`, no stale
  `v0.2.1` footer string, no invented CLI timing or iteration numbers, benchmark provenance
  preserved.
- Make motion functional and controllable: one hero solver animation with a pause control
  and reduced-motion handling; no scroll reveals, parallax or decorative pulsing.
- Fix accessibility gaps the redesign touches: skip link, `aria-current` navigation,
  Escape-closable mobile menu, keyboard-operable chart points with a table alternative,
  visible focus, landmark structure, and WCAG AA contrast in both the dark shell and the
  paper plate.
- Rewrite `docs/web-design.md` so the design direction is the new source of truth and the
  dropped bento, icon-library and Linear/Vercel rules are recorded as removed.
- Update Playwright expectations where page copy or control names change. Solver behavior,
  benchmark data, URLs, API contracts and WASM output do not change.

## Capabilities

### New Capabilities

- `web-design-language`: the public site's visual identity, shared shell, component language,
  page composition, content honesty, motion, accessibility and explainer plate surface.

### Modified Capabilities

None. `web-explainers` behavior is preserved: every explainer stays at its route, keeps its
controls, keyboard operation and accessible summaries, and keeps the "Open interactive
explainer" link. Only its surrounding presentation and shared color tokens change.

## Impact

- `teeline-web/src/layouts/` (`BaseLayout`, `DocsLayout`, remove or collapse `LandingLayout`).
- `teeline-web/src/components/` (Topbar, Sidebar, landing sections, benchmark and results
  components, API key manager, new shared shell and plate components).
- `teeline-web/src/pages/` (all public routes listed above).
- `teeline-web/src/styles/global.css` (tokens, type roles, component classes, focus, motion).
- `teeline-web/src/explainers/*` (CSS tokens and status copy only, no simulation changes).
- `teeline-web/src/lib/family-palette.ts` and chart labels (chart palette mapped onto the new
  design tokens).
- `teeline-web/package.json` (display and mono font packages).
- `teeline-web/public/` and `scripts/gen-og-images.mjs` (route glyph favicon and OG cards).
- `teeline-web/tests/` (Playwright copy and selector expectations).
- `docs/web-design.md` (rewritten design direction).
- No changes to Rust crates, `teeline-api`, `teeline-wasm`, benchmark schema, published data
  or algorithm behavior.
