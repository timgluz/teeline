# Research notes

Durable record of algorithm research: what was investigated, what the evidence showed, and why
we accepted or declined it. Keep the findings here, not only in issues or chat. A declined
algorithm still gets a note, because that note is what stops us investigating it again.

## When to write one

- Before drafting a solver issue or an OpenSpec change.
- Before building a spike or an implementation.
- When an algorithm is declined or put on hold, even if no code was written.

## What a note contains

- The question and the candidate algorithm.
- The options considered and the sources that informed them.
- The cheapest end-to-end evidence: prototype numbers, benchmark comparisons, or oracle
  checks. Prefer measured numbers over predictions.
- The decision and the reasons: quality, implementation cost, repo fit, or family policy.
- Links to the issue, PRs, and any reusable findings.

## Files

- `lessons.md` contains cross-algorithm process lessons. Update it when a new lesson emerges.
- `<algorithm>.md` contains one note per researched algorithm, even a declined one.

## Template

```markdown
# <Algorithm>

Issue: #NNN. Status: accepted | declined | implemented | on hold.

## What was proposed

## Evidence

## Decision and reasons

## Reusable findings

## Review trail
```
