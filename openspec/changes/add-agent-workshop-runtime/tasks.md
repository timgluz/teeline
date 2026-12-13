# Tasks

## 1. Generator, permission evaluator, checker, and task entry points

- [x] 1.1 Add `scripts/agents/model.py` with source frontmatter parsing, required-field validation, runtime-document building, skill-reference extraction in path and case-insensitive prose forms anywhere in the body, and model-policy table parsing scoped to the `## Model policy` section of `docs/agents.md`. Verify `task agents:test` passes the parser, reference, and policy-table tests.
- [x] 1.2 Add `scripts/agents/permissions.py` with the ordered last-match-wins evaluator and helpers for the three layers and the shared hard-deny block. Verify the unit tests cover allow, ask, deny, rule ordering, and a deploy command overridden by the hard-deny block.
- [x] 1.3 Add `scripts/agents/sync.py` with deterministic hand-emitted frontmatter, the generated-file header, and a `--check` mode that writes to a temporary directory and diffs. Verify the tests cover body preservation, summary-to-description mapping, color omission, generated-header presence, and stale detection.
- [x] 1.4 Add `scripts/agents/check.py` with the checks from `design.md` and a source-only `--agent <name>` mode. Verify the tests cover a stale runtime view, an ignored runtime file, an unknown model, a missing skill, a missing docs entry, a denied skill, a prose skill reference, an environment-provided `openspec-*` skill, a misplaced hard-deny rule, the `* *` baseline, a role deny after an allow, an implementor benchmark deny, a reviewer `graphify update` deny, a GitHub MCP read allow, a GitHub MCP write deny, the `execute` Code Mode deny, a Runtime-section table ignored by the membership parser, and a bad role decision.
- [x] 1.5 Add `agents:sync`, `agents:check`, and `agents:test` to `Taskfile.yml`, passing `{{.CLI_ARGS}}` through and defining the test command as `python3 -m unittest discover -s scripts/agents/tests -t scripts/agents`; add `scripts/agents/tests/__init__.py` so the package is discoverable. Verify `task --list` shows all three and `task agents:test` passes.

## 2. Repo tracking and source frontmatter

- [x] 2.1 Add the `.gitignore` negation for `.opencode/agents/` while keeping the rest of `.opencode/` ignored. Verify `git check-ignore -v .opencode/agents/example.md` reports not ignored and `git check-ignore -v .opencode/plugins/graphify.js` still reports ignored.
- [x] 2.2 Add `summary` and `permissions` to the research agents: `algorithm-scout`, `algorithm-prototyper`, `algorithm-evidence-verifier`, `algorithm-reviewer`, `algorithm-education-reviewer`, `algorithm-adjudicator`, `algorithm-plan-writer`. Establish the `* *` deny baseline with the read, discovery, web, question, and external-directory re-allows, `shell * ask`, the role allows and role denies, and the hard-deny block from `design.md` here, including the MCP and `execute` Code Mode denies, then reuse the same block in the later groups. Include the `/tmp` scratch allow for the prototyper and verifier, the web tools for the research roles, the read-only `graphify` commands, `algorithm-research`, and `explainer-workflow` for the education reviewer. The plan writer gets only `algorithm-research` and edits only `docs/research-notes/plans/**` and `docs/algorithm-candidates.md`. Verify each with `python3 scripts/agents/check.py --agent <name>`.
- [x] 2.3 Add `summary` and `permissions` to the explainer agents: `explainer-brainstormer`, `explainer-planner`, `explainer-plan-reviewer`, `explainer-implementor`, `explainer-build-reviewer`, `explainer-learner-reviewer`, `explainer-retrospective`. Include the plan-reviewer scratch path, `openspec validate`, `gh pr *`, the browser MCP and `task web:dev` allow for the learner and build reviewers, the read-only `graphify` commands, `explainer-workflow` for the plan and build reviewers, no skills for the learner reviewer, `ocr` for the implementor, and the retrospective's `ask` edit on `.agents/agents/**` with `task agents:sync` and `gh pr *`/`gh issue *`. Verify each with `python3 scripts/agents/check.py --agent <name>`.
- [x] 2.4 Add `summary` and `permissions` to the software-development agents: `sd-planner`, `sd-plan-reviewer`, `sd-implementor`, `sd-benchmarker`, `sd-build-reviewer`, `sd-adversarial-reviewer`, `sd-publisher`. Include `benchmark-solver` for `sd-planner`, the read-only `graphify` commands for `sd-plan-reviewer`, the broad repo edit minus `.agents/**` and `.opencode/**` for `sd-implementor`, its role-deny `task bench:*`, `ocr` and `graphify update`, the benchmarker's `curl` and `task bench:*`, and the publisher's dry-run allow, non-dry-run ask, benchmark deny, `.agents/agents/**` ask edit, `task agents:sync`, and `gh pr *`/`gh issue *`. Verify each with `python3 scripts/agents/check.py --agent <name>`.
- [x] 2.5 Add `summary` and `permissions` to `blog-brainstormer`, `blog-writer`, `blog-editor`, and `readability-checker`; replace `readability-checker`'s legacy `tools` field with `permissions` that deny edit, allow `python3` and `pip install`, and deny skills and subagents. Verify each with `python3 scripts/agents/check.py --agent <name>`.
- [x] 2.6 Run the source-only check for every agent and fix any remaining findings. Verify `for f in .agents/agents/*.md; do python3 scripts/agents/check.py --agent "$(basename "$f" .md)" || exit 1; done` exits zero.

