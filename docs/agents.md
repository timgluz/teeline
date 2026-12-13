# Agents

The project defines agent instructions in `.agents/agents/` and shared skills in
`.agents/skills/`. Use the narrowest agent that matches the job.

After opening a pull request, ask `open-code-review` (`ocr`) for a review. Blog posts also get
`blog-editor`; explainers get `explainer-build-reviewer` and, after the delivery review passes,
`explainer-learner-reviewer`.

## Model policy

The workshops use different model families for planning, implementation, and review so that no
role grades its own work. IDs below are the exact OpenCode model references. The
`openrouter/` prefix routes through OpenRouter; the others use their configured provider.

| Role family | Model | Used for |
| --- | --- | --- |
| Explore | `google/gemini-4-hydrogen` | Scouting, brainstorming, cold learner walkthroughs |
| Review with a second Google model | `google/gemini-4-carbon` | Plan reviews and educational/novelty review |
| Build | `deepseek/deepseek-v4-pro` | Prototypes and implementation |
| Mechanical and close | `deepseek/deepseek-flash` | Benchmark measurement, retrospectives, publication, readability metrics |
| Plan and research review | `anthropic/claude-opus-5-5` | Plan authoring, research correctness review, plan writing |
| Independent build and evidence review | `openrouter/openai/gpt-6.3-astra` | Build review and independent evidence reproduction |
| Adversarial acceptance trial | `openrouter/~x-ai/grok-latest` | Outside-in failure discovery on cross-surface changes |
| Adjudicate | `anthropic/claude-fable-5-2` | Research deadlocks only |

The Grok role is a trial. Keep it only while its findings are concrete and actionable. Fable is
not a routine reviewer.

## PDCA rules shared by the workshops

- **No self-verification.** The role that produces evidence does not judge it. The evidence
  verifier reproduces; the reviewer judges. The benchmarker measures; the build reviewer
  judges.
- **Finding closure.** Every Check finding gets a disposition: `fixed`, `accepted-risk`, or
  `out-of-scope`, with a reason. The originating reviewer confirms blocking findings are
  closed before Act.
- **Act feeds the next Plan.** Retrospectives and publication record what happened after
  merge, open follow-ups, and update the checklist or agent instruction that should prevent a
  repeated failure.
- **Conditional depth.** Evidence verification is always-on for research. Learner review runs
  after a build review passes. Adversarial review runs only for user-facing or cross-surface
  changes.

## Blog posts

| Agent | Model | Role |
| --- | --- | --- |
| `blog-brainstormer` | Gemini Hydrogen | Generate 5–7 post angles with outlines, readers, evidence, and risks |
| `blog-writer` | Opus | Draft or rewrite a post, verify claims, validate the build |
| `blog-editor` | Opus | Independent editorial review; fact-checks and checks voice; no edits |
| `readability-checker` | DeepSeek Flash | Quantitative readability metrics only |

Flow: `blog-brainstormer` → pick an angle → `blog-writer` → `blog-editor`. The prose rules
are in [`docs/writing-style.md`](writing-style.md).

## Explainers

| Agent | Model | Phase | Role |
| --- | --- | --- | --- |
| `explainer-brainstormer` | Gemini Hydrogen | Plan | 2–4 concepts: learning objective, aha, storyboard, fixture, interaction, risks |
| `explainer-planner` | Opus | Plan | OpenSpec change (`add-<id>-explainer`) + the explainer checklist |
| `explainer-plan-reviewer` | Gemini Carbon | Check | Validates the plan, checks it against the explainer checklist, and posts findings on the plan PR |
| `explainer-implementor` | DeepSeek V4 Pro | Do | `openspec-apply-change` plus the built explainer |
| `explainer-build-reviewer` | GPT-6.3 Astra | Check | Delivery review: tests, a11y, reduced motion, responsive, registration, honest stats |
| `explainer-learner-reviewer` | Gemini Hydrogen | Check | Cold learner walkthrough after build review passes; compares observed and intended takeaway |
| `explainer-retrospective` | DeepSeek Flash | Act | Records lessons, updates the checklist when warranted, and names follow-up |

