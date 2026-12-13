# Tasks

## Delivery stack

This change lands as four stacked PRs: the constitution amendment, this design
contract, the shell and public pages, and the explainer field plates. The
checklist below tracks the full change and is verified on the top branch; a
docs-only layer does not contain the implementation it describes.

## 1. Design foundation

- [x] 1.1 Add self-hosted Fraunces, IBM Plex Sans and IBM Plex Mono font packages, remove Inter and JetBrains Mono, and verify `npm run build:check` succeeds with no external font request in the built HTML.
- [x] 1.2 Replace the `@theme` tokens in `src/styles/global.css` with the Night atlas canvas, surface, border, text, amber, route-cyan, semantic and paper tokens; verify every legacy indigo value is gone and the build succeeds.
- [x] 1.3 Add the type roles, spacing, radius, focus-ring, pointer-cursor, disabled-state and reduced-motion base rules; verify the build succeeds and a rendered page shows the focus ring on Tab.
- [x] 1.4 Add shared component classes for buttons, links, plates, captions, metadata strips, data tables and status text; verify no page still needs a one-off indigo or pill class for those elements.
- [x] 1.5 Rewrite `docs/web-design.md` with the Night atlas direction, dials, palette, type roles, composition rules, motion policy, accessibility constraints and the removed bento, icon-library and Linear/Vercel rules; verify `npx markdownlint docs/web-design.md` passes and the document states ENERGY 2 / RHYTHM 2 / MOTION 1.
- [x] 1.6 Build the route wordmark glyph from the real berlin52 tour, add the route rule/divider component, and replace the favicon with the route glyph; verify the glyph has an accessible name in the topbar, the favicon loads, and the SVG contains no invented geometry.

## 2. Shared shell and navigation

- [x] 2.1 Make `BaseLayout` the only document shell with head metadata, skip link, topbar, main landmark and footer; remove `LandingLayout` and migrate `/` to `BaseLayout`; verify no `LandingLayout` import remains and `npm run build:check` succeeds.
- [x] 2.2 Add the skip link, `#main` target, header/nav, main and footer landmarks to every public route; verify a keyboard user can Tab to the skip link first and jump to the main content.
- [x] 2.3 Update the topbar to the Night atlas style with a solid background, inline SVG menu icon and `aria-current` derived from `Astro.url.pathname`; verify `/algorithms/` and `/algorithms/2opt/` both mark Algorithms as current.
- [x] 2.4 Make the mobile menu close on Escape and outside click and return focus to the toggle; verify with a keyboard-only Playwright test at 390px.
- [x] 2.5 Create the shared footer with the same navigation on landing, index, docs, blog and auth pages, and remove the hardcoded `v0.2.1` string; verify a footer test finds the same links on each route and no release string.
- [x] 2.6 Create `PageHeader`, `MetaStrip` and `Plate` components; verify an index page, a docs page and the 404 page each render one H1 and the shared metadata treatment.
- [x] 2.7 Add `tests/design-system.spec.ts` covering the skip link, active navigation, mobile Escape behavior and footer consistency; verify the new spec passes against the dev server.

## 3. Landing recomposition

- [x] 3.1 Recompose the hero as an asymmetric copy and live-tour plate, remove the eyebrow badge and pulsing dot, and move solver status into the plate header; verify the H1 is the only H1 and no `animate-ping` remains.
- [x] 3.2 Add a labelled Pause/Resume control to the hero tour and start it static under `prefers-reduced-motion: reduce`; verify the tour stops and resumes, and reduced motion shows a solved static tour.
- [x] 3.3 Replace the four equal algorithm-family cards with a route-ordered family guide, keeping every solver link and removing emoji and pill tags; verify all family solver links resolve and the layout varies by family content size.
- [x] 3.4 Restyle the benchmark section as a plate, map chart colors to the new tokens, keep the measured data and provenance notes, and preserve the existing fixture-driven assertions; verify `tests/landing-benchmarks.spec.ts` passes.
- [x] 3.5 Add keyboard focus to every plotted chart point and a `Show data table` control that renders the same solver, runtime and quality values; verify a keyboard user can focus points and read the table.
- [x] 3.6 Replace the four equal access cards with an access legend, remove invented CLI timing and iteration output, and keep the real destinations; verify every link resolves and no fabricated measurement is displayed.
- [x] 3.7 Verify the landing page at 320px, 390px, 768px and 1440px has no horizontal overflow, no dead control and no decorative scroll motion; record screenshots with the Playwright suite.

## 4. Indexes, solver, blog, auth and 404

- [x] 4.1 Recompose `/algorithms/` with the shared page header, route-marked family sections and the shared table treatment; verify one H1, 24 interactive explainer links, and the existing `algorithms-index.spec.ts` assertions after any copy update.
- [x] 4.2 Recompose `/problems/` with the shared page header, real instance count and route-dot size groups instead of emoji; verify group counts match the content collection and the table scrolls inside its plate at 390px.
- [x] 4.3 Recompose `/solve/` with a `Solver` H1, route-line stepper, plate-based drop zones and results, and compact labels that stay visible on mobile; verify the existing solve and explainer e2e paths still pass.
- [x] 4.4 Update the blog index and post pages with the shared page header and footer, real dates and tags, and breadcrumb back links; verify `tests/seo.spec.ts` and the blog routes still render.
- [x] 4.5 Update `/api-key/`, `/webmcp/` and `/tsp/` with the shared page header, footer and prose treatment; replace the hardcoded `18` with `ALGORITHM_COUNT`; verify the TSP guide count equals the registry count.
- [x] 4.6 Update the 404 page with the route dead-end motif, shared destination plates, one H1 and the footer; verify `tests/seo.spec.ts` still finds the 404 main, H1 and links.
- [x] 4.7 Add responsive and keyboard checks for the redesigned top-level pages at 320px and 390px; verify no document overflow and every control has a 44px target.

