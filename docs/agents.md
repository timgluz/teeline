# Agents

The project defines agent instructions in `.agents/agents/` and shared skills in
`.agents/skills/`. Use the narrowest agent that matches the job.

After opening a pull request, ask `open-code-review` (`ocr`) for a review. Blog posts also get
`blog-editor`; explainers get `explainer-build-reviewer` and, after the delivery review passes,
`explainer-learner-reviewer`. Software changes get `sd-build-reviewer` and, when the change is
user-facing or cross-surface, `sd-adversarial-reviewer`.

## Model policy

The workshops use different model families for planning, implementation, and review, and keep
evidence production separate from judgement. IDs below are the exact OpenCode model references.

Claude models use the Anthropic provider first so its remaining credits are consumed before the
full OpenRouter migration. When that migration happens, change `anthropic/claude-opus-5-5` to
`openrouter/anthropic/claude-opus-5.5` and `anthropic/claude-fable-5-2` to
`openrouter/anthropic/claude-fable-5.2`. Other `openrouter/` IDs already route through
OpenRouter; the rest use their configured provider.

| Role family | Model | Used for |
| --- | --- | --- |
| Explore | `google/gemini-4-hydrogen` | Scouting and brainstorming |
| Review | `google/gemini-4-hydrogen` | Explainer plan review, SD spec and task review, educational/novelty review, and blog editorial review |
| SD design review and plan lead | `openrouter/moonshotai/kimi-k3.1-pro` | Software-development design review and final plan verdict |
| SD API review | `openrouter/openai/gpt-6.2-sol` | Conditional API and security review of software-development plans |
| Build | `deepseek/deepseek-v4-pro` | Prototypes and implementation |
| Mechanical and close | `deepseek/deepseek-flash` | Benchmark measurement, retrospectives, publication, readability metrics |
| Plan, research review, and blog | `anthropic/claude-opus-5-5` | Plan authoring, research correctness review, and blog drafting |
| Independent build and learner review | `openrouter/openai/gpt-6.3-astra` | Build review, cold learner review, and blog source research |
| Research evidence reproduction | `openrouter/openai/gpt-6.2-sol` | Independent reproduction of the decisive research rows, provenance, and determinism claims |
| Adversarial review | `openrouter/qwen/qwen4-max` | Outside-in failure discovery on cross-surface changes |
| Adjudicate | `anthropic/claude-fable-5-2` | Research deadlocks only |

Evidence reproduction uses GPT-6.2 Sol rather than Astra because it is a mechanical
command-replay role, and Astra's higher output price is reserved for build, learner, and blog
review.

Software-development plan review is split by artifact. Gemini Hydrogen reviews the proposal
and spec delta and the task order; Kimi K3.1 Pro reviews the design and leads the final
verdict; GPT-6.2 Sol runs the conditional API and security review. Carbon is retired from the
workshop roles on cost grounds. Hydrogen also covers exploration, so the design reviewer and
the lead keep a separate family to keep planning and plan review independent.

Adversarial review uses Qwen4 Max: a 1M-token context and stronger agentic benchmark results
than the retired Grok 4.7 trial, at a lower input and output price. It runs only on user-facing
or cross-surface changes. Fable is not a routine reviewer.

## Runtime

`.agents/agents/` is the source for every workshop agent. OpenCode reads the generated view in
`.opencode/agents/`; run `task agents:sync` after editing a source agent. `task agents:check`
fails when the generated view is stale, missing, extra, or ignored by git. The generated files
carry a header and are not edited by hand.

Every workshop agent is a subagent. The main session orchestrates and the agents cannot launch
other subagents. Each source frontmatter carries a `summary` and role-specific `permissions`.
The generator composes the runtime list from the shared baseline, the source role rules, and the
shared hard-deny block.

The baseline is a `* *` deny with explicit read, discovery, and question re-allows plus `shell *
ask`. `edit`, `skill`, `subagent`, every MCP tool, and `execute` stay denied. The role layer is
the source allows followed by its role-specific denies. The shared hard-deny block covers
publish, deploy, `wrangler`, `fly`, `cf *`, `gh pr merge`, and pushes to `master`.

Web search and fetch are role allows for the research agents (`algorithm-scout`,
`algorithm-prototyper`, `algorithm-reviewer`, and `algorithm-education-reviewer`) and
`blog-researcher`; `blog-editor` gets fetch only. The blog writer and brainstormer have no web.
`external_directory` is a role allow only for the scratch roles (`algorithm-prototyper`,
`algorithm-evidence-verifier`, `explainer-plan-reviewer`, and `sd-plan-reviewer`). The blog
writer has no web search; it validates with the exact `npx prettier`, `npx tsc`, `npx vitest`,
and `npm run build:check` commands.

The browser MCP tools are available to the learner and build reviewers. All other MCP tools are
denied; GitHub is accessed through the `gh` CLI. Code-exploring roles get the read-only
`graphify query`, `path`, and `explain` commands; `graphify update` stays with the implementors.

