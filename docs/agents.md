# Agents

The project defines agent instructions in `.agents/agents/` and shared skills in
`.agents/skills/`. Use the narrowest agent that matches the job.

After opening a pull request, ask `open-code-review` (`ocr`) for a review.

## Model policy

- **Explore** with Gemini (`google/gemini-4-hydrogen`).
- **Prototype research** with DeepSeek (`deepseek/deepseek-v4-pro`).
- **Review research** with Opus (`anthropic/claude-opus-5-5`).
- **Review educational value and novelty** with Gemini (`google/gemini-4-hydrogen`).
- **Adjudicate research deadlocks** with Fable 5.2 (`anthropic/claude-fable-5-2`).
- **Author plans** and **review builds** with Opus (`anthropic/claude-opus-5-5`).
- **Review plans** with Gemini (`google/gemini-4-hydrogen`) on the plan PR.
- **Implement** with DeepSeek (`deepseek/deepseek-v4-pro`).

## Blog posts

| Agent | Model | Role |
| --- | --- | --- |
| `blog-brainstormer` | Gemini | Generate 5–7 post angles with outlines, readers, evidence, and risks |
| `blog-writer` | Opus | Draft or rewrite a post, verify claims, validate the build |
| `blog-editor` | Opus | Independent editorial review; fact-checks and checks voice; no edits |
| `readability-checker` | inherit | Quantitative readability metrics only |

Flow: `blog-brainstormer` → pick an angle → `blog-writer` → `blog-editor`. The prose rules
are in [`docs/writing-style.md`](writing-style.md).

## Explainers

| Agent | Model | Role |
| --- | --- | --- |
| `explainer-brainstormer` | Gemini | 2–4 concepts: learning objective, aha, storyboard, fixture, interaction, risks |
| `explainer-planner` | Opus | OpenSpec change (`add-<id>-explainer`) + the explainer checklist |
| `explainer-plan-reviewer` | Gemini | Validates the plan, checks it against the explainer checklist, and posts findings on the plan PR |
| `explainer-implementor` | DeepSeek | `openspec-apply-change` plus the built explainer |
| `explainer-build-reviewer` | Opus | Delivery review: tests, a11y, reduced motion, responsive, registration, honest stats |

Flow: `explainer-brainstormer` → `explainer-planner` (OpenSpec propose) → plan PR + Gemini
review → approve → `explainer-implementor` → `explainer-build-reviewer`.

The shared checklist is
[`.agents/skills/explainer-workflow/SKILL.md`](../.agents/skills/explainer-workflow/SKILL.md).

## Algorithm research

| Agent | Model | Role |
| --- | --- | --- |
| `algorithm-scout` | Gemini | Question, acceptance bar, options, expected quality/complexity |
| `algorithm-prototyper` | DeepSeek | Cheapest end-to-end prototype plus the measured comparison |
| `algorithm-reviewer` | Opus | Independent correctness, fairness, repo-fit, and cost review |
| `algorithm-education-reviewer` | Gemini | Educational value, explainer potential, and novelty/value-add review; advisory |
| `algorithm-adjudicator` | Fable 5.2 | Final decision when there is no majority |
| `algorithm-plan-writer` | Opus | Implementation plan for the software-development workshop |

Flow: `algorithm-scout` → `algorithm-prototyper` → `algorithm-reviewer` →
`algorithm-education-reviewer` → majority verdict (Fable only on deadlock) → research note
plus the candidate row update → on accept, `algorithm-plan-writer` → the software-development
workshop (`openspec-propose`).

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

## OpenSpec and benchmarks

The OpenSpec workflow (`openspec-propose`, `openspec-apply-change`, `openspec-archive-change`)
and `benchmark-solver` are skills under `.agents/skills/`.
