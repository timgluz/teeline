# Proposal

## Why

The blog workshop jumps from the brainstormer's angle straight to drafting. The writer can ground
claims in repository evidence, but it has no clean place to gather external context, and giving
the writer `websearch` would blur drafting with research and widen its permissions. For posts
that need literature, history, or industry context, the writer either omits the context or
searches ad hoc. The editor then has no source ledger to check external claims against.

A conditional `blog-researcher` stage, run only when the chosen angle needs external grounding,
gives the blog workshop a dedicated evidence producer. It finds and cites sources, separates
repository evidence from external evidence, and flags conflicts and gaps. The writer stays
web-free and repository-first; the editor judges the claims. The stage is skipped for
repository-native posts.

This change depends on the agent runtime and permission model from #914
(`openspec/changes/add-agent-workshop-runtime`). It adds one agent and its flow, not a new
runtime.

## What Changes

- Add `.agents/agents/blog-researcher.md` with a Gemini Hydrogen model, a one-line summary, and
  role-only permissions: `webfetch` and `websearch`, read-only git, and the read-only `graphify`
  commands. Add shell denies for `npx`, `npm`, `curl`, `wget`, and `pip`; no edit, no skills, no
  subagents. The shell denies keep fetched web content from becoming a package-runner or download
  command.
- The researcher returns a sourced claim ledger, not prose: claim IDs, the chosen angle, the
  claims it depends on, repository evidence with commit SHA and file and line references, external
  evidence with URL, publisher, publication date, access date, source type, quote or paraphrase
  marker, confidence, conflicts, gaps, and paywalled sources. Quotes are copied from fetched
  content; external numbers are verbatim with units and context; a derived figure is labelled as
  computed. It marks per-claim support and may name claims to drop; it does not reframe the angle.
- The main session passes the ledger verbatim to the writer and editor and puts it in the post's
  pull request body. The writer and editor cannot start the researcher; they return a "Needs
  research" list of claim IDs. The main session runs one follow-up research pass per draft; after
  that the claim is cut.
- Make the stage conditional. Run it when the thesis or outline needs a claim about something
  outside the repository (literature, history, other solvers' results, or industry use) that is
  not in the brainstormer's evidence list, or when the writer or editor returns a "Needs research"
  list. Skip it for repository-native posts.
- Update the `blog-brainstormer` prompt with an "External claims needed: none / list" field and
  the new handoff line. Update the `blog-writer` prompt to use the brief, keep repository evidence
  primary, avoid external claims from memory, respect confidence and paywall status, use inline
  links plus a References list, return a "Needs research" list, and report external claims by
  claim ID as "from the brief, not verified by the writer". Update the `blog-editor` prompt to
  verify external claims against the ledger and cited URLs, use `webfetch` only for URLs cited in
  the post or ledger, never `websearch`, check that repository evidence stays primary, report
  supported/stale/unsupported/contradicted/overstated statuses, and never edit the post. Add the
  same shell denies to the editor.
- Add the web scope to a MODIFIED `agent-workshops` requirement: `blog-researcher` gets search and
  fetch, `blog-editor` gets fetch only. Update the Runtime paragraph in `docs/agents.md` and the
  web-scope sentence in ADR-016.
- Add the blog table row, the flow line with `→`, the Explore model use, and a "conditional depth"
  PDCA item to `docs/agents.md`.
- Add the researcher's representative permission checks, a blog websearch invariant, the tests,
  and the generated runtime view through the #914 tooling.
- No change to the other workshops, the solver, CLI, API, WASM, web, or benchmark behavior.
- Out of scope: the blog Act step and `docs/blog-lessons.md`, a model benchmark, and a shared
  researcher agent for other workshops.

## Capabilities

### New Capabilities

- `blog-workshop`: the conditional research stage, the sourced claim ledger and its verbatim
  handoff, the writer's repository-first drafting and needs-research loop, the editor's external
  claim verification, and the no-judgment rule.

### Modified Capabilities

- `agent-workshops`: the web scope now includes `blog-researcher` for search and fetch and
  `blog-editor` for fetch only; the Runtime paragraph and ADR-016 are updated to match.

## Impact

- `.agents/agents/blog-researcher.md`: new agent source.
- `.agents/agents/blog-brainstormer.md`: the external-claims field and handoff line.
- `.agents/agents/blog-writer.md`: the brief, confidence, citation, needs-research, and report
  additions; it stays web-free.
- `.agents/agents/blog-editor.md`: the external-claims review, `webfetch` scope, shell denies, and
  balance check.
- `.opencode/agents/blog-researcher.md` and the updated brainstormer, writer, and editor runtime
  files: generated by the #914 `task agents:sync`.
- `docs/agents.md`: blog table row, flow line, model policy use, conditional-depth PDCA item, and
  the Runtime web scope.
- `docs/adr/016-agent-workshop-runtime.md`: the web-scope sentence.
- `scripts/agents/check.py` and its tests: representative decisions for the new agent, the editor's
  `webfetch`, and the blog websearch invariant.
- `openspec/changes/add-blog-researcher/specs/agent-workshops/spec.md`: the MODIFIED web-scope
  requirement.
- Dependency: #914 is merged. The MODIFIED `agent-workshops` delta validates after #914 is
  archived. This branch is based on `master`.
- No solver, CLI, API, WASM, web, benchmark, or dependency changes.
