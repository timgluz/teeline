# Research notes

Durable record of algorithm research: what was investigated, what the evidence showed, and why
we accepted or declined it. Keep the findings here, not only in issues or chat. A declined
algorithm still gets a note, because that note is what stops us investigating it again.

## When to write one

- Before drafting a solver issue or an OpenSpec change.
- Before building a spike or an implementation.
- When an algorithm is declined or put on hold, even if no code was written.
- Run `markdownlint` before opening the PR; CI lints changed markdown files with
  `markdownlint-cli2` in `.github/workflows/markdown.yml`.

## What a note contains

- The question and the candidate algorithm.
- The research tree: branches, statuses, and the reason each branch was pruned.
- The options considered and the sources that informed them.
- The cheapest end-to-end evidence: prototype numbers, benchmark comparisons, or oracle
  checks. Prefer measured numbers over predictions.
- The decision and the reasons: quality, implementation cost, repo fit, or family policy.
- A hold names an external dependency or technical decision (runtime, license, service, ADR).
  A missing internal measurement is not a hold: record accept with a plan gate, or decline
  with a revisit condition.
- The educational and novelty review: explainer verdict, learning objective, the closest
  shipped explainer, novelty verdict, and what is new versus borrowed.
- Links to the issue, PRs, and any reusable findings.

## Files

- `lessons.md` contains cross-algorithm process lessons. Update it when a new lesson emerges.
- `<algorithm>.md` contains one note per researched algorithm, even a declined one.
- `decline-audit-2026-12.md` audits the declined candidates as of December 2026 by cause.
- `plans/<algorithm>.md` contains the implementation plan for an accepted candidate. It is
  the input to the software-development workshop, not an OpenSpec change.

## Evidence bundles

Probes and run artifacts do not live in the repository. They are uploaded to the public R2
bucket under one prefix per research session:

```text
https://static.tspsolver.com/evidences/<algorithm>/INDEX.md
```

R2 serves objects, not directory indexes, so the bare prefix returns 404. Link the bundle's
`INDEX.md` (or its `index.html` landing page), not the prefix.

A bundle holds the probe source, the script that regenerates its results, the raw run log
with the command behind every row, any seed tours, and a `manifest.json` with file hashes,
the commit it was generated from, and the key numbers. Each bundle also has an `INDEX.md`
that says what the files are and how to reproduce them.

The note links its bundle from the Method section, so a declined decision can be re-checked
without committing code that nothing compiles or tests. Upload with:

```bash
cf r2 buckets objects upload "evidences/<algorithm>/<key>" \
  --bucket-name teeline --file <path> --content-type <type>
```

This replaces the older `/tmp/opencode/research/<algorithm>/` references, which only existed
on the author's machine.

## Outputs

A research session produces:

1. The per-algorithm note (`<algorithm>.md`) with the decision and the evidence.
2. The updated candidate row in `docs/algorithm-candidates.md` (`accepted`, `hold`, or
   `declined`; `implemented` is set only after the solver ships).
3. On `accept`, an implementation plan (`plans/<algorithm>.md`) covering the chosen design,
   public surface, integration points, tests and benchmarks, rejected alternatives, and the
   open questions with recommended defaults.

The software-development workshop runs `openspec-propose` with the plan as input and produces
the OpenSpec artifacts. It does not relitigate the research decision.

## Template

```markdown
# <Algorithm>

Issue: #NNN. Status: accepted | declined | implemented | on hold.

## What was proposed

## Research tree

## Evidence

## Decision and reasons

## Educational and novelty review

## Reusable findings

## Review trail
```
