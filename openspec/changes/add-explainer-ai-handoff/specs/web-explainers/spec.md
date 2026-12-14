# Spec Delta

## ADDED Requirements

### Requirement: Explainer routes expose an AI handoff panel

Every explainer route SHALL render an expandable Ask AI panel below the explainer plate. The collapsed panel SHALL expose a trigger whose accessible name includes the algorithm name; expanded, it SHALL show the context preview, Copy context, provider actions for Gemini, Claude, ChatGPT, and Perplexity, and optional screenshot controls.

#### Scenario: Panel is present on every explainer route

- **WHEN** a visitor opens any explainer route under `/algorithms/<id>/explainer/`
- **THEN** the page renders the Ask AI panel below the explainer plate with its trigger collapsed and naming the algorithm

#### Scenario: Panel expands with accessible state

- **WHEN** the visitor activates the Ask AI trigger
- **THEN** the panel exposes `aria-expanded="true"` and shows the context preview, Copy context, provider actions, and screenshot controls

#### Scenario: Panel collapses again

- **WHEN** the visitor activates the expanded Ask AI trigger
- **THEN** the panel collapses, exposes `aria-expanded="false"`, and hides the handoff controls

#### Scenario: Panel is interactive before the explainer hydrates

- **WHEN** the visitor expands the Ask AI panel before the explainer plate has hydrated
- **THEN** the panel shows the static context with live state marked unavailable, and updates the preview when the explainer later publishes a snapshot

### Requirement: Handoff context combines static and live explainer data

The handoff context SHALL be built deterministically from explainer registry metadata, algorithm guide metadata, canonical explainer and guide URLs, and the mounted explainer's live snapshot. It SHALL include the current stage, active mode or selection, callout, and displayed statistics using the same computed values the explainer renders, without invented or duplicated hardcoded values.

#### Scenario: Static metadata comes from source data

- **WHEN** the visitor opens the panel on an explainer route
- **THEN** the context contains the algorithm name, description, canonical explainer URL, canonical guide URL, and available family or complexity metadata from the registry and content collection

#### Scenario: Live snapshot updates with the explainer

- **WHEN** the visitor steps to another frame, changes a mode or selection, or resets the explainer
- **THEN** the context preview updates to the current stage, active settings, callout, and displayed statistics

#### Scenario: Context values match the screen

- **WHEN** the current explainer frame displays a stage, setting, callout, or statistic
- **THEN** the handoff context reports the same value and does not retain a stale value from an earlier frame

#### Scenario: Context generation is deterministic

- **WHEN** the context is built twice from the same route and live snapshot
- **THEN** both results are identical, including section order and formatting

#### Scenario: Compact prompt stays bounded

- **WHEN** the compact prefilled prompt would exceed the configured provider-safe length
- **THEN** it is truncated deterministically while keeping the algorithm name, canonical URLs, and current-stage summary, and the full context remains available through Copy context

### Requirement: Every explainer publishes a live context snapshot

Every explainer SHALL publish a live context snapshot when it becomes interactive and whenever its visible stage, mode, selection, callout, or statistics change. The snapshot SHALL cross from the explainer island to the handoff island through the shared DOM event bridge, and the handoff SHALL fall back to static context when no snapshot has arrived.

#### Scenario: Every explainer publishes after hydration

- **WHEN** any explainer component mounts in the browser
- **THEN** the handoff panel receives a non-empty live snapshot for that explainer without a page reload

#### Scenario: Snapshot updates without reload

- **WHEN** the visitor interacts with any explainer control that changes the visible lesson state
- **THEN** the published snapshot reflects the new state and the open handoff preview updates

#### Scenario: Missing snapshot still yields static context

- **WHEN** the handoff panel is opened before a live snapshot arrives or the explainer has not published one
- **THEN** the panel builds and shows the static context and labels the live state as unavailable instead of failing

### Requirement: Provider actions open external AI chats safely

The panel SHALL provide provider actions for Gemini, Claude, ChatGPT, and Perplexity. Each action SHALL open the provider's new-chat page in a new tab with `noopener` and `noreferrer`, use a compact URL-encoded prompt where prompt prefill is supported, and use a copy-and-open flow where it is not. The panel SHALL explain how to paste the copied context when a provider does not receive the prompt automatically.

#### Scenario: Prefilled providers receive the compact prompt

- **WHEN** the visitor activates a provider action configured for prompt prefill
- **THEN** a new tab opens at that provider's new-chat URL with the compact prompt URL-encoded in the configured query parameter

#### Scenario: Gemini uses copy-and-open

- **WHEN** the visitor activates the Gemini action
- **THEN** the full context is copied to the clipboard, Gemini opens in a new tab, and a polite status message tells the visitor to paste the copied context

#### Scenario: Clipboard failure does not block opening a provider

- **WHEN** a copy-and-open provider action cannot write to the clipboard
- **THEN** the provider still opens in a new tab and the panel keeps the full context selectable with a visible manual-copy message

#### Scenario: External actions do not navigate the explainer

