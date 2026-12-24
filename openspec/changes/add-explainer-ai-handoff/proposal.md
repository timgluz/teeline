# Proposal

## Why

A visitor who has just stepped through an interactive explainer often has a follow-up question about the current frame, a specific statistic, or how the algorithm behaves in another case. Today that visitor has to describe the algorithm and reconstruct the on-screen state in a separate AI chat. A shared handoff panel can send the explainer's static context and live snapshot to an external AI chat with one deliberate action, so follow-up questions start from the same example the visitor is looking at.

## What Changes

- Add an expandable **Ask AI about this explainer** panel below the explainer plate on every explainer route. The panel previews the context, offers a provider-agnostic **Copy context** action, lists links for Gemini, Claude, ChatGPT, and Perplexity, and provides optional screenshot handoff controls.
- Build one deterministic handoff context from the existing explainer registry, algorithm metadata and docs frontmatter, plus a live snapshot published by the mounted explainer. The live snapshot reports the current stage, active mode or selection, callout, and displayed statistics from the same computed values the explainer renders.
- Introduce a shared explainer context contract so every explainer publishes its current snapshot through the same DOM event-based bridge, without coupling the explainer and handoff islands into one bundle or adding a server endpoint.
- Open providers in a new tab with a compact prefilled prompt where the provider supports it, and use a copy-first flow where it does not. Gemini uses copy-and-open because it has no reliable prompt-prefill URL parameter. Every provider action keeps the full context available on the clipboard or in the preview.
- Add an optional **Capture explainer screenshot** flow using the Screen Capture API. It prefers the current tab, captures one frame, stops the stream, shows a preview before copying, offers **Copy image** and **Download PNG** fallbacks, and explains when the API or clipboard image write is unavailable. Screenshot handoff is always a second manual paste because external chats do not accept attachments from a URL.
- Add no backend, no API keys, no analytics, and no automatic network request. Page content and snapshot values leave the browser only when the visitor opens a provider or pastes the copied context or screenshot into it.
- Keep the existing interactive explainer controls, simulation behavior, accessible summaries, and page shell unchanged. This change does not embed a chat, call an AI model from Teeline, or modify any solver, WASM, API, CLI, benchmark, or algorithm guide behavior.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `web-explainers`: Add cross-cutting requirements for the explainer AI handoff panel, deterministic static and live context generation, provider handoff behavior, optional screenshot capture, and the associated accessibility, privacy, responsive-layout, and testability guarantees.

## Impact

- `teeline-web` only: new shared context/prompt/provider modules and tests, a shared Preact handoff panel mounted by the explainer route, a screen-capture helper and component with feature detection, and scoped styling following the Night atlas design system.
- All 24 explainer components update to publish a live context snapshot through the shared hook, reusing values already computed for the current frame and statistics.
- New Vitest coverage for context, prompt, provider URL, and capture helpers, plus Playwright coverage for the panel, provider links, copy fallbacks, live updates, accessibility, narrow viewport, and mocked screen-capture flows.
- No dependency, storage, API, Rust, WASM, CLI, benchmark, or algorithm guide changes.
