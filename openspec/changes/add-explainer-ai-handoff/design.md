# Design

## Context

See `proposal.md` for motivation. The current explainer route is one Astro dynamic page over a fixed `EXPLAINER_IDS` list. Each explainer is a separate Preact island hydrated with `client:visible`, and each owns its simulation state internally. `EXPLAINER_META` holds title, description, and back label; the docs content collection holds the algorithm name, description, type badge, and version; `nav-data.ts` holds solver names, groups, and complexity.

There is no backend or auth requirement for this feature. The site is static on Cloudflare Pages, and the existing open CORS/WASM solver surface is unrelated to this learning handoff. The design must keep the paper explainer plate and its controls unchanged, respect the Night atlas design language, and avoid sending any page content or screenshot unless the visitor chooses an external provider.

External provider behaviour is not a stable contract. Claude and ChatGPT accept a `q` prompt parameter on their new-chat URLs, Perplexity accepts a search-style `q` parameter, and Gemini has no reliable public prompt-prefill URL parameter. ChatGPT may submit a prefilled prompt immediately while other providers wait for the visitor to press send. Provider endpoints need to be isolated so a change is a one-line configuration edit, not a UI rewrite.

## Goals / Non-Goals

**Goals:**

- One shared handoff panel on every explainer route, with no per-explainer panel markup.
- A deterministic context format built from canonical metadata and the mounted explainer's live visible state.
- Cross-island live snapshot delivery that works regardless of hydration order and survives component unmounts.
- Provider actions that are honest about prefill support and always retain a clipboard or manual fallback.
- Optional Screen Capture API flow with explicit consent, immediate track cleanup, preview before copy, and no upload.
- Keyboard, screen-reader, narrow-viewport, and reduced-motion behavior that fits the existing site standards.

**Non-Goals:**

- Embedded chat, server-side AI calls, API-key storage, conversation history, or analytics.
- Automatically attaching screenshots or text to a provider chat. Browser and provider security models require a user paste for attachments and, for some providers, for the prompt.
- Capturing a single DOM element with a third-party DOM-to-image dependency. The first version uses the user-selected Screen Capture API surface and previews exactly what was captured.
- Changing simulation logic, explainer controls, accessible summaries, solver code, WASM, API, CLI, benchmarks, or algorithm guides.
- Sharing live updates after the handoff. The copied or opened context is a snapshot taken at activation time.

## Decisions

### 1. Separate handoff island under the plate

The route renders a shared `ExplainerAiHandoff` Preact island after `ExplainerPlate` with `client:load`. Hydrating the panel on page load keeps it interactive as soon as the visitor scrolls to it, while the explainer plate itself keeps `client:visible`. If the visitor opens the panel before the plate has intersected and hydrated, the panel shows static context with live state unavailable until the explainer publishes after hydration. The panel is collapsed by default and uses a real button with `aria-expanded` and `aria-controls` pointing at the panel region. Expanded, it shows:

- a short explanation of what will be shared;
- a selectable `<pre>` preview of the exact full context that Copy context writes;
- Copy context;
- provider actions for Gemini, Claude, ChatGPT, and Perplexity;
- an optional screenshot section;
- a polite live status region.

Keeping the panel outside the paper plate preserves the plate's teaching surface and avoids duplicating panel markup across 24 components. An alternative was to embed the panel inside each explainer component, which would couple every simulation file to provider and clipboard code, or to wrap every explainer in a new client shell, which conflicts with Astro's requirement for literal top-level imports of hydrated components.

The panel uses existing Night atlas tokens and shared button classes. It does not use provider logos or icon libraries; text labels and a decorative inline SVG external-link indicator with `aria-hidden="true"` carry the meaning, following `docs/web-design.md` section 6. Hand-written panel and prompt copy uses no em-dashes. The preview uses mono typography with a scrollable bounded height, and the panel stacks to one column on narrow viewports without horizontal overflow.

### 2. DOM event bridge for live context across islands

