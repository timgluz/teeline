# ADR-014: Wall-clock budget for the tabu search

## Status

Accepted

## Context

The meta-family benchmark gives every solver a 300-second wall-clock budget. The tabu search
was rewritten from a random-swap hill climber to a full 2-opt tabu search. Its per-iteration
cost is `O(n^2)`, so the generic 10,000-epoch default is both too slow for large instances and
too short for small ones. A fixed iteration count is the wrong control when the machine speed
is the real constraint.

The benchmark harness kills a run at 300 seconds and records no tour. A solver that only stops
on an iteration count can therefore lose its result after doing the work.

## Decision

`TabuOptions` is the first solver options struct with a wall-clock deadline:

- `epochs = 0` means no total iteration cap.
- `stagnation_epochs = 50_000` is the primary stop: no new best for that many iterations.
- `max_seconds = 280.0` is a safety stop, checked every iteration. It leaves 20 seconds for
  process startup and benchmark output inside the harness budget.
- The CLI, TOML, and Qt surfaces use the 280-second default.
- The API uses a 10-second default and rejects values above 30 seconds, because a request can
  contain up to 20 pipeline stages and the service has no solve timeout.
- The WASM bridge uses a 5-second deadline so a browser solve does not block for minutes.

The deadline is a guard rail, not a tuning target. The plateau is the algorithm's own stop.

## Alternatives considered

- **A fixed 10,000 iterations.** Rejected: it is too short for small instances and too long for
  large ones, and it ignores the actual 300-second budget.
- **Rely on the harness kill.** Rejected: a killed run returns no tour, so the benchmark records
  a timeout instead of the best tour found.
- **A global `HeuristicOptions` time limit.** Rejected: it would change every solver's contract
  for one solver's budget model.
- **A benchmark-only flag.** Rejected: it would leave `teeline solve tabu_search` on a weak
  default and make the published result a special case.

## Consequences

- Tabu results now depend on machine speed and load. The benchmark records the environment and
  wall time, and the algorithm page publishes a five-run median with its spread.
- The tabu solver stays non-deterministic even on a single machine.
- The API and WASM surfaces need their own shorter budgets; they must not inherit the 280-second
  benchmark default.
- Other solvers are unchanged. A future solver that adopts a wall-clock stop should add its own
  options field and surface caps rather than changing `HeuristicOptions`.

## References

- OpenSpec change `improve-tabu-search`.
- `docs/research-notes/tabu-search.md`.
- `docs/algorithms/tabu-search.md`.
