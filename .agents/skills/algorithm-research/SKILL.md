---
name: algorithm-research
description: Shared workflow for researching a new Teeline solver before planning it. Use when vetting an algorithm candidate, running a quality prototype, or deciding accept/hold/decline. Covers the research notes, the acceptance bar, the cheap end-to-end prototype, independent review, the majority consensus rule, Fable adjudication on deadlock, and the mandatory per-algorithm note.
allowed-tools: Bash(git:*), Bash(gh:*), Bash(cargo:*), Bash(npx:*), Bash(python3:*), Bash(uv:*)
license: MIT
metadata:
  author: teeline
  version: "1.0"
---

# Algorithm Research Workflow

A research workshop, not an implementation pipeline. Its job is to decide whether an
algorithm is worth planning, using measured evidence, before any production code exists.
The output is a documented decision, a durable research note, and, when the candidate is
accepted, an implementation plan that the software-development workshop turns into OpenSpec
artifacts.

## Lifecycle

```text
algorithm-scout        Gemini Hydrogen   question, options, expected quality/complexity
        ↓
algorithm-prototyper   DeepSeek V4 Pro   cheapest end-to-end prototype + measured comparison
        ↓
algorithm-evidence-verifier GPT-6.3 Astra independent reproduction of decisive rows
        ↓
algorithm-reviewer     Opus 5.5          independent correctness/fairness/repo-fit review
        ↓
algorithm-education-reviewer Gemini Carbon educational value, explainer, novelty/value-add
        ↓
majority of the three  accept | hold | decline
        ↓ deadlock only
algorithm-adjudicator  Fable 5.2         final decision
        ↓
record the note, update the candidate row, comment on/close the issue
        ↓ accept only
algorithm-plan-writer  Opus 5.5          implementation plan for the SD workshop
        ↓
openspec-propose       software-development workshop -> OpenSpec artifacts
```

## Phase 0: notes check

Every agent starts here, before any other reading:

1. `docs/research-notes/README.md` for the convention.
2. `docs/research-notes/lessons.md` for the cross-algorithm lessons.
3. `docs/research-notes/<algorithm>.md` if it exists.
4. `docs/algorithm-candidates.md` for the candidate's current state.

If the candidate is `declined`, stop unless the note's revisit condition is met. If it is
already `implemented`, stop. If it is `hold`, read the unblock condition before proceeding.

