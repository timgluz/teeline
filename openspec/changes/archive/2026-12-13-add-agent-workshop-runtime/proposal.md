# Proposal

## Why

The four agent workshops are defined in `.agents/agents/` and `docs/agents.md`, but
OpenCode does not discover agents there. In a local session the only available subagents
are `explore` and `general`, so the workshop roles cannot run with their configured
models, and the prompt-only "do not edit" rules are not enforced. The model policy, skill
scopes, and role boundaries exist on paper only.

The updated workshops now rely on independent reviewers, evidence verifiers, and
publishers. If those roles cannot be launched, the PDCA loop cannot run as designed. This
change makes the existing definitions runnable in OpenCode and checkable from the laptop.
It does not adopt an external factory runtime or a new definition format.

The durable evidence-path fix, which changes the research workflow's R2 bundle recording,
is a separate stacked change. It is not part of this runtime work.

## What Changes

- Add an OpenCode runtime view at `.opencode/agents/<name>.md` for every workshop agent.
  The view is generated from the existing `.agents/agents/<name>.md` prompt files, sets
  `mode: subagent`, uses the agent's exact model, and carries the role permissions.
- Add a concise `summary` to each source agent for OpenCode subagent selection, and
  replace the legacy `tools` field on `readability-checker` with OpenCode `permissions`.
  The long description and the prompt body stay in the source file.
- Add `task agents:sync` to regenerate the runtime view and `task agents:check` to validate
  the source, the runtime view, the model policy, the skill scopes, the docs tables, and
  the permission layers. The check reads the existing files; it adds no manifest.
- Use a three-layer permission model for every agent: a `* *` deny baseline with explicit
  read, discovery, and question re-allows plus `shell * ask`; role allows followed by
  role-specific denies; then a shared hard-deny block last. The block covers publish, deploy,
  `wrangler`, `fly`, `cf *`, `gh pr merge`, and pushes to `master` and `master` refspecs. The
  baseline denies every MCP tool and `execute`. Only `sd-publisher` omits the publish entries,
  and its non-dry-run publish is `ask` while the dry run is `allow`. Web search and fetch are
  role allows for the research agents, not the baseline. The source frontmatter carries the
  role layer; the generator composes the shared baseline and hard-deny block.
- Keep review roles read-only and give them the tools their job needs: browser MCP and the
  local web dev server for the learner and build reviewers, the read-only `graphify query`,
  `graphify path`, and `graphify explain` commands for code exploration, and the narrowed
  `gh pr view/diff/comment` commands for plan reviews. All MCP tools are denied; the browser
  tools are the only exception, and `gh` is the GitHub interface. The blog writer has no web
  search; it validates with the exact `npx prettier`, `npx tsc`, `npx vitest`, and `npm run
  build:check` commands.
- Scope skills per agent: `algorithm-research`, `explainer-workflow`,
  `openspec-propose`, `openspec-apply-change`, `benchmark-solver`, and
  `openspec-archive-change` only where the agent's body names them. Environment-provided
  `openspec-*` skills are permitted without requiring a tracked directory. The learner
  reviewer gets no skills. Global skills are denied to workshop agents; `ocr` is a CLI.
- Parse the allowed model IDs from the `## Model policy` section in `docs/agents.md`. Keep
  only a small display-alias map for the workshop tables and the Anthropic-to-OpenRouter
  migration.
- Add a repo `.gitignore` negation so `.opencode/agents/` is tracked despite the machine's
  global ignore, and add `.opencode/**` and `scripts/agents/**` to `rust.yml`
  `paths-ignore` (`.agents/**` is already ignored).
- Wire `task agents:check` into the pre-commit hook when staged files touch the agent
  definitions, and add a normal static CI job. The job runs the check and the unit tests,
  with no models and no secrets.
- Add an ADR recording the local-only runtime decision, the source/runtime split, the
  permission layering, and the guardrail caveat.
- No new manifest, no Open Factory Spec conformance, no runners, webhooks, automations, or
  cloud workers. The blog Act step and model-evaluation benchmarks are follow-ups, not part
  of this change.

## Capabilities

### New Capabilities

- `agent-workshops`: the local OpenCode runtime view for the workshop agents, their model,
  skill, and permission scopes, the source-to-runtime consistency check, and the static
  validation of the existing definitions.

### Modified Capabilities

None.

## Impact

- `.agents/agents/*.md`: add `summary` and `permissions`; replace `tools` on
  `readability-checker`.
- `.opencode/agents/*.md`: new generated runtime view, committed.
- `.gitignore`: negate the global ignore for `.opencode/agents/` while keeping the rest of
  `.opencode/` ignored.
- `docs/agents.md`: document the source/runtime split, the permission layers, the
  local-only scope, and the checker.
- `docs/adr/016-agent-workshop-runtime.md`: new decision record.
- `docs/dev-notes.md`: record the PyYAML prerequisite and the generated-file tracking rule.
- `scripts/agents/`: Python generator, checker, permission evaluator, and unit tests.
- `Taskfile.yml`: `agents:sync`, `agents:check`, `agents:test`.
- `.githooks/pre-commit`: run `task agents:check` when the agent definitions change.
- `.github/workflows/agents.yml`: normal static check and unit tests, no model calls.
- `.github/workflows/rust.yml`: ignore the agent-only paths.
- No solver, CLI, API, WASM, web, benchmark, or dependency changes. PyYAML 6.0.3 is the
  only new tool dependency; the development machine has it and CI pins it.
- The evidence-path fix is a separate stacked change.
