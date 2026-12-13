# Design

## Context

The blog workshop is `blog-brainstormer` → `blog-writer` → `blog-editor`, with the optional
`readability-checker`. The brainstormer finds repository angles and lists the evidence already in
the repository. The writer drafts and verifies repository claims. The editor fact-checks the
draft against the repository and the writing style.

The runtime change #914 removes web search from the baseline and scopes it to the research
agents. The blog writer has no web tools and validates with the exact `npx prettier`, `npx tsc`,
`npx vitest`, and `npm run build:check` commands. This change uses that runtime and permission
model; it does not add a second runtime.

See `proposal.md` for the motivation. This design covers the conditional stage, the claim
ledger, the handoff, the role permissions, and the prompt changes.

## Goals / Non-Goals

**Goals:**

- Ground a chosen angle in cited sources when it depends on external context.
- Keep web search in one evidence-producing blog role.
- Keep the writer repository-first and web-free.
- Give the editor a durable ledger and the cited URLs to verify external claims.
- Make the research stage conditional so repository-native posts keep the current flow.

**Non-Goals:**

- No blog Act step or `docs/blog-lessons.md`; that is a separate change.
- No shared researcher for the other workshops.
- No change to the blog voice or the writing-style rules.
- No model benchmark or scorer in this change.
- No change to the solver, CLI, API, WASM, web, or benchmark behavior.
- No repository file for the research brief; the ledger lives in the post's PR body.

## Decisions

### Conditional stage, not a mandatory step

The flow becomes:

```text
blog-brainstormer → pick angle
        |
        +-- repository evidence is enough --> blog-writer → blog-editor
        |
        +-- external context is needed ----> blog-researcher → blog-writer → blog-editor
```

The main session decides whether to run the researcher. The trigger is specific: the thesis or
outline needs a claim about something outside the repository (literature, history, other solvers'
results, or industry use) that is not in the brainstormer's evidence list. The brainstormer's
output gains an "External claims needed: none / list" field. A repository-native angle, including
a benchmark or solver story, skips the stage.

The writer and editor cannot start the researcher; their permissions deny subagents. They return
a "Needs research" list of claim IDs. The main session runs one follow-up research pass on those
claims. After that pass the draft is revised or the claim is cut. The same editor then does a
targeted re-check, matching the project's re-check rule.

Alternatives considered:

- **Give the writer `websearch`.** Rejected: it mixes drafting with research, widens the writer's
  permissions, and makes the draft depend on ad hoc searches.
- **Give the editor `websearch`.** Rejected: the editor is the judge. Search would make the editor
  the evidence producer and blur the no-self-verification rule.
- **Make the researcher mandatory.** Rejected: most posts are repository-native and do not need
  an extra model call.
- **Reuse an algorithm research agent.** Rejected: those agents are scoped to the algorithm
  research workshop and its acceptance-bar process. A blog brief has a different output.

### The researcher is an evidence producer

`blog-researcher` uses GPT-6.3 Astra, an OpenAI model routed through OpenRouter. It is
tool-capable and adds a third provider to the blog flow. It has `webfetch` and `websearch`,
read-only git, and the read-only `graphify query`, `path`, and `explain` commands. It has no edit,
no skills, and no subagents. Its role layer adds shell denies for `npx`, `npm`, `curl`, `wget`,
and `pip`: it reads untrusted web content, so a fetched page must not become a package-runner or
download command. The source permissions are role-only; the #914 generator composes the shared
baseline and hard-deny block.

The researcher does not judge the angle or the draft. It produces a claim ledger:

1. **Claim IDs** and the angle restated in one sentence.
2. **Claims the angle depends on**, each with an ID and a support status.
3. **Repository evidence**: commit SHA, files, lines, benchmark rows, and what each proves.
4. **External evidence**: URL, publisher, publication date, access date, source type (primary or
   secondary), a quote or paraphrase marker, and confidence.
5. **Conflicts**: where an external source disagrees with the repository or another source. For a
   claim about Teeline, the repository measurement wins and both sides stay in the ledger.
6. **Gaps**: claims with no source, what remains unverified, and paywalled sources.
7. **Suggested source list** for the writer, with the strongest source first.

Rules:

- A quote is copied from fetched content. A search snippet or model memory is never enough.
- External numbers are verbatim with units and context. A figure the researcher derives is
  labelled as computed.
- Confidence: high means a fetched primary source contains the claim; medium means a secondary
  source or a paraphrase; low means a snippet, an abstract, or a paywalled source only.
- The researcher marks per-claim support and may name claims to drop. It does not reframe the
  angle or return a publishability verdict.
- The ledger is evidence, not a draft.

### Handoff and durability

Subagents start fresh and see only the prompt the main session gives them. The main session
passes the ledger verbatim to the writer and to the editor. The ledger is also added to the post's
pull request body, so the editor's later PR review can verify external claims after the drafting
session is gone.

The writer and editor do not assume a shared conversation. The writer receives the ledger with
the angle; the editor receives the ledger or the PR body link. The researcher does not edit files;
the PR body is the durable record.

### Writer and editor prompts

The writer gets a short addition:

- use the research brief when one exists;
- keep repository evidence primary;
- make no external claim from model memory; every external claim needs a ledger entry;
- do not state a claim more firmly than its confidence or paywall status supports;
- cite with an inline link and a References list;
- return a "Needs research" list for unsupported external claims;
- report each external claim by claim ID as "from the brief, not verified by the writer";
- do not use `websearch` or `webfetch`.