Cite the lesson that shapes the work ("lesson 1: prove the payoff before optimizing the
machinery") in every agent's output.

## Phase 1: frame and acceptance bar

The scout restates the question and writes the acceptance bar **before** the prototype:

- the baselines (`nn`, `sfc`, `2opt`, a known optimum, or a sibling solver);
- the instances (Tier A and any structure-specific cases);
- the bar (for example: beat `nn` on at least two of three Tier A instances, stay within
  `sfc` runtime, and remain deterministic);
- what would falsify the idea.

No prototype starts without a written bar.

## Phase 2: scout and research tree

The scout surveys the literature and builds a **research tree** rooted at the question and
the acceptance bar. The tree is the anti-circling record: it names the branches, the cheapest
falsifier for each, and why a branch was pruned.

Each branch has:

| Field | Meaning |
| --- | --- |
| `id` / `parent` | Branch identity and where it splits from |
| `hypothesis` | The claim being tested |
| `approach` | The specific variant |
| `expected quality` | Against the acceptance bar, with the source |
| `cost` | Implementation and runtime estimate |
| `cheapest falsifier` | The smallest experiment or argument that kills it |
| `status` | `unexplored`, `analytical-prune`, `prototype-prune`, `promising`, `settled` |
| `evidence` | The numbers or the reason for pruning |

Pruning rules:

1. Prune analytically when even the optimistic quality cannot meet the bar, or when an
   existing solver strictly dominates the branch.
2. Prototype the most promising branch first. A failed branch is recorded as
   `prototype-prune` and the next branch is taken up, not reworked.
3. When two branches are close, keep the simpler or cheaper one and record why.
4. A pruned branch is not reopened without new evidence.

The scout recommends the first branch or two to prototype.

## Phase 3: prototype

The prototyper builds the **cheapest end-to-end version** of the recommended branch that can
answer the quality question. Usually that is a dense or oracle implementation, not the
production algorithm. It updates the branch node with the evidence; a failed branch returns
to the scout rather than turning into a rework loop.

Rules:

- No production code. Do not modify `src/`, `teeline-wasm/`, `teeline-api/`,
  `teeline-cli/`, or the benchmark files.
- Put throwaway code under `/tmp/opencode/research/<algorithm>/` and record the path.
- Measure against the acceptance bar on real instances, not on residuals alone.
- Run every prototype and baseline under an explicit timeout sized from the acceptance bar,
  and record the command and exit status. Report an expired run as a timeout, not a slow
  result (lesson 30).
- Include the degenerate cases (disconnected, duplicate points, outliers, tiny n) and a
  determinism check.
- Report numbers, not predictions. The evidence pack is a table plus the method and limits.

## Phase 3b: independent evidence verification

The `algorithm-evidence-verifier` reproduces the evidence before the vote. It runs after the
prototyper and before the reviewer, because the reviewer reads its report. The prototyper
measures the candidate; the verifier checks that the recorded commands produce the recorded
numbers.

The verifier reads the evidence bundle's `INDEX.md` and `manifest.json`, checks hashes and the
source commit, and reruns only the two or three rows that carry the decision, including a loss
or timeout when one exists. It does not run a new experiment, edit the repo, or return a
research verdict.

Its verdict is `reproduced`, `discrepancy`, or `not-reproducible`. A `not-reproducible` result
blocks `accept` until the evidence is repaired. The verifier does not join the three-person
vote.

## Phase 4: review

The reviewer independently checks the reproduction report, the math, the fairness of the
comparison, the repo fit, and the cost/benefit. It also checks the tree: every branch has a
falsifier and evidence, and no promising branch was pruned without evidence. It does not edit
files. It returns `accept`, `hold`, or `decline` with ranked findings.

## Phase 4b: educational and novelty review

The `algorithm-education-reviewer` runs after the correctness review and before consensus. It
answers two separate questions the correctness reviewer does not cover:

1. **Is this worth teaching?** Name the learning objective, the misconception it corrects, the
   "aha", and 2 to 4 explainer concepts. Compare the mechanism with the shipped explainers,
   not with a generic TSP lesson. Say whether an explainer should be built now, later, or not
   at all, and whether it makes sense while the solver is on hold or declined.
2. **Is this genuinely new?** Separate the new move grammar, reference structure, acceptance
   rule, or construction from the borrowed candidate lists, data structures, perturbations,
   and metaheuristic wrappers. Check independent adoption, open code, modern baselines, and
   the value over the shipped solver it would join. A peer-reviewed paper is not proof of
   novelty or value.

The education reviewer is advisory. It returns an explainer verdict (`explainer-now`,
`explainer-later`, `no-explainer`), a novelty verdict (`distinct`, `marginal`, `derivative`),
and a recommendation from its lens. It does not vote in the three-person majority. Its review
is recorded in the note, and a `derivative` or `no-explainer` finding must be addressed in the
decision.

## Phase 5: consensus

The scout, prototyper, and reviewer each return a verdict with reasons. The evidence verifier
reports reproduction but does not vote. The education reviewer adds an advisory verdict but is
not a fourth vote. If its novelty verdict is `derivative` and the correctness reviewer
disagrees, the orchestrator may send that question to the adjudicator; the three-person
majority still decides the solver verdict.

- **Majority wins.** If two of the three return the same verdict, that is the decision, even
  when the third disagrees. Record the dissent in the note.
- **Deadlock goes to Fable.** If all three differ, or no two agree, `algorithm-adjudicator`
  reads the evidence pack and the dissents and gives the final decision. Its reasoning is
  recorded with the note.
- **Hold is a dependency gate.** Do not use `hold` for a missing measurement, ablation, or
  benchmark. If the only gap is internal evidence, choose `accept` with the measurement as the
  first plan gate, or `decline` with it as the revisit condition. Reserve `hold` for an
  external service/dependency (model runtime, license, API, new ADR dependency) or a technical
  decision that cannot be made in the session.

Fable is the adjudicator, not a routine reviewer. Do not invoke it when a majority exists.

## Phase 6: record

The session is incomplete without a note. Write or update
`docs/research-notes/<algorithm>.md` using the template in the README:

- the question and the candidate;
- the research tree, with every branch, its status, and the pruning reason;
- the evidence, including the prototype numbers, the script path, the evidence-bundle link,
  and the independent reproduction verdict;
- the decision and the reasons (quality, cost, repo fit), with the revisit condition for a
  decline or the external blocker for a hold;
- the educational and novelty review: explainer verdict, learning objective, comparison with
  shipped explainers, novelty verdict, and what is new versus borrowed;
- the reusable findings (for example, a correct eigensolver primitive);
- the review trail and any dissent.

Also, in the same session:

- **Update the candidate row.** This is mandatory for every verdict, not just accepted ones.
  Map the decision:

  | Verdict | `state` | What the row records |
  | --- | --- | --- |
  | `accept` | `accepted` | The implementation-plan path and the measured bar |
  | `hold` | `hold` | The external dependency or technical decision that blocks it, and the note link |
  | `decline` | `declined` | The measured reason, the revisit condition, and the note link |

  Do not leave the row at its previous state. `implemented` is set only after the solver
  ships, not by the research workshop.
- add a cross-algorithm lesson to `lessons.md` when one emerged;
- comment on the issue with the evidence, and close it when the decision is final.

## Phase 7: implementation plan

On `accept`, the plan writer turns the note and the evidence into
`docs/research-notes/plans/<algorithm>.md`. This is the input to the software-development
workshop, not an OpenSpec change. It must contain:

1. **Decision and evidence.** The verdict, a link to the research note, the acceptance bar,
   and the measured numbers.
2. **Chosen design.** The algorithm, data structures, complexity, options with types and
   defaults, determinism, and degenerate handling.
3. **Public surface.** Solver name and aliases, family, CLI/TOML options, WASM naming and
   category, and the docs page id.
4. **Integration points.** The registration list from `docs/patterns.md`: the `Solvers`
   variant, `FromStr`, the `solve_with_context` arm, `all_meta`, `pub mod`, WASM, CLI,
   TOML, web, docs, and the benchmark metadata.
5. **Tests and benchmarks.** Unit tests, integration tests, fixtures, the benchmark set,
   the acceptance bar, and the determinism evidence.
6. **Rejected alternatives.** What the research tried and why it is not in the plan.
7. **Open questions.** The decisions the research did not settle, each with a recommended
   default so the SD workshop is not blocked.
8. **Handoff.** A one-line instruction: run `openspec-propose` with this plan as input; do
   not relitigate the research decision.

## Phase 8: handoff

Only on `accept` does the work move to the software-development workshop:
`openspec-propose` (proposal, spec delta, design, tasks) -> plan PR plus Gemini Carbon review ->
`openspec-apply-change` -> pre-merge benchmark preview and build review -> merge -> post-merge
benchmark candidate and publish gate -> `sd-publisher`. The implementation plan is the input;
the OpenSpec artifacts are the output. A `decline` closes the issue and leaves the research
note as the record. A `hold` records the unblock condition and stops.

After the solver ships, `sd-publisher` closes the outer loop: it appends the measured Tier A
outcome and benchmark shard to the research note, sets the candidate row to `implemented`, and
records any predicted-versus-shipped gap as the next Plan input.

## Definition of done

- [ ] The acceptance bar was written before the prototype.
- [ ] The research tree records every branch, its status, and the pruning reason.
- [ ] The prototype measured real instances against the baselines.
- [ ] Degenerate cases and determinism were checked.
- [ ] The evidence verifier independently reproduced the decisive rows, and the verdict is
      recorded.
- [ ] The reviewer verdict is recorded.
- [ ] The educational and novelty review is recorded, with an explainer verdict and a
      novelty verdict.
- [ ] The consensus or the Fable adjudication is recorded, with dissent.
- [ ] Any `hold` names an external dependency or technical decision; no hold is used for a
      missing internal measurement.
- [ ] `docs/research-notes/<algorithm>.md` exists and follows the template.
- [ ] On `accept`, `docs/research-notes/plans/<algorithm>.md` exists and follows the plan
      sections above.
- [ ] `lessons.md` has any new cross-algorithm lesson.
- [ ] `docs/algorithm-candidates.md` is updated in this session to `accepted`, `hold`, or
      `declined` as the decision requires.
- [ ] The issue is commented on and closed or left open with a revisit condition.
- [ ] No production code was written.

## References

- `docs/research-notes/README.md` — note convention and template.
- `docs/research-notes/lessons.md` — cross-algorithm lessons.
- `docs/research-notes/plans/` — implementation plans for the software-development workshop.
- `docs/algorithm-candidates.md` — candidate states.
- [`docs/patterns.md`](../../../docs/patterns.md) — solver contract and repo patterns.
- [`constitution.md`](../../../constitution.md) — governing principles.
