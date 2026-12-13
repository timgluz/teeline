# ADR-016: Local OpenCode agent workshop runtime

## Status

Proposed

## Context

The four agent workshops live in `.agents/agents/` and `docs/agents.md`. Their flows, model
policy, and PDCA rules are documented, but OpenCode discovers agents only in `.opencode/agents/`
and `~/.config/opencode/agents/`. The workshop roles are therefore not selectable, and the
prompt-only review boundaries are not enforced. An external factory specification would add
runners, webhooks, and cloud workers the project does not need.

## Decision

1. `.agents/agents/<name>.md` remains the single editable source. It gains `summary` and
   `permissions`.
2. `task agents:sync` generates `.opencode/agents/<name>.md` with `mode: subagent`, the exact
   model, the summary as the selection description, and the permission list composed from the
   shared baseline, the source role rules, and the shared hard-deny block. The generated files
   are committed and carry a header.
3. Every workshop agent is a subagent. The main session orchestrates; a foreman agent is
   deferred.
4. The permission model has three ordered layers: a `* *` deny baseline with explicit read,
   discovery, and question re-allows plus `shell * ask`; role allows followed by role-specific
   denies; and a shared hard-deny block last. The block covers publish, deploy, `wrangler`,
   `fly`, `cf *`, `gh pr merge`, and `master` pushes. Web search and fetch are role allows for
   the research agents and `blog-researcher`; `blog-editor` gets fetch only.
   `external_directory` is a role allow only for the scratch roles.
5. All MCP tools are denied by the baseline. The learner and build reviewers are the only
   browser MCP exception; GitHub is accessed through the `gh` CLI. GitHub MCP reads and writes
   and Code Mode stay denied.
6. `task agents:check` validates the source, the runtime view, the model policy parsed from
   `docs/agents.md`, docs membership, skill scopes, permission layers, and tracked runtime
   files. It runs in pre-commit and in a static agents workflow. `task agents:test` runs the
   unit tests.
7. The workshops run locally. No runners, webhooks, automations, or cloud workers are added.
   The durable evidence-path fix is a separate stacked change.

## Alternatives considered

- **Adopt the external factory spec.** Rejected: one repository, one maintainer, one laptop;
  the spec's value is cross-repo and remote execution, and a subset would be a bespoke format
  with extra ceremony.
- **A YAML manifest.** Rejected: it would be a fourth source next to the agent files, the
  skills, and `docs/agents.md`.
- **Symlink the runtime view.** Rejected: OpenCode needs a different description, a mode, and
  translated permissions; a symlink would leak the long example blocks and cannot express the
  layers.
- **Hand-maintain `.opencode/agents/`.** Rejected: it would drift from the source and the
  policy.
- **A workshop foreman agent.** Deferred: the main session already has the context and the
  user's attention; a foreman adds a routing model before the flow is proven.
- **Automate intake with webhooks or schedules.** Rejected for now: the user starts the
  workshop locally; automations would require a remote runner.

## Consequences

- The 25 workshop roles become selectable in OpenCode with their configured models.
- Reviewers cannot edit the repository, planners can write planning artifacts only,
  implementors cannot publish, and the publisher is the only publish role.
- The generated view is committed and checked; editing `.agents/agents/` requires `task
  agents:sync`.
- The repo `.gitignore` must keep `.opencode/agents/` tracked despite the global `.opencode/`
  ignore.
- PyYAML 6.0.3 is required locally and pinned in CI; the pre-commit hook skips with a notice
  if it is missing.
- OpenCode permissions are guardrails, not a sandbox. Shell can still write files; the prompt
  and the diff review remain the final control.
- The model policy must stay in the `## Model policy` table; the checker parses it and fails
  on an unknown or mismatched ID.
- The external factory format is not adopted; revisit only if the project becomes multi-repo
  or multi-person.
