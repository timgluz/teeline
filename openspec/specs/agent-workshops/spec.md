# agent-workshops Specification

## Purpose

Defines the local OpenCode runtime view for Teeline's agent workshops, the role, skill, and
permission scopes that keep review independent, and the static checks that keep the source
definitions and the runtime view aligned.

## Requirements

### Requirement: OpenCode discovers every workshop agent

The system SHALL expose every source agent in `.agents/agents/` as an OpenCode subagent
with the same name. The runtime entry SHALL set `mode: subagent`, use the source agent's
exact model, and use a concise `summary` as its selection description.

#### Scenario: Session lists the workshop agents

- **WHEN** a user starts an OpenCode session in the repository
- **THEN** the workshop agents from `.agents/agents/` appear as selectable subagents

#### Scenario: Launched with the configured model

- **WHEN** a user launches `algorithm-scout`
- **THEN** the subagent runs with the model in its source frontmatter

#### Scenario: Runtime entry is a subagent

- **WHEN** a workshop agent's runtime entry is inspected
- **THEN** it declares `mode: subagent`

#### Scenario: Prompt body is preserved

- **WHEN** a source agent is generated into the runtime view
- **THEN** the generated prompt body is identical to the source body

### Requirement: The runtime view is generated and tracked

The system SHALL generate `.opencode/agents/<name>.md` from `.agents/agents/<name>.md`
without a second manifest or a hand-edited runtime file. The generated files SHALL be
tracked by git. `task agents:sync` SHALL regenerate the view, and `task agents:check` SHALL
fail when the view is stale or ignored.

#### Scenario: Sync after a source edit

- **WHEN** a source agent's model or prompt changes and `task agents:sync` runs
- **THEN** the runtime view changes to match the source

#### Scenario: Stale runtime view fails

- **WHEN** a source agent changes without `task agents:sync`
- **THEN** `task agents:check` fails and names the stale runtime file

#### Scenario: Ignored runtime view fails

- **WHEN** a generated runtime file is ignored by git
- **THEN** `task agents:check` fails and names the ignored file

#### Scenario: Current runtime view passes

- **WHEN** the committed runtime view matches the generator output and is tracked
- **THEN** the runtime check passes

### Requirement: Review roles cannot edit the repository or write through MCP

The runtime view SHALL deny repository `edit` to reviewers, brainstormers, scouts,
adjudicators, evidence verifiers, plan reviewers, build reviewers, learner reviewers,
adversarial reviewers, and the readability checker. The evidence verifier MAY edit only
`/tmp/opencode/research/*/verify/*` scratch, and plan reviewers MAY edit only
`/tmp/opencode/reviews/*` scratch. A review role SHALL NOT write through an MCP tool.

#### Scenario: Reviewer cannot edit

- **WHEN** `algorithm-reviewer` attempts an edit under `src/`
- **THEN** the configured permission decision is deny

#### Scenario: Verifier scratch is allowed

- **WHEN** `algorithm-evidence-verifier` writes under
  `/tmp/opencode/research/<algorithm>/verify/`
- **THEN** the configured permission decision is allow, and an edit under `src/` is deny

#### Scenario: Plan reviewer scratch is allowed

- **WHEN** `sd-plan-reviewer` writes a review body under `/tmp/opencode/reviews/`
- **THEN** the configured permission decision is allow, and an edit under `src/` is deny

#### Scenario: Readability checker cannot edit

- **WHEN** `readability-checker` attempts any edit
- **THEN** the configured permission decision is deny

### Requirement: Review roles can reach the tools their job needs

The runtime view SHALL allow the read, browser, graph, and validation tools each review role
needs. The learner and build reviewers MAY use browser MCP tools and the local web dev
server. Code-exploring agents MAY run the read-only `graphify query`, `graphify path`, and
`graphify explain` commands. Reviewers MAY run `openspec validate`, tests, and `gh pr
comment`.

#### Scenario: Learner reviewer uses the browser

- **WHEN** `explainer-learner-reviewer` uses a browser MCP tool and starts the local web dev
  server
- **THEN** both configured permission decisions are allow

#### Scenario: Build reviewer runs the gates

- **WHEN** `explainer-build-reviewer` runs the web test and build gates
- **THEN** the configured permission decisions are allow

#### Scenario: Code-exploring agent runs graphify

- **WHEN** a research or software-development agent runs `graphify query`, `graphify path`,
  or `graphify explain`
- **THEN** the configured permission decision is allow

#### Scenario: Reviewer cannot rewrite the graph

- **WHEN** `algorithm-reviewer` runs `graphify update .`
- **THEN** the configured permission decision is deny

#### Scenario: Plan reviewer posts a body file

- **WHEN** `sd-plan-reviewer` writes a scratch review body and posts it with `gh pr comment`
- **THEN** both configured permission decisions are allow