Astro hydrates the explainer island and the handoff island independently, so a module-level store is not guaranteed to be shared and a global variable is fragile. Use a small typed helper in `teeline-web/src/explainers/handoff/` over `document` custom events:

- `teeline:explainer-context-request`: the handoff panel dispatches this after subscribing on mount.
- `teeline:explainer-context`: the explainer publishes its current snapshot on mount, on visible state changes, and in response to a request.

The request/response pair removes hydration-order races: if the explainer hydrated first, it answers the panel's request; if the panel hydrated first, it receives the explainer's initial publish. Because the panel uses `client:load` while the explainer stays `client:visible`, a panel opened before the plate intersects keeps its static context and unavailable live label until the explainer hydrates and publishes. The hook cleans up its request listener on unmount. The helper validates the snapshot shape defensively and ignores malformed events. Only one explainer is mounted per route, so no source IDs are needed in the event name, though the payload includes the explainer id for a sanity check.

Every explainer calls `useExplainerContext(snapshot)` at its component root. The snapshot must be derived from rendered Preact state or memos, never from untracked refs, and must name active tabs or modes (for example LK's `LK Chain` versus `Double-Bridge ILS`) in `stage` or `settings` so the handoff matches the visible lesson. The hook publishes only when the serialized snapshot changes, which avoids spurious events during unrelated renders while still updating on stepping, playback, reset, mode changes, and selection changes. The snapshot shape is:

```ts
interface ContextFact {
  label: string
  value: string
}

interface ExplainerLiveSnapshot {
  id: string
  stage: string
  callout?: string
  settings?: ContextFact[]
  stats?: ContextFact[]
}
```

Snapshots contain only values visible in the current frame, in a stable order. They reuse the same computed variables the UI renders rather than recomputing from constants or hardcoding numbers, which follows the explainer honesty rule. Hidden internal state and future frames are excluded. If no snapshot has arrived, the panel still renders the static context and labels the live state as unavailable.

An alternative was a React/Preact context provider around both islands. It is not reliable across separate Astro islands and would force a larger wrapper refactor. Polling the DOM for text was rejected because it would scrape hidden or ambiguous content and break the honesty rule.

### 3. Deterministic context builder with static metadata as props

The Astro route resolves the static metadata from existing sources and passes plain strings into the panel: algorithm id, display name, explainer description, guide description, type badge, solver family, complexity, canonical explainer URL, and canonical guide URL. No separate per-algorithm handoff copy is added. Resolve the guide entry with `getCollection('docs')` by matching `entry.data.id === id`, not `entry.id`, because the glob loader keys entries by markdown filename (for example `bellman-held-karp.md` for `bhk`). Use `entry.data.name` as the display name, `entry.data.description` as the guide description, and `entry.data.typeBadge` as the type badge. Use `EXPLAINER_META[id].description` as the explainer description, derive both canonical URLs from the route id, find the family label from `SOLVER_GROUPS`, and read complexity from `SOLVER_META[id].complexity`. The brief emits algorithm, description, type, family, and complexity; when `typeBadge` and the family label are identical strings, emit one `Type / family` line instead of duplicating it.

A pure module `buildExplainerHandoff(staticContext, snapshot)` returns:

- `fullContext`: the Markdown brief used by Copy context and the preview;
- `compactPrompt`: the shorter prompt placed in provider prefill URLs;
- `preview`: the exact text shown in the panel, equal to `fullContext`.

The full brief contains a title, canonical explainer and guide URLs, algorithm description and metadata, the live snapshot when present, and a short instruction telling the model to help the visitor understand this explainer and answer follow-up questions about the current example. If a screenshot is being used, the instruction notes that any attached screenshot shows the current view and that the snapshot is not live.

When `snapshot` is `null`, both the full and compact contexts include `Current explainer state: unavailable` instead of inventing state. The compact prompt is bounded to 1,500 characters before URL encoding, with a guard that the generated provider URL stays under 4,000 characters after encoding. Truncation is deterministic: mandatory lines (algorithm name, canonical URLs, instruction, current stage) are kept first, then callout, settings, and statistics are added in a fixed order until the budget is reached, with a short truncation note when anything is omitted. The encoded-URL guard trims the raw prompt by Unicode code points with `Array.from` and re-encodes after each trim, never slicing the encoded string, so multi-byte symbols such as `≤`, `→`, `−`, `Δ`, `α`, `β`, `ε`, and `×` stay intact. The full context is not truncated and remains available through Copy context, so no information is lost from the panel.

Building the context in one pure module makes it testable in the default Node Vitest environment and prevents provider components from assembling slightly different summaries.

### 4. Provider adapter configuration and honest prefill behaviour

A single `PROVIDERS` configuration array defines each provider's key, label, new-chat URL builder, and `prefill` mode:

| Provider | Endpoint | Mode |
| --- | --- | --- |
| Gemini | `https://gemini.google.com/app` | copy-and-open |
| Claude | `https://claude.ai/new?q=<encoded compact prompt>` | prefill |
| ChatGPT | `https://chatgpt.com/?q=<encoded compact prompt>` | prefill |
| Perplexity | `https://www.perplexity.ai/search?q=<encoded compact prompt>` | prefill |

Prefill providers render as real anchors with `target="_blank"` and `rel="noopener noreferrer"`. Their accessible name includes the provider, the algorithm name, and that the link opens a new tab. ChatGPT may send its prefilled prompt when the new chat loads; the panel's surrounding copy says it opens the provider with the context filled in, and the preview remains available for review before activating any provider.

Gemini is a real `<a href="https://gemini.google.com/app" target="_blank" rel="noopener noreferrer">` whose `onClick` handler calls `navigator.clipboard.writeText(fullContext)` synchronously on activation without calling `preventDefault()` and without awaiting the clipboard promise; the native new-tab navigation proceeds normally. If the write succeeds, the status region says the context was copied and to paste it into Gemini. If it fails, the provider still opens and the panel keeps the selectable preview and manual-copy message. This keeps native link semantics and focus behavior while handling Gemini's lack of URL prefill.

All provider URLs are built by pure functions in the handoff module and unit tested for encoding, length, and safety attributes. Provider endpoints are verified manually during implementation, and the configuration exists so a future provider change does not require touching the panel or context builder. The design intentionally does not fetch provider URLs at runtime, because that would violate the no-network guarantee.

### 5. Clipboard and manual fallback

`copyText(text)` uses `navigator.clipboard.writeText` when available in a secure context. Success updates a polite status message for a few seconds without moving focus. Rejection or absence sets a status message explaining that manual copy is required and leaves the full context visible in the selectable `<pre>`; the preview can be focused and selected with normal browser shortcuts. Copy context never clears or hides the preview, so the visitor can retry or select the text manually.

Screenshot image copy uses `navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])` only when `ClipboardItem` and `navigator.clipboard.write` exist. Clipboard failures do not remove the preview or the Download PNG action. The copy status always reminds the visitor that the screenshot is pasted separately from the context text.

### 6. Optional Screen Capture API flow

The screenshot feature lives behind a `Capture explainer screenshot` action that is rendered only when `navigator.mediaDevices.getDisplayMedia` exists and the page is in a secure context. Otherwise the panel shows a short unavailable note and no operable capture control.

On activation:

1. Call `getDisplayMedia` with video enabled, audio disabled, and current-tab preference hints (`preferCurrentTab`, and `selfBrowserSurface` where accepted), with a standard `{ video: true, audio: false }` fallback if extended hints are rejected.
2. Attach the stream to a detached, muted, inline video element, wait for one decoded frame, and handle cancellation or stream end without hanging.
3. Scale the frame to a maximum width of 1,600 px while preserving aspect ratio, draw it to an offscreen canvas, and export a PNG blob.
4. Stop every track in a `finally` block, pause and detach the video, and return the blob with its dimensions.
5. Create an object URL for the preview and store the blob in component state. Do not copy automatically; the visitor presses Copy image or Download PNG after reviewing the preview.

The component revokes object URLs when replacing, discarding, or unmounting the preview. Capture cancellation (`NotAllowedError` or `AbortError`) produces a calm cancelled status; other failures show a retryable error status. The preview shows the captured frame with Copy image, Download PNG, and Discard actions; a new capture replaces the previous preview only after a new frame succeeds.

The helper module separates pure sizing and filename functions from DOM/media access. Vitest covers pure helpers and provider/context logic; Playwright covers the full browser flow with a mocked display stream and with feature detection disabled. The design deliberately does not capture a DOM element directly, avoiding a third-party DOM-to-image dependency and its CSS/HTML fidelity problems.

### 7. Privacy, accessibility, and testing boundaries

- No fetch or beacon is triggered by opening the panel, copying text, or capturing/copying/downloading an image. Only an explicit provider action navigates to a third party.
- Screenshot data stays in memory and object URLs are revoked; no upload endpoint is added.
- All actions are buttons or anchors with visible focus states and logical DOM order. Status updates use `role="status"`/`aria-live="polite"`. The panel does not trap focus or move focus on status updates.
- Panel text and controls meet WCAG AA contrast on the Night atlas dark shell, at least 4.5:1 for normal text. Any external-link indicator is a decorative inline SVG with `aria-hidden="true"` so assistive technology relies on the accessible name.
- No non-essential animation is added, so reduced motion needs no special timeout path; any status fade is disabled or absent under reduced motion.
- The panel is checked at desktop, 390 px, and 320 px widths, with no horizontal page scroll and every panel button, including Copy context, provider actions, Copy image, Download PNG, and Discard, at least 44 by 44 CSS pixels on mobile.
- Hand-written panel and prompt copy uses no em-dashes.
- Static context and live snapshot values are text nodes rendered by Preact, never injected HTML.
- Per-explainer context integration is checked by a route smoke test over all `EXPLAINER_IDS` plus representative interaction tests that compare changed context values against visible controls and statistics. Unit tests cover deterministic prompt generation, truncation order, provider URL builders, sizing, and filename helpers.

## Risks / Trade-offs

- **[Provider URLs or prefill behaviour change without notice]** → Keep endpoints and prefill mode in one provider config; always offer Copy context and the selectable preview; include a manual verification task for all four provider links; do not make tests depend on live provider pages.
- **[24 explainers drift or publish stale or invented values]** → Require every component to call the shared hook from its visible computed state, run a route smoke test over all explainer ids, and assert changed values on representative stepping and mode changes; keep live snapshots limited to displayed stage, callout, settings, and stats.
- **[Hydration-order race between separate islands]** → Use the request/response event bridge on mount, not only fire-and-forget publishing, and test opening the panel immediately after load.
- **[Compact URL prompt is truncated or too long]** → Deterministic priority-based truncation with canonical URLs and current stage retained, a URL length guard, and unit tests at the boundary; the full brief stays available for copying.
- **[Screen capture includes private content or unsupported browser]** → Make capture optional and feature-detected, prefer the current tab, show a preview before any copy, never auto-copy or upload, and stop tracks immediately on success, cancellation, and error.
- **[Clipboard permissions fail in some browsers]** → Keep selectable context, right-click copy guidance, and Download PNG fallback visible; test both resolved and rejected clipboard paths.
- **[Screenshots require a separate paste]** → State the two-step guidance explicitly in the panel and status text; do not imply the provider URL can attach the image.
- **[Added interactive surface hurts narrow layouts or keyboard flow]** → Use the existing design tokens and button classes, avoid provider logos, test focus order and 320/390 px overflow in Playwright, and keep the panel collapsed by default.

## Migration Plan

No data, configuration, or dependency migration is required. Add the shared handoff modules and panel, mount the panel in the explainer route, and integrate the live snapshot hook across the 24 explainers in one change. Rollback is a revert of the change; no persisted state or external contract is altered.

## Open Questions

None. Provider behaviour is isolated behind configuration and fallback copy, and screenshot support is progressive enhancement with an explicit unavailable state.