The workshops run locally. The change adds no runners, webhooks, automations, or cloud workers;
the agents workflow is a static check and the tests. OpenCode permissions are guardrails, not a
sandbox: shell can still write files, so the prompt and the diff review remain the final
control.

## PDCA rules shared by the workshops

- **No self-verification.** The role that produces evidence does not judge it. The evidence
  verifier reproduces; the reviewer judges. The benchmarker measures; the build reviewer
  judges.
- **Crash findings are visible and tracked.** A panic, crash, abort, data-loss, or
  memory-safety finding is never a quiet low-severity note. Report it prominently. If it is
  pre-existing or outside the current change, open or request a GitHub issue with the exact
  reproduction before the review closes.
- **Finding closure.** Every Check finding gets a disposition: `fixed`, `accepted-risk`, or
  `out-of-scope`, with a reason. The reviewer that raised a finding confirms its own blocking
  findings are closed. The build reviewer coordinates the delivery gate but cannot close
  another reviewer's finding. The plan lead coordinates the plan-review gate but cannot close
  a specialist's finding.
- **Re-checks preserve independence.** A localized fix gets a targeted re-check by the same
  reviewer. A material explainer storyboard or objective change gets a new cold pass in a fresh
  session. A material change to a public attack surface gets a fresh adversarial pass.
- **Act feeds the next Plan.** `explainer-brainstormer` and `explainer-planner` read
  `docs/web-explainers/lessons.md`. `sd-planner` reads `docs/development-lessons.md`. The
  retrospective and publisher write those files, open follow-ups, and update the checklist or
  agent instruction that should prevent a repeated failure.
- **Conditional depth.** Evidence verification is always-on for research. Learner review runs
  after a build review passes. Adversarial review runs only for user-facing or cross-surface
  changes. Blog research runs only when the chosen angle needs an external claim that is not in
  the brainstormer's evidence list; repository-native posts skip it.

## Blog posts

| Agent | Model | Role |
| --- | --- | --- |
| `blog-brainstormer` | Gemini Hydrogen | Generate 5–7 post angles with outlines, readers, evidence, and external-claims needs |
| `blog-researcher` | GPT-6.3 Astra | Ground a chosen angle in cited sources; return a claim ledger, not prose |
| `blog-writer` | Opus 5.5 | Draft or rewrite a post, use a research brief, stay repository-first, validate the build |
| `blog-editor` | Gemini Hydrogen | Independent editorial review; fact-checks repository and external claims; no edits |
| `readability-checker` | DeepSeek Flash | Quantitative readability metrics only |

Flow: `blog-brainstormer` → pick an angle → `blog-researcher` when external claims are needed →
`blog-writer` → `blog-editor`. Repository-native angles skip the researcher. The prose rules
are in [`docs/writing-style.md`](writing-style.md).

## Explainers

| Agent | Model | Phase | Role |
| --- | --- | --- | --- |
| `explainer-brainstormer` | Gemini Hydrogen | Plan | Reads prior lessons; returns 2–4 concepts with learning objective, aha, storyboard, fixture, interaction, risks |
| `explainer-planner` | Opus 5.5 | Plan | Reads prior lessons; produces the OpenSpec change and the explainer checklist |
| `explainer-plan-reviewer` | Gemini Hydrogen | Check | Validates the plan, checks it against the explainer checklist, and posts findings on the plan PR |
| `explainer-implementor` | DeepSeek V4 Pro | Do | `openspec-apply-change` plus the built explainer |
| `explainer-build-reviewer` | GPT-6.3 Astra | Check | Delivery review: tests, a11y, reduced motion, responsive, registration, honest stats |
| `explainer-learner-reviewer` | GPT-6.3 Astra | Check | Fresh-session cold learner walkthrough after build review passes; targeted or fresh re-check |
| `explainer-retrospective` | DeepSeek Flash | Act | Records lessons, updates the checklist when warranted, and opens the record PR |

Flow: `explainer-brainstormer` → `explainer-planner` (OpenSpec propose) → plan PR + Gemini
Hydrogen review → approve → `explainer-implementor` → `explainer-build-reviewer` →
`explainer-learner-reviewer` → findings closed → merge → `explainer-retrospective` and its
record PR.

The learner reviewer is a proxy for a first-time visitor, not a substitute for real user
research. Its cold read happens in a fresh session before it reads the design intent.

The shared checklist is
[`.agents/skills/explainer-workflow/SKILL.md`](../.agents/skills/explainer-workflow/SKILL.md).
Durable lessons live in [`docs/web-explainers/lessons.md`](web-explainers/lessons.md).

## Algorithm research

| Agent | Model | Phase | Role |
| --- | --- | --- | --- |
| `algorithm-scout` | Gemini Hydrogen | Plan | Question, acceptance bar, options, expected quality/complexity |
| `algorithm-prototyper` | DeepSeek V4 Pro | Do | Cheapest end-to-end prototype plus the measured comparison |
| `algorithm-evidence-verifier` | GPT-6.2 Sol | Check | Independently reproduces the decisive rows, provenance, and determinism claims |
| `algorithm-reviewer` | Opus 5.5 | Check | Independent correctness, fairness, repo-fit, and cost review after the reproduction report |
| `algorithm-education-reviewer` | Gemini Hydrogen | Check | Educational value, explainer potential, and novelty/value-add review; advisory |
| `algorithm-adjudicator` | Fable 5.2 | Act | Final decision when there is no majority |
| `algorithm-plan-writer` | Opus 5.5 | Act | Implementation plan for the software-development workshop |

