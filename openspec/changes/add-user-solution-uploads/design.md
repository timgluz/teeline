# Design

## Context

Problem pages are static Astro pages with two existing client-side sources of truth: the problem metadata from `docs/problems/*.md`, rendered at build time, and the official benchmark data fetched at runtime from R2 under `bench/v2/`. The official leaderboard is produced by the benchmark scripts and must remain the only source of "what Teeline measured".

Authentication already lives on Cloudflare Pages Functions with a D1 database (`teeline-auth`) and a signed passkey session cookie. `teeline-web` and `teeline-api` already share `AUTH_SERVICE_SECRET`. Tour parsing, distance semantics, and tour validation live in the root `teeline` crate, and `teeline-api` is the existing Rust service that consumes that crate. Cloudflare Pages Functions can bind Workers AI as `AI`, and the Clef decision model (`@cf/cloudflare/clef`) turns a text state and typed questions into probabilities without returning free-form text.

See `proposal.md` for motivation and `specs/user-solutions/spec.md` for the behavior contract.

## Goals / Non-Goals

**Goals:**

- Keep user uploads in D1 and official benchmark results in R2, with no write path between them and no shared table or ranking.
- Compute tour cost once, server-side, with the root `teeline` crate's TSPLIB parser and distance source rather than duplicating distance rules in TypeScript.
- Reuse the existing passkey session, D1 database, and `AUTH_SERVICE_SECRET`, adding only the Workers AI binding `AI` and no new secret.
- Screen solver descriptions for spam with Workers AI Clef before storage while keeping upload and listing behavior clear when the check is unavailable or rejects text.
- Make the problem page comparison a derived view over the two sources, not a merge of stored data.

**Non-Goals:**

- Uploading or executing solver code, or recording user wall-clock time, memory, or configuration beyond the optional free-text description.
- Editing an existing upload in place. A user deletes and uploads again.
- Cross-family budget normalization for user uploads. Uploads carry no timing, so comparison is tour quality only.
- An operator admin UI, notifications, or public user profiles.

## Decisions

### 1. Storage boundary: D1 table for user uploads, R2 untouched for benchmarks

Add migration `teeline-web/migrations/0004_user_solutions.sql` to the existing `teeline-auth` database:

```sql
CREATE TABLE IF NOT EXISTS user_solutions (
  id          TEXT PRIMARY KEY,
  problem_id  TEXT NOT NULL,
  user_id     TEXT NOT NULL REFERENCES users(id),
  tour        TEXT NOT NULL,          -- canonical JSON array of 1-based city IDs
  tour_cost   REAL NOT NULL,
  description TEXT,                   -- trimmed solver notes, or NULL
  created_at  INTEGER NOT NULL,
  hidden_at   INTEGER                 -- operator hide timestamp, or NULL
);
CREATE INDEX IF NOT EXISTS idx_user_solutions_problem_cost
  ON user_solutions(problem_id, tour_cost, created_at);
CREATE INDEX IF NOT EXISTS idx_user_solutions_user ON user_solutions(user_id);
```

Public listing joins `users` for the display name and ban flag, filters `hidden_at IS NULL` and `users.banned = 0`, and orders by `tour_cost ASC, created_at ASC, id ASC`. `user_id` is never returned by the API. `deleteUser` in `functions/lib/db.ts` must also delete the account's `user_solutions` rows so account deletion remains complete.

The benchmark publisher, `bench/v2` layout, `index.json`, and `scripts/publish-benchmarks.sh` do not change. Uploads never touch R2; deleting or hiding an upload never touches D1 benchmark-like data because none exists there. `ProblemResults.tsx` keeps its existing data source and presentation.

### 2. Authoritative validation through `teeline-api`

Pages Functions own session, CSRF, rate limiting, D1, and the public contract. They do not parse TSPLIB or calculate distances in TypeScript, because that would create a second implementation of the distance semantics the constitution places in the root crate.

`teeline-api` gains an internal route `POST /internal/tour-validation`, outside the public `/api/v1/*` API-key router and OpenAPI surface. It is protected by `X-Auth-Secret` compared in constant time with `AUTH_SERVICE_SECRET`; when the secret is unset the route fails closed with `503`.

Request:

```json
{ "problem_id": "berlin52", "expected_cities": 52, "tour": "<tour file text>" }
```

Success response:

