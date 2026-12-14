# ADR-017: User solution uploads on problem pages

## Status

Proposed

## Context

Problem pages publish Teeline's benchmark leaderboard from immutable R2 shards under
`bench/v2/`. Visitors with their own solver need a way to upload a tour for an instance and
compare its quality with those published rows and with other visitor uploads. Mixing visitor
data into the benchmark corpus would make visitor tours look like Teeline-measured results
and would break the benchmark contract's provenance and publication rules.

The site already has passkey accounts, a signed session cookie, and a D1 database
(`teeline-auth`) on Cloudflare Pages Functions. It also has `teeline-api` on Fly.io using the
root `teeline` crate for TSPLIB parsing and distance semantics, and Workers AI is available
to Pages Functions for decision models.

## Decision

- **Separate storage and presentation.** User uploads live in a new D1 table
  `user_solutions` in `teeline-auth`. Official benchmarks stay in R2 under `bench/v2/`, and
  no script or endpoint writes user uploads into R2 or benchmark rows into D1. The problem
  page renders a distinct User solutions section and ranks uploads only among themselves.
- **Passkey identity.** Only a signed-in, non-banned passkey account may upload or delete.
  New accounts receive a generated funny nickname; legacy null display names render the same
  deterministic fallback, never account IDs. Users change their name on `/profile/`; own
  uploader names link there. Operators hide uploads with `hidden_at` in D1, and hidden
  uploads cannot be deleted by their owner so the moderation audit trail survives.
- **Rust-side validation through `teeline-api`.** An upload must be a TSPLIB `.tour` file
  whose 1-based city IDs form a permutation of the problem's cities. Pages Functions send
  the tour to an internal `POST /internal/tour-validation` route protected by
  `AUTH_SERVICE_SECRET` in middleware before body parsing, with a tight body limit.
  `teeline-api` parses the instance and tour with the root `teeline` crate and computes cost
  through the problem's distance source. Distance rules are not duplicated in TypeScript.
  The validation work runs off the async runtime thread, and coordinate instances use the
  on-the-fly source rather than building a full distance matrix just to sum tour edges.
- **Reusable Workers AI Clef moderation.** Non-empty solver descriptions pass through a
  standalone `ContentModerator` service backed by `@cf/cloudflare/clef`. The service owns a
  policy registry keyed by content kind, response validation, the spam threshold, and
  structured logging without content text. The first policy is `solver_description`;
  future user-generated text adds a policy rather than another Clef integration.
- **Optional solver description.** An upload carries optional plain text up to 500 Unicode
  code points, rendered as escaped text. A spam rejection or unavailable moderation refuses
  the upload; an upload without a description does not require moderation.
- **Separate comparison view.** The browser compares upload tour costs with ranked official
  rows using display-only data from the existing benchmark read layer. The comparison never
  changes official ranks or stored benchmark data.

## Alternatives considered

- **Store user uploads as additional benchmark shards in R2.** Rejected because user data
  would share the measurement pipeline, provenance fields, and immutability rules that only
  Teeline-measured runs can satisfy.
- **Parse tours and compute cost in TypeScript in Pages Functions.** Rejected because it
  would create a second implementation of TSPLIB parsing and distance semantics, violating
  the constitution's single-source rule for solver-domain logic.
- **Compute cost in the browser and trust it.** Rejected because a visitor controls the
  client; displayed comparisons require a server-verified cost.
- **Fold Clef calls directly into the upload handler.** Rejected so future user text can
  reuse the same moderation policy, validation, threshold, and logging without duplicating
  Workers AI plumbing.
- **Anonymous uploads with CAPTCHA.** Rejected in favor of existing passkey accounts,
  per-IP rate limits, Clef spam screening, and operator hiding.

## Consequences

- `teeline-api` gains an internal route and shares `AUTH_SERVICE_SECRET` with Pages
  Functions in both directions. The route must stay outside the public API-key router and
  fail closed when the secret is unset.
- Uploads require `teeline-api`, the static TSPLIB host, and (for non-empty descriptions)
  the Workers AI `AI` binding. Failures return a clear service error and store nothing;
  listing and deletion stay on Pages Functions.
- The root crate gains a strict upload-tour parser alongside the unchanged CLI parser.
- Clef probabilities are estimates, not guarantees. The threshold starts as a single
  service-level constant, is covered by boundary tests, and should be reviewed against a
  small labelled sample. Owners can delete visible uploads and operators can hide or remove
  misclassified uploads.
- Uploads are rate limited per IP and per account, duplicate canonical tours per account and
  problem are rejected by a unique index, and public/own listings are capped at 200 rows.
- Upload and delete audit logs record the account id, solution id, and client IP for
  operational traceability; keep their retention period within the operator's Cloudflare log
  retention policy and avoid logging tour or description text.