Flow: `algorithm-scout` → `algorithm-prototyper` → `algorithm-evidence-verifier` →
`algorithm-reviewer` → `algorithm-education-reviewer` → majority verdict (Fable only on
deadlock) → research note plus the candidate row update → on accept,
`algorithm-plan-writer` → the software-development workshop (`openspec-propose`).

The evidence verifier does not vote. A `not-reproducible` verdict blocks `accept` until the
evidence is repaired.

The education reviewer is advisory. It does not vote in the three-person majority; its
explainer and novelty verdicts are recorded in the note, and a `derivative` or `no-explainer`
finding must be addressed in the decision and can send a disagreement to the adjudicator. Its
explainer concepts are inputs to `explainer-brainstormer`; the brainstormer still owns the
final concept menu and the plan PR.

The shared workflow is
[`.agents/skills/algorithm-research/SKILL.md`](../.agents/skills/algorithm-research/SKILL.md).
The scout records a research tree in the note; each branch carries a cheapest falsifier and a
status, and a pruned branch is not reopened without new evidence. The durable notes are in
[`docs/research-notes/`](research-notes/README.md): every session leaves a per-algorithm note,
and an accepted candidate also leaves an implementation plan in
`docs/research-notes/plans/`.

## Software development

| Agent | Model | Phase | Role |
| --- | --- | --- | --- |
| `sd-planner` | Opus 5.5 | Plan | Reads prior outcomes; authors the OpenSpec proposal, specs, design, and verifiable tasks |
| `sd-spec-reviewer` | Gemini Hydrogen | Check | Reviews the proposal and spec delta: problem, non-goals, WHEN/THEN scenarios, compatibility, and acceptance criteria |
| `sd-design-reviewer` | Kimi K3.1 Pro | Check | Reviews the design against the source, architecture, one-dispatch rule, complexity, determinism, and public-surface risks |
| `sd-task-reviewer` | Gemini Hydrogen | Check | Reviews task order, files, verification commands, coverage, fixtures, page version, and benchmark gates |
| `sd-api-reviewer` | GPT-6.2 Sol | Check | Conditional API and security review: bounds, validation, schema, compatibility |
| `sd-plan-reviewer` | Kimi K3.1 Pro | Check | Lead: aggregates the specialist comments, validates the change, and posts the final plan verdict |
| `sd-implementor` | DeepSeek V4 Pro | Do | `openspec-apply-change`, code, tests, docs, benchmark metadata, and the implementation PR |
| `sd-benchmarker` | DeepSeek Flash | Check | Pre-merge preview and post-merge publish candidate; comparability, Tier A rows, provenance, determinism |
| `sd-build-reviewer` | GPT-6.3 Astra | Check | Pre-merge delivery verdict and post-merge publish gate |
| `sd-adversarial-reviewer` | Qwen4 Max | Check | Conditional outside-in attack after build review approves |
| `sd-publisher` | DeepSeek Flash | Act | Confirmed upload of reviewed rows, live verification, archive and outcome PR |

Flow: `sd-planner` → `sd-spec-reviewer` + `sd-design-reviewer` + `sd-task-reviewer` →
`sd-api-reviewer` (only when the plan touches a public surface) → `sd-plan-reviewer` (lead) →
human approval → `sd-implementor` → `ocr` → `sd-benchmarker` pre-merge preview (solver or
benchmark changes) → `sd-build-reviewer` → `sd-adversarial-reviewer` (when activated) →
findings closed → merge → `sd-benchmarker` post-merge publish candidate → `sd-build-reviewer`
publish gate → `sd-publisher`.

The main session runs the spec, design, and task reviewers in parallel. The API reviewer runs
only when the plan touches API, auth, compatibility, or user input. The lead reads their
comments and posts the final verdict; it does not repeat their reviews.

The benchmarker measures and the build reviewer judges at both gates. The post-merge candidate
uses a fresh run log so its rows carry the merge commit; a plain resumable rerun would keep the
orphaned branch rows. The publisher uploads only the accepted rows, asks the user to confirm
the non-dry-run command, and records predicted-versus-shipped outcomes in
`docs/development-lessons.md` and, when one exists, the research note.

## OpenSpec and benchmarks

The OpenSpec workflow (`openspec-propose`, `openspec-apply-change`, `openspec-archive-change`)
is provided by the OpenSpec environment. The project-specific `algorithm-research`,
`explainer-workflow`, and `benchmark-solver` skills are tracked under `.agents/skills/`.
`benchmark-solver` is one skill used at three points: pre-merge preview, post-merge publish
candidate, and confirmed Act publication.