```json
{ "tour_cost": 7542.0, "dimension": 52, "tour": [1, 2, "..."] }
```

Implementation follows the existing `teeline-api` layering:

- A `TourValidationService` trait with a `TourValidation` implementation. It parses the TSPLIB instance with `teeline::tsp::tsplib`, builds a problem with `DistanceBackend::Auto`, parses the uploaded tour, checks `validate_tour` against the instance's city IDs, checks the parsed dimension equals `expected_cities`, and returns `problem.distances.tour_length(&route)`.
- A `ProblemSource` repository port. `HttpProblemSource` fetches `https://static.tspsolver.com/tsplib/{problem_id}.tsp` with a safe-id check (`[A-Za-z0-9_-]+`) and a request timeout. It uses a fixed base URL rather than accepting a URL from the request, so the route cannot become an SSRF primitive. `TSPLIB_BASE_URL` may override the base for local testing.
- A lean route handler: extract header and JSON, call the service, map validation errors to `400`, missing or wrong secret to `401`, and problem-source failures to `502`.

The root crate extends `tsp::opt_tour` with a public strict parser for uploaded tour files. It accepts both standard TSPLIB `.tour` files and Teeline's own exported `.tour` format (`NAME` header plus `TOUR_SECTION`, no `TYPE` or `DIMENSION`). `TOUR_SECTION` is required; `TYPE`, when present, must be `TOUR`; `DIMENSION`, when present, must match the parsed route length; non-integer tokens in the section are rejected instead of ignored. The existing `read_from_file` CLI parser stays unchanged.

Pages Function upload flow:

1. Reuse `requireSession` (origin allowlist, signed session, existing user, not banned).
2. Apply `rateLimit` with scope `solutions-upload` at 10 requests per minute per IP.
3. Enforce a 2 MiB streamed request body cap (the client caps the `.tour` file at 1 MiB, enough for the largest published instances with JSON escaping headroom), parse JSON, validate `problemId` against the generated problem manifest, require `fileName` ending in `.tour`, reject missing or non-string `tour` or an empty `tour`, and validate optional `description` as a string trimmed to at most 500 Unicode code points with no control or invisible/bidi characters. Also apply a per-account upload limit (20 per minute) in addition to the per-IP 10 per minute limit, reject duplicate canonical tours per account/problem with `409`, and cap public/own listing queries at 200 rows.
4. Call `${TOUR_VALIDATION_URL}/internal/tour-validation` with `X-Auth-Secret` (default `https://api.tspsolver.com`, overridden locally with `TOUR_VALIDATION_URL` in `.dev.vars`). When `description` is non-empty, also call the reusable `ContentModerator` service from decision 3 with kind `solver_description`; both checks must pass before storage.
5. Verify the validation response shape, positive finite `tour_cost`, `dimension === manifest.cities`, and a canonical tour array of that length. Map validation `400` to a user-facing `400`; map timeouts, `5xx`, or malformed validation responses to `503` without inserting a row.
6. Insert the row with a UUID id and return `201` with the created solution metadata. The client reloads the public list after success.

This makes the Fly API and, for non-empty descriptions, Workers AI dependencies of uploads only. Listing and deletion continue to work if either check is down.

### 3. Spam screening with Cloudflare Workers AI Clef

Configure Workers AI as binding `AI` on the Cloudflare Pages project and add `Env.AI?: Ai` in `functions/lib/env.ts`. The binding is not declared in `teeline-web/wrangler.toml`: Workers AI has no local simulator, and declaring `[ai]` makes `wrangler pages dev` require a remote Cloudflare session even in non-interactive local and CI runs. Production requires this binding for described uploads; when it is missing or the call fails, a non-empty description is rejected with `503` and no row is stored, while an upload without a description still succeeds. Handler and moderation tests inject a stub `AI` binding instead.

Add a standalone reusable moderation service in `functions/lib/moderation.ts` behind a typed `ContentModerator` interface so uploads and future user-generated text share one implementation. The service is independent of the solutions route and has a policy registry keyed by content kind. The first policy is `solver_description`; adding a policy for another text surface later means adding its kind, instructions, and state shape without changing the Clef call, answer validation, threshold, or logging path.

`ClefModerator` implements `ContentModerator.moderate(input)` by calling:

```ts
await env.AI.run('@cf/cloudflare/clef', {
  model: 'clef',
  state: { kind: input.kind, problemId: input.context?.problemId, text: input.text },
  questions: policies[input.kind].questions,
})
```