- **WHEN** the visitor activates any provider action
- **THEN** a new tab opens with an accessible name that names the provider, the algorithm, and the new tab, while the explainer page remains at its current state

### Requirement: Copy context works with a manual fallback

The panel SHALL provide a provider-agnostic Copy context action that copies the full handoff context and announces success. When clipboard access is unavailable or denied, the panel SHALL keep the full context selectable in the preview and announce that manual copying is required.

#### Scenario: Copy context copies the preview

- **WHEN** the visitor activates Copy context while clipboard writes are allowed
- **THEN** the clipboard contains the exact full context shown in the preview and a polite live region announces that it was copied

#### Scenario: Clipboard denial shows a fallback

- **WHEN** the clipboard write rejects or is unavailable
- **THEN** a polite live region announces that the context must be copied manually and the full context remains visible and selectable in the panel

### Requirement: Optional screenshot capture uses the Screen Capture API

The panel SHALL offer an optional Capture explainer screenshot action only when the Screen Capture API is available in a secure context. The capture SHALL prefer the current tab, capture one frame, stop every stream track immediately, and show a preview before offering Copy image or Download PNG. It SHALL handle cancellation and permission denial without producing an image or leaving a stream active.

#### Scenario: Supported capture produces a preview

- **WHEN** the visitor activates Capture explainer screenshot and grants a display stream
- **THEN** the request asks for video without audio, prefers the current tab when supported, draws one frame to a canvas, stops all stream tracks, and shows the captured image preview with Copy image and Download PNG

#### Scenario: Unsupported or insecure context hides capture

- **WHEN** the panel renders in a browser without `getDisplayMedia` or outside a secure context
- **THEN** no operable capture action is shown and the panel states that screenshot capture is unavailable there

#### Scenario: Cancellation or denial cleans up

- **WHEN** the visitor cancels or denies the screen picker or the stream ends without a frame
- **THEN** no screenshot is produced, all tracks are stopped if a stream was created, a polite status reports the cancellation or failure, and the panel remains usable

### Requirement: Screenshot preview offers copy and download fallbacks

After a screenshot is captured, the panel SHALL show a preview with Copy image and Download PNG actions and SHALL explain that the screenshot is pasted separately from the text context. Copy image SHALL write a PNG to the clipboard when supported and announce success; when image clipboard writing is unavailable or denied, the preview SHALL remain available with guidance to right-click copy or use Download PNG.

#### Scenario: Copy image succeeds

- **WHEN** the visitor activates Copy image while image clipboard writes are allowed
- **THEN** a PNG clipboard item is written, a polite live region announces that the screenshot was copied, and the panel notes that the screenshot is pasted separately from the context

#### Scenario: Copy image falls back

- **WHEN** image clipboard writing rejects or the browser lacks clipboard image support
- **THEN** a polite live region shows manual guidance, the preview stays visible for right-click copying, and Download PNG remains available

#### Scenario: Download PNG keeps the preview

- **WHEN** the visitor activates Download PNG
- **THEN** the captured frame downloads as a PNG file named for the algorithm and the preview remains available

#### Scenario: Discard clears the preview

- **WHEN** the visitor activates Discard
- **THEN** the preview is removed and its temporary image URL is cleared immediately

#### Scenario: Canceled recapture keeps the previous preview

- **WHEN** the visitor starts another capture and cancels or denies the picker
- **THEN** the existing preview and its image URL remain unchanged

#### Scenario: Successful recapture replaces the previous preview

- **WHEN** the visitor starts another capture and a new frame is captured
- **THEN** the previous preview and image URL are cleared and replaced by the new frame

### Requirement: Handoff is private, accessible, and responsive

The handoff SHALL make no network request and SHALL NOT upload page content or screenshots. It SHALL be keyboard operable with visible focus, announce copy, capture, and error states through polite live regions, respect reduced motion, and remain usable without horizontal scrolling at 320 px and 390 px viewports.

#### Scenario: No data leaves before provider navigation

- **WHEN** the panel opens, expands, copies context, captures a screenshot, or copies the image
- **THEN** no request is sent to Teeline or a third party and no explainer content or screenshot is uploaded

#### Scenario: Keyboard-only operation

- **WHEN** a keyboard-only visitor uses the panel
- **THEN** the trigger, preview, Copy context, provider actions, capture action, Copy image, Download PNG, and discard or recapture controls are reachable and operable in a logical focus order with a visible focus indicator

#### Scenario: Status changes are announced

- **WHEN** a copy, capture, cancellation, or error state changes
- **THEN** its message is exposed through a polite live region without moving focus

#### Scenario: Narrow viewports stay usable

- **WHEN** the panel is viewed at 320 px and 390 px wide
- **THEN** its controls, preview, and image fit without horizontal page scrolling and interactive targets meet the site's mobile target size

#### Scenario: Reduced motion is respected

- **WHEN** the visitor prefers reduced motion
- **THEN** opening the panel, showing status changes, and presenting the screenshot preview use no non-essential animation