Step 5 of the writer prompt, "verify every checkable claim", is amended so the writer reports
external claims as unverified by the writer. That keeps the writer from vouching for claims it
cannot check and preserves the no-self-verification rule.

The writer keeps its exact `npx prettier`, `npx tsc`, `npx vitest`, and `npm run build:check`
validation commands. It gains no web tools.

The editor gets a short addition:

- verify external claims against the ledger and the cited URLs;
- use `webfetch` only for URLs cited in the post or the ledger, never `websearch`;
- check that repository evidence stays primary;
- report each external claim as supported, stale, unsupported, contradicted, or overstated;
- do not edit the post;
- deny `npx`, `npm`, `curl`, `wget`, and `pip` in its role layer.

The editor's `webfetch` is deliberate: if it relied only on the researcher's quotes, it would
judge the producer's evidence using only the producer's material. The writer is Opus
(Anthropic), the editor is Gemini Carbon (Google), and the researcher is GPT-6.3 Astra (OpenAI
via OpenRouter), so evidence production and judgement sit in different model families and
providers. The
editor still gets no search.

### Documentation and flow

Add the agent to the blog table in `docs/agents.md` with the model and role. Add the conditional
stage to the blog flow line with `→`. Add "Blog research" to the "Used for" column of the Explore
model row. Add a "conditional depth" item to the shared PDCA rules for blog research. Update the
Runtime paragraph and ADR-016 to name `blog-researcher` and `blog-editor` in the web scope.

The new `agent-workshops` MODIFIED requirement extends the web scope: the research agents and
`blog-researcher` get search and fetch, `blog-editor` gets fetch only. The `blog-workshop` spec
owns the flow, ledger, handoff, writer, editor, and no-judgment behavior.

### Checker and tests

Add `blog-researcher` to the read-only set. Add explicit representative decisions:

- researcher `websearch` and `webfetch` allow;
- researcher edit, `npx`, `npm`, `curl`, `wget`, `pip`, skill, and subagent deny;
- writer and brainstormer `websearch` and `webfetch` deny;
- editor `webfetch` allow, `websearch` deny, and `npx`, `npm`, `curl`, `wget`, `pip` deny.

Add one invariant: no `blog-*` agent except `blog-researcher` allows `websearch`. The generic
docs-membership and model checks cover the new row and model; do not duplicate them in the
representative list. The source check is `task agents:check -- --agent blog-researcher` after the
docs row exists. The generated view is produced by `task agents:sync`.

### Dependency on #914

The new agent's runtime file and permission composition use the #914 tooling and permission
model. #914 is merged; this implementation branch is based on `master`. The MODIFIED
`agent-workshops` delta validates only after #914 is archived, because the main spec does not
exist before that. No runtime code is duplicated here.

## Risks / Trade-offs

- **Prompt injection from fetched pages.** The researcher and editor read untrusted content. Both
  deny `npx`, `npm`, `curl`, `wget`, and `pip`, so a fetched page cannot become a package-runner or
  download command. The editor's `webfetch` is limited to cited URLs.
- **Long verbatim quotes and copyright.** The writer uses short quotes and links the full source;
  the ledger's quote rule is for evidence, not for republishing whole passages.
- **Loop cost.** One follow-up research pass per draft; after that the claim is cut.
- **External claims age.** The ledger records publication and access dates; the editor flags stale
  sources.
- **Source quality and paywalls.** The ledger records source type, confidence, and what remains
  unverified; a paywalled source is not full support.
- **The researcher pulls the post away from the repository.** The writer keeps repository evidence
  primary and the editor checks the balance.
- **The writer ignores the brief.** The editor checks external claims against the ledger and the
  cited URLs.
- **The editor opens arbitrary URLs.** The prompt limits `webfetch` to cited URLs; the permission
  is a guardrail, not a sandbox.
- **The blog roles share model families.** The writer is Anthropic, the researcher is OpenAI via
  OpenRouter, and the editor is Google. The brainstormer and editor are both Google but different
  models. Evidence production and judgement sit in different families.
- **Briefs are not durable.** The ledger goes into the post's PR body, so the later editor pass
  can read it.

## Migration Plan

1. The implementation branch is based on `master`; #914 is merged. Archive #914 before the
   MODIFIED `agent-workshops` delta validates.
2. Add the source agent, the blog table row, the flow line, the model row, and run `task
   agents:sync` in one commit so the checker and pre-commit hook pass.
3. Update the brainstormer, writer, and editor prompts; add the editor's `webfetch` and the shell
   denies.
4. Add the checker read-only entry, representative decisions, blog websearch invariant, and tests.
5. Add the MODIFIED `agent-workshops` delta, the Runtime paragraph, ADR-016, and the PDCA item.
6. Run `task agents:sync`, `task agents:check -- --agent blog-researcher`, `task agents:check`,
   `task agents:test`, `markdownlint`, and `openspec validate`.
7. Run the blog flow on two named angles: a repository-native POPMUSIC benchmark story and an
   external literature or history angle. Discard the dry-run drafts or keep them on a scratch
   branch; record the sample ledger in the PR body.
8. Run `graphify update .`, then `ocr` and `sd-build-reviewer` on the PR.
9. Retarget the PR to `master` after #914 merges.

Rollback: remove the source agent, the generated runtime file, the docs and ADR edits, the prompt
additions, and the checker decisions. No data migration.

## Open Questions

- Should the PR-body ledger become a longer-lived artifact, such as an R2 bundle or a docs note?
  Defer; the PR body is enough for the draft and the editor pass.
- The editor's `webfetch` stays: it needs to verify the cited URLs, and it runs on a different
  model family from the researcher.