For `solver_description`, the question map is:

```ts
{
  spam: {
    type: 'noul',
    instructions:
      'Is this visitor description spam: unsolicited advertising, link farming, scams, repetitive or irrelevant promotional text, or content unrelated to describing a TSP solver or its TSP tour? Solver names, algorithms, settings, results, and relevant project links are not spam.',
  },
}
```

The service validates the expected question key and `noul` answer shape, requires a finite probability in `[0, 1]`, and returns a typed outcome: `allowed`, `rejected` (spam), or `unavailable`. It rejects when the probability is at least `0.5`, treats malformed answers, thrown errors, or a missing binding as `unavailable`, and logs structured outcome and probability without the text or user identity. The threshold and answer validation live once in the service, with a boundary test; before relying on the threshold in production, review decisions against a small labelled set of legitimate and spam examples as Cloudflare recommends for decision models. Users can revise and retry, owners can delete, and operators can hide false negatives or false positives.

### 4. Problem manifest for server-side allowlisting

Pages Functions cannot read the Astro `problems` collection from `docs/problems/*.md`. Add `teeline-web/scripts/generate-problems-manifest.mjs` that reads the frontmatter and writes committed `teeline-web/functions/lib/problems.json` with `{ id, cities }` entries. A Vitest check in `scripts/problems-manifest.test.mjs` regenerates and compares the file, asserts every id is safe for URL construction, and asserts every `dataUrl` matches `https://static.tspsolver.com/tsplib/{id}.tsp`. That check fails when a problem is added or changed without updating the manifest or when the dataset URL convention drifts.

The manifest is only an allowlist and dimension check. It is not a copy of the problem's optimum; the page already renders the optimum from the content collection and the client computes the gap from that prop.

### 5. Public API contract and UI integration

New Pages Functions routes follow the existing auth handler style (camelCase JSON like `/api/auth/*`, `no-store` responses):

- `GET /api/solutions?problemId=<id>` returns `{ solutions: [{ id, uploader, description, tourCost, createdAt, mine }] }`. It is public. If a valid, non-banned session is present, `mine` is computed server-side for the viewer and `user_id` is still not exposed. Unknown problem ids return `404`.
- `POST /api/solutions` accepts `{ problemId, fileName, tour, description? }` with a session and returns `201` with `{ id, tourCost, createdAt }`. A Clef spam rejection returns `400` with a message asking the user to revise the description or leave it blank; a failed or unavailable spam check returns `503`.
- `DELETE /api/solutions/:id` requires a session, applies scope `solutions-delete` at 30 per minute, and deletes only when the row belongs to the session user. It returns `204` on success and `404` when missing or not owned.

`uploader` is the trimmed `users.display_name` or the deterministic generated nickname when null or blank. `createdAt` is epoch milliseconds. `tour` and `user_id` are not returned by public listing. Public listing and the owner's uploads list are capped at 200 rows; uploads are also rate limited by account (20/minute), and duplicate canonical tours per account/problem return `409`. Owner deletion also requires `hidden_at IS NULL`, so operator-hidden rows remain for audit.

Add a separate Preact island `teeline-web/src/components/UserSolutions.tsx`, mounted on `src/pages/problems/[id]/index.astro` as `<UserSolutions id={data.id} optimalCost={data.optimalCost} dev={import.meta.env.DEV} client:visible />` after the existing `ProblemResults` section. The section has its own heading `User solutions`, its own `id="user-solutions"`, and explicit copy that these are visitor uploads and not part of Teeline's published benchmark results. It renders:

- Anonymous state: list only, plus a passkey sign-in / create-passkey prompt using the existing `src/auth/webauthn.ts` helpers (`me`, `loginWithPasskey`, `registerPasskey`).
- Signed-in state: file input accepting `.tour`, optional description textarea with a 500-character limit, submit button, and delete buttons only on rows with `mine: true`. On selection the client rejects a non-`.tour` filename, empty file, or file over 1 MiB with an inline error and keeps submit disabled; before sending it also checks the JSON payload against the 2 MiB request cap. The server repeats the checks with a streamed body reader, and remains the authority.
- Table rows: rank among user uploads, uploader, tour cost, gap from the page's `optimalCost` when non-null, optional description as escaped plain text, comparison summary, upload date, and owner action. Empty, loading, error, and upload-failure states are explicit; a failed upload or a rejected spam description never leaves an optimistic row.

