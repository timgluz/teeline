# Tasks

## 1. Source agent, docs row, and runtime view

- [x] 1.1 Add `.agents/agents/blog-researcher.md` with `name: blog-researcher`, a one-line `summary`, `model: openrouter/openai/gpt-6.3-astra`, role-only permissions (`webfetch` and `websearch`, read-only git, read-only `graphify query/path/explain`, then shell denies for `npx`, `npm`, `curl`, `wget`, and `pip`; no edit, skills, or subagents), and the claim-ledger body from `design.md`. Add the blog table row, the flow line with `→`, and the model policy uses (`GPT-6.3 Astra` for blog source research, `Gemini Carbon` for blog editorial review; the Explore row stays scouting and brainstorming) to `docs/agents.md` in the same commit. Run `task agents:sync`; stage the generated runtime file. Verify `task agents:check` passes and `blog-researcher` appears in `.opencode/agents/`.
- [x] 1.2 Add the conditional trigger and the "conditional depth" PDCA item to `docs/agents.md`: external context or a "Needs research" list triggers the researcher; repository-native angles skip it. Verify the docs name both the trigger and the skip case.

## 2. Blog prompts and editor web scope

- [x] 2.1 Update `.agents/agents/blog-brainstormer.md` with "External claims needed: none / list" in its output and the new handoff line to the main session. Verify the output field and the handoff are present; run `task agents:sync`.
- [x] 2.2 Update `.agents/agents/blog-writer.md` to use the brief, keep repository evidence primary, avoid external claims from model memory, respect confidence and paywall status, use an inline link plus a References list, return a "Needs research" list, and report external claims by claim ID as "from the brief, not verified by the writer". Keep it web-free. Verify the prompt additions and `task agents:check`.
- [x] 2.3 Update `.agents/agents/blog-editor.md` to verify external claims against the ledger and cited URLs, use `webfetch` only for cited URLs, never `websearch`, check that repository evidence stays primary, report supported/stale/unsupported/contradicted/overstated statuses, and never edit. Set `model: google/gemini-4-carbon`, add the `webfetch` role allow, and add the `npx`, `npm`, `curl`, `wget`, and `pip` role denies. Run `task agents:sync`; verify `task agents:check` and the editor's representative decisions.

## 3. Checker, invariant, and tests

- [x] 3.1 Add `blog-researcher` to `READ_ONLY_AGENTS` and add the representative decisions in `scripts/agents/check.py`: researcher web allow and edit, `npx`, `npm`, `curl`, `wget`, `pip`, skill, and subagent deny; writer and brainstormer web deny; editor `webfetch` allow, `websearch` deny, and the shell denies. Add the invariant that no `blog-*` agent except `blog-researcher` allows `websearch`. Verify `task agents:test` covers the new cases.
- [x] 3.2 Run `task agents:check -- --agent blog-researcher` and the full `task agents:check`; fix the docs, model, skill, permission, and tracked-file findings. Verify both pass.
- [ ] 3.3 Run `graphify update .` after the checker change and either include the refreshed graph output or record why the graph is unchanged.

## 4. Web scope, Runtime paragraph, and ADR

- [x] 4.1 Add `openspec/changes/add-blog-researcher/specs/agent-workshops/spec.md` with the MODIFIED "Web and external-directory tools are role-scoped" requirement: `blog-researcher` gets search and fetch, `blog-editor` gets fetch only. Verify the delta matches the main requirement after #914 is archived and `openspec validate "add-blog-researcher" --strict` passes.
- [x] 4.2 Update the Runtime paragraph in `docs/agents.md` and the web-scope sentence in `docs/adr/016-agent-workshop-runtime.md` to name `blog-researcher` and `blog-editor`. Verify `markdownlint docs/agents.md docs/adr/016-agent-workshop-runtime.md` passes.

## 5. Integration verification

- [ ] 5.1 Run `task agents:check`, `task agents:test`, `markdownlint` on the touched Markdown, and `openspec validate "add-blog-researcher" --strict`. Verify all pass after #914 is archived.
- [ ] 5.2 Run the blog flow on a repository-native POPMUSIC benchmark angle and an external literature or history angle. Verify the researcher is skipped for the first and runs for the second; the writer stays web-free; the editor verifies the external claims against the ledger; the ledger is in the PR body. Discard the dry-run drafts or keep them on a scratch branch, and record the sample ledger in the PR.
- [x] 5.3 Confirm the change touches no solver, CLI, API, WASM, web, benchmark, or dependency files. Verify with `git diff --name-only master...HEAD`.

## Workflow follow-up

- Archive #914 before this branch's MODIFIED `agent-workshops` delta can validate.
- Open the implementation PR with `--base master`.
- Ask `ocr` and `sd-build-reviewer` for the PR review.
- Archive this change after the project review requirements are satisfied.
- Consider the blog Act step and `docs/blog-lessons.md` as a separate change.