### Requirement: MCP tools are denied by default

The baseline SHALL deny every action and resource, then re-allow the read, discovery, and
question actions. All MCP tools SHALL be denied. The learner and build reviewers MAY use
browser MCP tools. GitHub SHALL be accessed through the `gh` CLI; GitHub MCP reads and writes
and `execute` SHALL remain denied.

#### Scenario: GitHub MCP read is denied

- **WHEN** `algorithm-reviewer` uses a read-only GitHub MCP tool
- **THEN** the baseline deny makes the decision deny

#### Scenario: GitHub MCP write is denied

- **WHEN** `algorithm-reviewer` invokes a GitHub MCP write action
- **THEN** the baseline deny makes the decision deny

#### Scenario: Learner browser tool is allowed

- **WHEN** `explainer-learner-reviewer` uses a browser MCP tool
- **THEN** the configured permission decision is allow

#### Scenario: Other MCP tool is denied

- **WHEN** an agent other than the learner or build reviewers uses a non-browser MCP tool
- **THEN** the configured permission decision is deny

#### Scenario: Code Mode execute is denied

- **WHEN** any workshop agent invokes `execute`
- **THEN** the baseline deny makes the decision deny

### Requirement: Web and external-directory tools are role-scoped

The baseline SHALL deny `webfetch` and `websearch` and re-allow both for `algorithm-scout`,
`algorithm-prototyper`, `algorithm-reviewer`, `algorithm-education-reviewer`, and
`blog-researcher`. It SHALL re-allow `webfetch` only for `blog-editor`. It SHALL deny
`external_directory` and re-allow it only for the scratch roles: `algorithm-prototyper`,
`algorithm-evidence-verifier`, `explainer-plan-reviewer`, and `sd-plan-reviewer`.

#### Scenario: Research agent searches the web

- **WHEN** `algorithm-scout` uses `websearch`
- **THEN** the configured permission decision is allow

#### Scenario: Blog researcher searches the web

- **WHEN** `blog-researcher` uses `websearch`
- **THEN** the configured permission decision is allow

#### Scenario: Blog researcher fetches a page

- **WHEN** `blog-researcher` uses `webfetch`
- **THEN** the configured permission decision is allow

#### Scenario: Blog editor fetches a cited page

- **WHEN** `blog-editor` uses `webfetch`
- **THEN** the configured permission decision is allow

#### Scenario: Blog editor tries web search

- **WHEN** `blog-editor` uses `websearch`
- **THEN** the configured permission decision is deny

#### Scenario: Blog writer searches the web

- **WHEN** `blog-writer` uses `websearch`
- **THEN** the configured permission decision is deny

#### Scenario: Blog brainstormer searches the web

- **WHEN** `blog-brainstormer` uses `websearch`
- **THEN** the configured permission decision is deny

#### Scenario: Scratch role uses an external directory

- **WHEN** `algorithm-prototyper` uses `external_directory` for
  `/tmp/opencode/research`
- **THEN** the configured permission decision is allow

#### Scenario: Non-scratch role uses an external directory

- **WHEN** `algorithm-reviewer` uses `external_directory`
- **THEN** the configured permission decision is deny

### Requirement: Producers edit only their owned paths

Planners SHALL edit planning artifacts only. The plan writer MAY edit
`docs/research-notes/plans/**` and `docs/algorithm-candidates.md`. Implementors SHALL edit
their owned repository paths and SHALL NOT edit `.agents/` or `.opencode/`. Benchmarkers
SHALL edit `bench/solvers.json` at file level only; the prompt limits the change to
determinism fields. The publisher and retrospective MAY edit `.agents/agents/**` only with
an `ask` decision.

#### Scenario: Planner cannot edit source

- **WHEN** `sd-planner` attempts an edit under `src/`
- **THEN** the configured permission decision is deny

#### Scenario: Planner can write the plan

- **WHEN** `sd-planner` writes under `openspec/changes/<change>/`
- **THEN** the configured permission decision is allow

#### Scenario: Plan writer can update the candidate row

- **WHEN** `algorithm-plan-writer` writes under `docs/research-notes/plans/` or writes
  `docs/algorithm-candidates.md`
- **THEN** the configured permission decision is allow

#### Scenario: Implementor edits an owned path

- **WHEN** `sd-implementor` edits a file under `src/`, `tests/`, `benches/`, or `scripts/`
- **THEN** the configured permission decision is allow

#### Scenario: Implementor cannot edit the agent definitions

- **WHEN** `sd-implementor` attempts an edit under `.agents/` or `.opencode/`
- **THEN** the configured permission decision is deny

#### Scenario: Benchmarker edits the solver metadata file

- **WHEN** `sd-benchmarker` edits `bench/solvers.json`
- **THEN** the configured permission decision is allow, and the prompt limits the change to
  the determinism fields