Extract the pure client logic into `teeline-web/src/lib/user-solutions.ts`: strict parsing of the list response, tour upload/delete calls through `apiFetch`, gap formatting, and `compareWithPublished(uploadCost, shard)`.

Comparison uses the existing `leaderboardRows(shard)` read layer and only ranked rows that have a median tour cost. It reports how many ranked `(solver, configuration)` rows the upload beats or ties within a small relative tolerance (`1e-6`), and its percent difference from the best published median tour cost. It is computed in the browser from display-only data and never mutates or re-ranks the official board. If the shard is absent, unlisted in the manifest, unparseable, or has no ranked rows, uploads still render and the comparison cell says the comparison is unavailable. The section notes that comparison is tour quality only because uploads carry no timing or family budget.

To avoid fetching the same official shard twice on one page, extract a small client loader in `src/lib/problem-benchmarks.ts` that coalesces concurrent `fetchProblemShard`/`fetchBenchmarkIndex` calls for the same problem id and dev flag. Both `ProblemResults.tsx` and `UserSolutions.tsx` use it; official parsing and rendering logic stays in `benchmark.ts` and `ProblemResults.tsx`.

UI follows the existing Night atlas tokens, `btn`, `data-table`, `table-scroll`, and plate patterns, with accessible labels, keyboard-operable controls, 44px minimum targets, a live status for upload results, and responsive wrapping for long descriptions.

### 6. Operator removal

There is no admin UI in v1. Operators hide an upload by setting `hidden_at` on the row in D1, documented in `teeline-web/README.md` with the existing `wrangler d1 execute` workflow. Public listing filters hidden rows immediately. Owner deletion uses the API route and removes the row only while it is not hidden; hidden rows remain visible to the owner on `/uploads/` with status `Hidden` and no delete control until an operator removes them.

### 7. Nicknames, profile page, and optimal labelling

Add `functions/lib/nicknames.ts` with a small curated adjective and noun vocabulary and a deterministic FNV-1a mapping from the account id to a two-word funny nickname. Registration derives the nickname from the random WebAuthn user handle in both `register/begin` (authenticator prompt) and `register/complete` (stored `users.display_name`). Legacy accounts with a null or blank `display_name` use the same deterministic nickname wherever a name is returned (`me`, login, public listing), so no `Anonymous` fallback appears for real accounts and no extra schema column is needed. Account ids are still never exposed.

Add `PATCH /api/auth/profile` requiring the existing session and CSRF checks, rate limiting, a 4 KiB streamed body cap, and validation for a trimmed single-line name of 1 to 64 Unicode code points with control, invisible, and bidi characters rejected. It updates `users.display_name` and returns the effective user. Add the static `/profile/` Astro page and `ProfileManager` Preact island using the existing passkey helpers; signed-in users edit their name there and get a link to API keys. Own uploader names in the user solutions table and the signed-in name labels link to `/profile/`; other uploaders' names stay plain text.

When an upload's tour cost matches the published optimum (`isOptimalTour`, relative `1e-6` tolerance), the gap cell reads `Optimal` and the comparison line begins `Optimal solution;` while retaining the beats-or-ties count and median difference. Comparison remains unavailable when no shard exists, but the gap still says `Optimal`.

Solver descriptions are not placed in the main row. The Solver notes cell holds a `Show notes` or `Hide notes` toggle button with `aria-expanded` and `aria-controls`; activating it renders or removes a full-width description row directly beneath the main row, preserving the plain-text escaping and wrapping.

The shared `Topbar.astro` renders an auth slot inside `#topbar-menu` (so it participates in the existing mobile menu). A small module script fetches `/api/auth/me` and renders either a single `Log in` link to `/profile/` or a user menu button showing the display name with a dropdown containing Profile, Uploads, API keys, and Sign out. The menu supports Escape, outside-click close, focus return, and `aria-expanded`; sign out posts to `/api/auth/logout` and reloads. `auth/webauthn.ts` broadcasts `teeline-auth-changed` after login, registration, logout, and profile rename so the topbar refreshes its state without a full navigation.