## 5. Docs pages and assets

- [x] 5.1 Restyle `DocsLayout` and the sidebar with route markers, a clear active row, the shared breadcrumb and a page header derived from frontmatter; verify algorithm and problem pages still render their content and sidebar links.
- [x] 5.2 Update the prose styles for Fraunces headings, Plex Mono code, links, tables, blockquotes and inline code; verify an algorithm doc page, a problem page and a blog post at 390px and 1440px.
- [x] 5.3 Move the explainer action into the page header as a secondary action while keeping the accessible name `Open interactive explainer for <name>`; verify `algorithms-index.spec.ts` and the explainer route tests still pass.
- [x] 5.4 Put problem minimaps on a paper plate and add the real derived-layout caption where applicable; verify `tests/problem-minimaps.spec.ts` still finds the `figure img` attributes and the JSON-LD image.
- [x] 5.5 Update the default OG card template and the minimap OG generator background to the Night atlas paper palette, and regenerate assets where staged minimap data exists; verify the default `og-image.png` dimensions and that the generator still exits successfully.
- [x] 5.6 Verify SEO fields are unchanged or improved: canonical URLs, titles, descriptions, JSON-LD and `og:*` values; verify `tests/seo.spec.ts` and `tests/problem-minimaps.spec.ts`.

## 6. Explainer field plates

- [x] 6.1 Create `ExplainerPlate` and the scoped paper token variables, wrap the explainer route in the plate with a caption, and verify `/algorithms/2opt/explainer/` renders inside the plate with the dark shell around it.
- [x] 6.2 Apply the shared paper-plate root override and plain state words across the exact, constructive and local-search explainers; verify their existing specs pass after each batch.
- [x] 6.3 Apply the shared paper-plate root override and plain state words across the metaheuristic explainers; verify their existing specs pass after each batch.
- [x] 6.4 Remove emoji and text-glyph status icons from explainer chips and legends and replace them with plain state words or route-specific glyphs; verify `grep` finds no emoji in explainer chrome and the specs still pass.
- [x] 6.5 Audit every explainer route at 390px for horizontal overflow and one H1 in `tests/design-system.spec.ts`, and check representative plates at 1440px; record the evidence in the PR description.
- [x] 6.6 Verify all explainer end-to-end specs pass, including `bhk`, `branch-bound`, `christofides`, `eax`, `or-opt`, `popmusic`, `sfc`, `three-opt` and `explainer-stochastic-hill`.

## 7. Anti-slop and content honesty sweep

- [x] 7.1 Grep the public pages and components for stale counts, `v0.2.1`, `18 algorithms`, invented timings and placeholder copy; fix every hit and verify the grep returns only real source data.
- [x] 7.2 Grep hand-written UI copy in layouts, components and pages for em dashes and forbidden AI marketing words; rewrite every hit and verify only structural frontmatter and duplicate H1 lines changed in content collections, not body prose.
- [x] 7.3 Grep for eyebrow pills, `animate-ping`, decorative arrows on same-site buttons, `backdrop-blur`, emoji icons, pill-shaped controls and generic text glyphs; verify each remaining use has a written reason in `docs/web-design.md`.
- [x] 7.4 Verify `package.json` has no icon-library dependency and that every icon in site chrome is an inline route or state glyph; verify the build has no unused icon package.
- [x] 7.5 Crawl every public route for empty links, `href="#"`, dead navigation items and controls with no behavior; verify the new design-system spec or a one-off Playwright link audit reports none.
- [x] 7.6 Verify site chrome, shared components and page files have no raw hex outside the token block; confirm explainer data palettes stay scoped to the paper plate.

## 8. Integration and delivery

- [x] 8.1 Run `npm run build`, `npm test`, `npm run test:e2e` and `npm run format:check`; verify all pass with no console errors in the browser.
- [x] 8.2 Run the manual click-through at 1440px and 390px for landing, algorithms, problems, solver, one algorithm doc, one problem page, blog index, blog post, API key, WebMCP, TSP guide and 404; record the element-by-element result.
- [x] 8.3 Run the antislop Delivery Gate and record a PASS/FAIL line for every Hard Gate, Purpose-Gate, Liveliness and Craftsmanship item, with concrete evidence for each PASS.
- [x] 8.4 Verify the unchanged behavior contracts: routes, canonical URLs, JSON-LD, benchmark data, solver results and explainer simulations; confirm no Rust, API or WASM file changed.
- [x] 8.5 Open the stacked PRs with conventional commits, include the design and click-through evidence, and request `open-code-review` (`ocr`) on each PR.

## Workflow follow-up

- Archive the change after the stacked PRs are merged and the review requirements are satisfied.
- Verify the archived spec under `openspec/specs/web-design-language/spec.md` and the rewritten `docs/web-design.md` agree.