#### Scenario: Publisher and retrospective edit an agent instruction

- **WHEN** `sd-publisher` or `explainer-retrospective` edits `.agents/agents/**` and runs
  `task agents:sync`
- **THEN** the edit decision is ask and the sync command decision is allow

### Requirement: Publish is exclusive to the publisher

Benchmarkers and implementors SHALL be denied publish. Implementors and the publisher SHALL
be denied the benchmark commands. The publisher SHALL be the only role allowed to publish;
the benchmarker SHALL be the only role allowed to run benchmark measurements. Every
workshop agent SHALL be denied `subagent`. The publisher's dry run SHALL be `allow`; a
non-dry-run publish SHALL be `ask`.

#### Scenario: Implementor cannot publish

- **WHEN** `sd-implementor` runs `scripts/publish-benchmarks.sh`
- **THEN** the configured permission decision is deny

#### Scenario: Benchmarker cannot publish

- **WHEN** `sd-benchmarker` runs `scripts/publish-benchmarks.sh`
- **THEN** the configured permission decision is deny

#### Scenario: Implementor cannot benchmark

- **WHEN** `sd-implementor` runs `task bench:tierA`
- **THEN** the configured permission decision is deny

#### Scenario: Benchmarker can benchmark

- **WHEN** `sd-benchmarker` runs `task bench:tierA`
- **THEN** the configured permission decision is allow

#### Scenario: Publisher controls the upload

- **WHEN** `sd-publisher` runs the publish dry run or the non-dry-run publish
- **THEN** the dry run is allow and the non-dry-run command is ask

#### Scenario: Publisher cannot benchmark

- **WHEN** `sd-publisher` runs a benchmark or the benchmark matrix
- **THEN** the configured permission decision is deny

#### Scenario: Child agent cannot launch a subagent

- **WHEN** any workshop agent attempts to launch another subagent
- **THEN** the configured permission decision is deny

### Requirement: Permission rules use three layers and a shared hard-deny block

Every agent SHALL use three ordered permission layers: a `* *` deny baseline with explicit
read, discovery, and question re-allows plus `shell * ask`; the role's allows followed by
role-specific denies; and a shared hard-deny block last. The block SHALL cover publish,
deploy, `wrangler`, `fly`, `cf *`, `gh pr merge`, and pushes to `master` and `master`
refspecs. The baseline SHALL deny every MCP tool and `execute`. The checker SHALL verify the
order.

#### Scenario: Unlisted shell command asks

- **WHEN** an agent runs a shell command outside its allow list
- **THEN** the configured permission decision is ask

#### Scenario: Deploy is denied after a broad allow

- **WHEN** `sd-implementor` runs `task web:deploy:release` after a broad `task` allow
- **THEN** the shared hard-deny block makes the decision deny

#### Scenario: Role deny wins over its own allow

- **WHEN** `sd-implementor` runs `task bench:tierA` after its `task *` allow
- **THEN** the role-specific deny makes the decision deny

#### Scenario: MCP write is denied

- **WHEN** any workshop agent invokes a GitHub MCP write action
- **THEN** the baseline deny makes the decision deny

#### Scenario: Code Mode execute is denied

- **WHEN** any workshop agent invokes `execute`
- **THEN** the baseline deny makes the decision deny

#### Scenario: Checker verifies the layer order

- **WHEN** `task agents:check` inspects an agent whose hard-deny block is not last
- **THEN** the check fails and names the agent and the misplaced rule

### Requirement: Skill scopes match the agent's references

The runtime view SHALL allow each agent only the skills named anywhere in its body.
Environment-provided `openspec-*` skills SHALL be permitted without a tracked directory.
Global skills SHALL be denied to workshop agents. The learner reviewer SHALL get no skills.
The checker SHALL detect `.agents/skills/<id>/SKILL.md` paths and case-insensitive "the
`<id>` skill" prose anywhere in the body.

#### Scenario: Education reviewer gets both workflow skills

- **WHEN** `algorithm-education-reviewer` loads `algorithm-research` and
  `explainer-workflow`
- **THEN** both configured permission decisions are allow

#### Scenario: Planner gets the benchmark skill when needed

- **WHEN** `sd-planner` loads `openspec-propose` and `benchmark-solver`
- **THEN** both configured permission decisions are allow

#### Scenario: Plan writer stays out of OpenSpec

- **WHEN** `algorithm-plan-writer` attempts to load `openspec-propose`
- **THEN** the configured permission decision is deny

#### Scenario: Implementor and publisher skill scopes

- **WHEN** `sd-implementor` loads `openspec-apply-change` and `benchmark-solver`, and
  `sd-publisher` loads `benchmark-solver` and `openspec-archive-change`