Flow: `explainer-brainstormer` → `explainer-planner` (OpenSpec propose) → plan PR + Gemini
Carbon review → approve → `explainer-implementor` → `explainer-build-reviewer` →
`explainer-learner-reviewer` → merge → `explainer-retrospective`.

The learner reviewer is a proxy for a first-time visitor, not a substitute for real user
research. Its cold read happens before it reads the design intent.

The shared checklist is
[`.agents/skills/explainer-workflow/SKILL.md`](../.agents/skills/explainer-workflow/SKILL.md).
Durable lessons live in [`docs/web-explainers/lessons.md`](web-explainers/lessons.md).

## Algorithm research

| Agent | Model | Phase | Role |
| --- | --- | --- | --- |
| `algorithm-scout` | Gemini Hydrogen | Plan | Question, acceptance bar, options, expected quality/complexity |
| `algorithm-prototyper` | DeepSeek V4 Pro | Do | Cheapest end-to-end prototype plus the measured comparison |
| `algorithm-evidence-verifier` | GPT-6.3 Astra | Check | Independently reproduces the decisive rows, provenance, and determinism claims |
| `algorithm-reviewer` | Opus | Check | Independent correctness, fairness, repo-fit, and cost review |
| `algorithm-education-reviewer` | Gemini Carbon | Check | Educational value, explainer potential, and novelty/value-add review; advisory |
| `algorithm-adjudicator` | Fable 5.2 | Act | Final decision when there is no majority |
| `algorithm-plan-writer` | Opus | Act | Implementation plan for the software-development workshop |

Flow: `algorithm-scout` → `algorithm-prototyper` → `algorithm-evidence-verifier` and
`algorithm-reviewer` in parallel → `algorithm-education-reviewer` → majority verdict (Fable
only on deadlock) → research note plus the candidate row update → on accept,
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
| `sd-planner` | Opus | Plan | OpenSpec proposal, specs, design, and verifiable tasks from the accepted plan |
| `sd-plan-reviewer` | Gemini Carbon | Check | Validates the plan and its acceptance, benchmark, and test gates on the plan PR |
| `sd-implementor` | DeepSeek V4 Pro | Do | `openspec-apply-change`, code, tests, docs, benchmark metadata, and the implementation PR |
| `sd-benchmarker` | DeepSeek Flash | Check | Measurement half of `benchmark-solver`: comparability, Tier A rows, provenance, determinism |
| `sd-build-reviewer` | GPT-6.3 Astra | Check | Delivery verdict against the spec, tests, docs, and benchmark evidence |
| `sd-adversarial-reviewer` | Grok Latest (trial) | Check | Conditional outside-in attack on user-facing and cross-surface behavior |
| `sd-publisher` | DeepSeek Flash | Act | Publish half of `benchmark-solver`, live verification, archive, candidate row, outcome feedback |

Flow: `sd-planner` → `sd-plan-reviewer` → human approval → `sd-implementor` → `ocr` →
`sd-benchmarker` (for solver or benchmark changes) → `sd-build-reviewer` plus
`sd-adversarial-reviewer` (when activated) → merge → `sd-publisher`.

The benchmarker measures and the build reviewer judges. The publisher never publishes from a
dirty tree or an unverified commit, and it records the predicted-versus-shipped outcome in the
research note before the next Plan phase begins.

## OpenSpec and benchmarks

The OpenSpec workflow (`openspec-propose`, `openspec-apply-change`, `openspec-archive-change`)
and `benchmark-solver` are skills under `.agents/skills/`. `benchmark-solver` is one skill
used at two phases: `sd-benchmarker` owns measurement and `sd-publisher` owns publication.