Add `GET /api/uploads` (session cookie, no public fields) backed by `listUserSolutionsByUser`, returning only the signed-in user's own uploads newest first with `hidden` derived from `hidden_at` and never returning the tour or `user_id`. Mount the `/uploads/` page with `UploadsManager` using the same passkey sign-in states, a table with problem links, tour cost, notes, date, status, and owner-scoped delete through the existing `DELETE /api/solutions/:id` endpoint. Operator-hidden uploads stay in the owner's list with status `Hidden` but are managed by moderators and have no owner delete button. Add `/api/uploads` to the Astro dev proxy alongside `/api/solutions`.

### 8. Documentation and decision record

Add `docs/adr/017-user-solution-uploads.md` recording the storage boundary (D1 user uploads versus R2 benchmarks, never merged), passkey-only upload identity, Rust-side validation through `teeline-api`, and Clef spam screening for descriptions. Update `teeline-web/README.md` with the new endpoints, migration, `TOUR_VALIDATION_URL`, Workers AI binding and local `--ai=AI`, Clef model/threshold behavior, operator hide command, and account-deletion behavior; update `teeline-api/README.md` with the internal route and shared-secret protection.

## Risks / Trade-offs

- **Upload availability depends on `teeline-api`, the static TSPLIB host, and Clef for described uploads** -> Upload returns a clear `503` and stores nothing when a required check fails; listing, deletion, and uploads without descriptions stay on Pages Functions and D1. Add tests for unreachable validation, timeout, malformed validation, missing AI binding, thrown Clef errors, and malformed Clef answers.
- **`AUTH_SERVICE_SECRET` now protects an inbound internal route as well as outbound API verification** -> Reuse the existing secret but compare with `subtle`, fail closed when unset, keep the route outside the public API key router, and do not log the secret or tour body. Document the dual use in both READMEs.
- **Manifest drift between problem pages and server validation** -> The committed manifest is regenerated from `docs/problems` and a stale-check test fails CI; Pages passes `expected_cities` and checks both response dimension and tour length.
- **Tour parser differences between CLI and upload** -> Keep the existing CLI parser untouched and add a strict upload parser with its own tests for TSPLIB headers, Teeline-exported `.tour` files without `TYPE`/`DIMENSION`, malformed tokens, and dimension mismatch. Client checks improve feedback but server validation remains authoritative.
- **User uploads can mislead if read as official results** -> Separate heading, separate table, separate rank scope, explicit "not Teeline benchmark results" copy, no data-path mixing, and tests asserting user uploads never appear in the official table.
- **Clef probabilities are not guarantees and can misclassify a description** -> Isolate moderation in the reusable `ContentModerator` service with one policy registry and shared threshold/validation, keep a boundary test, log only outcome and probability, let users retry or omit the description, preserve owner deletion, give operators an immediate hide flag, and review a small labelled sample before relying on the threshold in production.
- **Workers AI usage incurs cost and local calls hit the real account** -> Clef only runs for non-empty descriptions, inputs are capped at 500 code points, output tokens are not billed by Clef, and local README notes explain the `--ai=AI` behavior and the no-description path.
- **Abuse or spam from open registration** -> Require a session, rate limit uploads and deletes per IP, cap body and description length, screen non-empty descriptions with Clef, let owners delete, hide banned users' uploads in the listing query, and give operators an immediate hide flag.
- **D1 write availability** -> Upload/list/delete surface clear errors; no optimistic stored state; existing tests use the real SQLite-backed D1 shim so migration and SQL behavior are exercised locally.

## Migration Plan

1. Add migrations `0004_user_solutions.sql` and `0005_user_solutions_unique_tour.sql`; the existing deploy workflow applies D1 migrations before deploying Pages Functions, and the local flow runs `task web:db:migrate:local`.
2. Deploy `teeline-api` with the internal route and shared-secret check; verify `/internal/tour-validation` rejects requests without the secret and accepts a test tour with it.
3. Configure the Workers AI binding `AI` on the `teeline-web` Pages project in the Cloudflare dashboard, then deploy `teeline-web` with the new Functions routes, manifest, and problem-page island after the API route is live. Set `TOUR_VALIDATION_URL` if the API host differs from the default.
4. Smoke test a benign description and a deliberately promotional description against the deployed Clef binding, and review the logged probabilities before opening uploads broadly; if the binding is unavailable, uploads without descriptions still work and described uploads return `503`.
5. Rollback: remove the island/route deployment and revert the API route; the D1 table and AI binding are additive and can be removed separately. No benchmark artifact changes need rollback.

## Open Questions

None.
