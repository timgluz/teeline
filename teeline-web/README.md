# teeline-web

Browser-based TSP solver — upload a `.tsp` file, configure a solver, and download the optimised tour in `.tour`, `.csv`, `.json`, or `.svg` format. Powered by a Rust/WASM solver core running in a Web Worker.

Live at **[tspsolver.com](https://tspsolver.com)** (Cloudflare Pages).

## Local Development

```bash
npm ci
npm run dev      # Astro dev server at http://localhost:4321
npm test         # Vitest unit tests
npm run test:e2e # Playwright e2e tests
npm run build    # astro check + TypeScript check + production build → dist/
```

## Deployment

Pushes to `master` that touch `teeline-web/**` automatically trigger the [`deploy-web`](../.github/workflows/deploy-web.yml) GitHub Actions workflow, which builds and deploys to Cloudflare Pages.

### Required GitHub Secrets

Add these in **GitHub → repo Settings → Secrets and variables → Actions**:

| Secret | How to obtain |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | [CF Dashboard](https://dash.cloudflare.com) → My Profile → API Tokens → **Create Token** — needs **both** *Cloudflare Pages: Edit* **and** *D1: Edit* permissions (deploy runs `wrangler d1 migrations apply` before the Pages deploy) |
| `CLOUDFLARE_ACCOUNT_ID` | [CF Dashboard](https://dash.cloudflare.com) → select your account → the Account ID appears in the right sidebar. **Must be the account that owns the `teeline-auth` D1 database** (check with `npx wrangler d1 list`; a mismatch fails the deploy with CF error 7403). |

`SENTRY_AUTH_TOKEN` is optional — the build succeeds without it; Sentry source map uploads are simply skipped.

### Cloudflare Pages Secrets — auth service

The WebAuthn auth service (Pages Functions under `functions/api/auth/`) needs two secrets on the
**teeline-web** Pages project (set from a terminal with wrangler logged in):

```bash
# Generate values
openssl rand -hex 32   # → AUTH_SERVICE_SECRET
openssl rand -hex 32   # → SESSION_SECRET

# Set them on the Pages project (production; preview inherits unless overridden
# in the dashboard → Settings → Environment Variables)
echo "<AUTH_SERVICE_SECRET>" | npx wrangler pages secret put AUTH_SERVICE_SECRET --project-name teeline-web
echo "<SESSION_SECRET>"      | npx wrangler pages secret put SESSION_SECRET      --project-name teeline-web
npx wrangler pages secret list --project-name teeline-web   # verify
```

- **`AUTH_SERVICE_SECRET` is the shared secret with the API** — the exact same value must be set on
  Fly.io (`fly secrets set AUTH_SERVICE_SECRET=… --app teeline-api`), or `POST /api/auth/keys/verify`
  rejects the API's calls. See `teeline-api/README.md` → *Required Fly.io Secrets*.
- **`SESSION_SECRET`** signs the session cookie (`__Host-teeline-session`); rotate it and everyone
  gets signed out (acceptable — it's just a re-login).
- Local dev: put both in `teeline-web/.dev.vars` (plus `ALLOWED_ORIGINS=http://localhost:8788`).

### Cloudflare D1 — auth database

```bash
# First-time only: create the database and apply the schema (id lands in wrangler.toml)
npx wrangler d1 create teeline-auth          # paste database_id into wrangler.toml
npx wrangler d1 migrations apply teeline-auth --remote

# Deploys run migrations automatically (deploy-web.yml), so this is only for a fresh setup.
```

### User solution uploads

Problem pages let a signed-in passkey user upload a `.tour` file with an optional solver
description. Uploads stay in D1 and never enter the R2 benchmark corpus.

| Route | Auth | Purpose |
| --- | --- | --- |
| `GET /api/solutions?problemId=<id>` | public | List uploads sorted by tour cost, with display name or `Anonymous`, description, cost, date, and `mine` for the current session |
| `POST /api/solutions` | session | Upload `{ problemId, fileName, tour, description? }`; the server validates the `.tour` file, costs it through `teeline-api`, screens a non-empty description with Clef, and stores the row |
| `DELETE /api/solutions/:id` | session, owner | Remove the caller's own upload |

Migrations live in `migrations/0004_user_solutions.sql` and
`migrations/0005_user_solutions_unique_tour.sql` and are applied by the deploy workflow and by
`task web:db:migrate:local`. Uploads accept `.tour` files up to 1 MiB, with a 2 MiB streamed
request-body cap, 10 uploads/minute per IP plus 20/minute per account, duplicate canonical tours
per account/problem rejected with `409`, and public/own listings capped at 200 rows.

#### Local development

Uploads need the local D1 migration, the API validation route, and the Pages Function proxy:

```bash
# terminal 1: API with the shared secret
AUTH_SERVICE_SECRET=dev-secret task api:serve

# terminal 2: Pages Functions (the .dev.vars must include the same AUTH_SERVICE_SECRET,
# SESSION_SECRET, ALLOWED_ORIGINS=http://localhost:8788, and TOUR_VALIDATION_URL=http://localhost:8080)
cd teeline-web
npx wrangler pages dev dist/ --port 8788

# terminal 3: Astro dev (proxies /api/auth and /api/solutions to :8788)
npm run dev
```

`TOUR_VALIDATION_URL` defaults to `https://api.tspsolver.com`. Workers AI has no local
simulator, so `env.AI` is absent under plain `wrangler pages dev`; described uploads and
display-name updates fail closed with `503` locally while description-free uploads work.
Handler and moderation tests inject a stub `AI` binding.

#### Display names and profile

New passkey accounts receive a generated funny nickname derived from their random account
handle (`functions/lib/nicknames.ts`); older accounts with a null display name render the same
deterministic fallback instead of `Anonymous`. Signed-in users change their name on
`/profile/`, which calls `PATCH /api/auth/profile` with `{ displayName }` (1 to 64 Unicode code
points, single line, no control/invisible/bidi characters or HTML/script markup, and screened by
Clef for spam). Own uploader names and signed-in names link to `/profile/`; other
visitors' names remain plain text and account IDs stay private. The site topbar fetches the
session and shows a single `Log in` button when signed out, or a user menu with the display
name, Profile, Uploads, API keys, and Sign out when signed in; auth changes broadcast a
`teeline-auth-changed` event so the topbar updates without a reload. The `/uploads/` page lists
the signed-in user's own uploads newest first (including hidden status) via
`GET /api/uploads` and reuses `DELETE /api/solutions/:id` for removal. An upload matching the
published optimum shows `Optimal` in the gap column and an `Optimal solution` comparison line.
Solver notes are hidden by default behind a `Show notes` toggle that opens a description row
directly beneath the upload's table row.

#### Description moderation

`functions/lib/moderation.ts` is a reusable `ContentModerator` service with a policy registry
keyed by content kind. The `solver_description` and `display_name` policies are backed by
`@cf/cloudflare/clef` (`model: "clef"` in the request, a `noul` spam question, and a `0.5`
rejection threshold). Adding another user-text surface means adding a policy, not another Clef
integration. Structured logs record outcome and probability only, never text or account
identity. A non-empty description is rejected when moderation is unavailable; an upload without
a description does not call Clef. Profile updates also screen the display name with Clef, reject
HTML or script markup, and fail closed when moderation is unavailable.

The Workers AI binding is declared under `[env.production.ai]` in `wrangler.toml` with variable
name `AI`, so production deploys attach it automatically. It is not declared at the top level
because Workers AI has no local simulator, and a top-level `[ai]` makes `wrangler pages dev`
require a remote Cloudflare session even in local and CI runs. Production deploys also repeat
the D1 binding under `[env.production]` because bindings are not inherited by Wrangler
environments.

#### Operator removal and account deletion

Hide any upload immediately without deleting its owner:

```bash
cd teeline-web
npx wrangler d1 execute teeline-auth --remote --command \
  "UPDATE user_solutions SET hidden_at = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE id = '<solution-id>';"
```

Public listing filters hidden rows and uploads from banned accounts. Owner deletion refuses
operator-hidden rows so the audit trail survives; hidden uploads still appear on `/uploads/`
with status `Hidden` but no delete button. Deleting an account via `deleteUser` also removes
that account's `user_solutions` rows.

### Manual Deploy

```bash
npm run deploy   # builds then runs wrangler pages deploy dist/
```

## Cloudflare MCP

The [Cloudflare API MCP server](https://developers.cloudflare.com/agents/model-context-protocol/mcp-servers-for-cloudflare/) exposes 2500+ Cloudflare API endpoints via `search()` and `execute()` tools, letting you manage Pages deployments, custom domains, and environment variables directly from Claude Code.

It is already configured in `.mcp.json` (project root):

```json
"cloudflare-api": {
  "type": "http",
  "url": "https://mcp.cloudflare.com/mcp"
}
```

On first use, Claude Code will prompt you to authenticate with your Cloudflare account.

## Architecture

Built with [Astro 7](https://astro.build) — file-based routing, content collections for the algorithm docs + blog, server-rendered by default (no client-side nav re-render needed). The main solver app and its Web Worker bridge are plain TypeScript, unaffected by the framework choice.

```text
teeline-web/
├── astro.config.mjs
├── src/
│   ├── pages/            # file-based routes (index, tsp, webmcp, api-key,
│   │                      #  algorithms/[id], algorithms/[id]/explainer, blog/*)
│   ├── layouts/           # BaseLayout, DocsLayout
│   ├── components/        # Topbar, Sidebar, AlgorithmCards, FeatureCards
│   ├── content.config.ts  # `docs` (sourced from ../docs/algorithms/*.md) +
│   │                       #  `blog` (src/content/blog/*.md) collections
│   ├── explainers/         # 10 interactive Preact islands (client:visible)
│   ├── main.ts             # app bootstrap + state
│   ├── upload.ts           # Step 01 — drag-drop file upload
│   ├── solver-form.ts      # Step 02 — solver config + checklist
│   ├── canvas.ts           # SVG tour rendering
│   ├── results.ts          # Step 03 — results table + run history
│   ├── download.ts         # .tour / .csv / .json / .svg export
│   └── worker.ts           # WASM Web Worker bridge
├── functions/
│   └── tunnel.js        # Cloudflare Pages Function — Sentry event proxy
└── public/
    └── examples/        # bundled berlin52, burma14, ulysses22 datasets
```