- **THEN** all four configured permission decisions are allow

#### Scenario: Learner reviewer gets no skills

- **WHEN** `explainer-learner-reviewer` attempts to load any skill
- **THEN** the configured permission decision is deny

#### Scenario: Prose skill reference is detected

- **WHEN** an agent body says "the `openspec-propose` skill" instead of naming a path
- **THEN** the checker treats it as a skill reference

#### Scenario: Environment-provided OpenSpec skill passes

- **WHEN** an agent references an `openspec-*` skill that is permitted but untracked
- **THEN** the check passes without requiring a tracked directory

#### Scenario: Global skill is denied

- **WHEN** a workshop agent attempts to load a global skill such as `antislop`
- **THEN** the configured permission decision is deny, and `ocr` remains a shell CLI

#### Scenario: Missing skill allow fails the check

- **WHEN** an agent's body names a skill but its permissions deny that skill
- **THEN** `task agents:check` fails and names the agent and skill

### Requirement: Model policy is consistent

Every agent's model SHALL be an exact OpenCode ID listed in the model policy table in
`docs/agents.md`. The source frontmatter, the generated runtime view, and the workshop table
SHALL agree. The checker SHALL fail on an unknown ID or a mismatch. The display alias map
SHALL accept both the current Anthropic IDs and the migration OpenRouter IDs.

#### Scenario: Changed model without sync fails

- **WHEN** a source agent's model changes but the runtime view is not regenerated
- **THEN** `task agents:check` fails

#### Scenario: Unknown model ID fails

- **WHEN** an agent names a model ID outside the model policy table
- **THEN** `task agents:check` fails and names the agent and ID

#### Scenario: Docs table lists every agent once

- **WHEN** `docs/agents.md` is checked
- **THEN** every source agent appears in exactly one workshop table and no unknown agent
  name appears

#### Scenario: Migration alias is accepted

- **WHEN** the model policy table lists the OpenRouter Anthropic ID for the migration
- **THEN** the display alias map accepts it for the same role family

#### Scenario: Valid policy passes

- **WHEN** every agent model is in the policy and the runtime view is current
- **THEN** the model check passes

### Requirement: The static check reads the existing definitions

`task agents:check` SHALL read `.agents/agents/`, `.agents/skills/`, `docs/agents.md`, and
`.opencode/agents/`. It SHALL validate required frontmatter, unique names, model IDs, docs
membership, skill references, permission layers, and a small explicit set of role
invariants. The model policy parse SHALL be scoped to `## Model policy`, and the membership
parse to the four workshop sections. It SHALL accept `--agent <name>` and SHALL make no
network calls or model launches.

#### Scenario: Missing skill fails

- **WHEN** an agent references a skill that does not exist
- **THEN** the check fails and names the missing skill path

#### Scenario: Missing docs entry fails

- **WHEN** a source agent is absent from `docs/agents.md`
- **THEN** the check fails and names the agent

#### Scenario: Invalid frontmatter fails

- **WHEN** a source agent is missing `name`, `description`, `summary`, `model`, or
  `permissions`
- **THEN** the check fails and names the missing field

#### Scenario: One-agent check limits the run

- **WHEN** `task agents:check -- --agent algorithm-scout` runs
- **THEN** it checks that agent's source without requiring the full docs or runtime set

#### Scenario: Source role layer is composed

- **WHEN** the checker validates an agent's permissions
- **THEN** it composes the shared baseline, the source role rules, and the shared hard-deny
  block before evaluating the layers

#### Scenario: Runtime table is ignored

- **WHEN** the Runtime section of `docs/agents.md` contains a table that names agents
- **THEN** the membership check ignores it and uses only the four workshop sections

#### Scenario: Valid tree passes

- **WHEN** the source, runtime view, docs, and skills are consistent
- **THEN** `task agents:check` exits zero

#### Scenario: Check makes no network calls

- **WHEN** `task agents:check` runs with the network disabled
- **THEN** it completes without a network request

### Requirement: The workshop runtime stays local

The change SHALL NOT add runners, webhooks, automations, cloud workers, or a factory
manifest. `task agents:check` SHALL run on the local machine with no secrets and no
network. The agents workflow SHALL run the same static check and unit tests, with no model
or agent work.

#### Scenario: No external runtime files

- **WHEN** the change is applied
- **THEN** no runner, webhook, automation, or cloud-worker definition is added

#### Scenario: Check without secrets

- **WHEN** `task agents:check` runs with no secrets
- **THEN** the check completes successfully

#### Scenario: CI is a static guard

- **WHEN** the agents workflow runs
- **THEN** it executes the static check and unit tests and launches no model

#### Scenario: Workshops run in the local session

- **WHEN** a user runs a workshop
- **THEN** it uses the local OpenCode session and the existing laptop toolchain
