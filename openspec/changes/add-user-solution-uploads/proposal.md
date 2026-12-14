# Proposal

## Why

Problem pages show how Teeline's own solvers perform, but a visitor with a custom solver has no place to put its tour beside those results and compare quality. Uploading a `.tour` file gives that reader an immediate, verified gap and a comparison with the published benchmark rows, and gives other visitors more reference tours for the instance. User uploads must stay a separate dataset so they never look like Teeline-measured benchmark rows.

## What Changes

- Add a **User solutions** section to every problem page, separate from the existing **Published results** section.
- Let a signed-in passkey user upload a TSPLIB `.tour` file for that problem, with an optional `description` for comments about their solver (algorithm, settings, or anything else they want shown beside the tour).
- Validate the uploaded tour file on both sides of the request: the upload control checks extension, size, and readable text, while the server parses the file strictly, checks it is a permutation of the instance city IDs, and computes its exact tour cost through Teeline's existing Rust parsing and distance code. Errors state what is wrong and store nothing.
- Screen non-empty solver descriptions for spam before storing them using a reusable moderation service backed by Cloudflare Workers AI Clef (`@cf/cloudflare/clef`), rejecting promotional or unrelated spam with a clear error while allowing genuine solver notes. The service is separate from the upload handler so future user-generated text can reuse it with its own policy. Descriptions are rendered as plain text and operators can still hide an upload.
- Show user uploads in their own table ranked only among themselves, with a generated funny display nickname (editable from a `/profile/` page reached from the user's own name), tour cost, gap or optimal label, optional solver description, upload date, and a quality comparison summary against the published benchmark rows.
- Let uploaders delete their own uploads and let operators hide any upload.
- Store user uploads in Cloudflare D1 through `teeline-web` Pages Functions. Never write them into the `bench/v2` R2 data, the benchmark index, or the official leaderboard.
- Add an internal `teeline-api` endpoint that validates a tour and returns its cost, protected by the existing shared secret between `teeline-web` and `teeline-api`.

## Capabilities

### New Capabilities

- `user-solutions`: Signed-in tour uploads on problem pages, including tour-file validation, spam-screened optional solver descriptions, authoritative validation and cost calculation, public listing, separate ranking and official-benchmark comparison, and deletion or operator removal.

### Modified Capabilities

None. The official benchmark contract and published-result presentation keep their existing requirements.

## Impact

- `teeline-web`: problem page gains a client island for upload and listing, including client-side tour-file checks; new Pages Functions routes and D1 migration for user uploads; shared problem metadata manifest for server validation; Workers AI Clef description moderation; new comparison helpers and tests; documentation for operators.
- `teeline-api`: new internal tour-validation route and service using the root `teeline` crate for TSPLIB parsing, tour validation, and distance calculation; shared-secret protection; tests and README.
- `teeline` library: only a small public tour-file parsing surface if the existing `opt_tour` parser needs a reusable entry point for validation. No solver dispatch or benchmark changes.
- Storage and deployment: a new D1 table in the existing `teeline-auth` database and a Workers AI binding (`AI`) on the Pages project for Clef. No new secret. `teeline-web` reuses `AUTH_SERVICE_SECRET` to call `teeline-api`, which already holds the same secret.
- Out of scope: uploading solver code or binaries, measuring user wall-clock time, editing an upload in place, and any admin moderation UI.