## 3. Runtime view

- [x] 3.1 Run `task agents:sync` and commit `.opencode/agents/*.md`. Verify there is one runtime file per source agent and every file declares `mode: subagent`, the source model, the concise summary, and the generated-file header.
- [x] 3.2 Run `task agents:check` and fix the runtime, model, docs-membership, skill, permission-layer, hard-deny, and tracked-file findings it reports. Verify it exits zero.
- [x] 3.3 Confirm every generated prompt body matches its source body. Verify with the checker's body comparison and a `diff` on a sample agent.

## 4. Documentation and ADR

- [x] 4.1 Add the runtime section to `docs/agents.md` describing the source/runtime split, `task agents:sync`, `task agents:check`, the subagent-only rule, the three permission layers, the shared hard-deny block, the review browser and graph tools, the local-only scope, and the guardrail caveat. Verify `markdownlint docs/agents.md` and `task agents:check` pass.
- [x] 4.2 Add `docs/adr/016-agent-workshop-runtime.md` using the ADR template and update the index in `docs/adr/README.md`. Verify `markdownlint docs/adr/016-agent-workshop-runtime.md docs/adr/README.md` and the four required ADR sections.
- [x] 4.3 Add the PyYAML prerequisite, the pinned CI version, the generated-file tracking rule, and the global-ignore note to `docs/dev-notes.md`. Verify `markdownlint docs/dev-notes.md` and that the note matches the hook's skip message.

## 5. Pre-commit and CI

- [x] 5.1 Add a conditional `task agents:check` block to `.githooks/pre-commit` for staged `.agents/agents/**`, `.agents/skills/**`, `docs/agents.md`, `.opencode/agents/**`, `scripts/agents/**`, `Taskfile.yml`, and `.gitignore` changes, using the existing `fail_notice` and `skip_notice` patterns with a PyYAML-specific skip message. After the check, fail when `git diff --quiet -- .opencode/agents/` reports a difference, with the hint `git add .opencode/agents`. Verify with a staged source edit and an unstaged runtime file that the hook fails, then stage the runtime file and verify it passes; verify an unrelated staged file does not run the check.
- [x] 5.2 Add `.github/workflows/agents.yml` as a normal workflow with the same path filters plus `.github/workflows/agents.yml`, `jdx/mise-action@v5.5.0`, `actions/setup-python`, `pip install pyyaml==6.0.3`, `task agents:check`, and `task agents:test`. Verify `yamllint .github/workflows/agents.yml` and run both task commands locally.
- [x] 5.3 Confirm `.agents/**` is already in the `paths-ignore` lists in `.github/workflows/rust.yml`, then add `.opencode/**` and `scripts/agents/**`. Verify `yamllint .github/workflows/rust.yml` and that an agent-only PR would skip the Rust job.

## 6. Integration verification

- [x] 6.1 Run `task agents:check`, `task agents:test`, `markdownlint` on the touched Markdown, and `yamllint` on the workflows. Verify all pass.
- [x] 6.2 Verify in a real OpenCode session that the 25 workshop agents appear as subagents and one of them runs on its configured model; `algorithm-reviewer` cannot edit, can use a read-only GitHub MCP tool, cannot use a GitHub MCP write, cannot run `graphify update`, and cannot use `execute` (Code Mode); `explainer-learner-reviewer` can use the browser tools and the local web dev server; `sd-planner` can write an OpenSpec artifact; `sd-implementor` can edit source but not `.agents/` and cannot run `task bench:tierA`; `sd-benchmarker` cannot publish; `sd-publisher` can dry-run the publish, is asked for the real upload, and cannot benchmark. Record the session result in the PR.
- [x] 6.3 Confirm the change touches no solver, CLI, API, WASM, web, benchmark, or dependency files. Verify with `git diff --name-only master...HEAD` against the affected paths in `proposal.md`.

## Workflow follow-up

- Archive the change after the project review requirements are satisfied.
- Create the stacked change for the evidence-path fix: the R2 `INDEX.md` durable record, the upload owner, and the `algorithm-research` Phase 3 and Phase 6 updates.
- Consider a separate change for the blog Act step and `docs/blog-lessons.md`.
- Consider a separate change for the Grok trial log and the OpenRouter migration benchmark.
- Revisit the external factory format only if Teeline becomes a multi-repo or multi-person project.
