# Design

## Context

See `proposal.md` for the bug and its measured effect. The current `src/tsp/two_opt.rs` has two
search paths: a candidate-list best-improvement pass for coordinate metrics and a full-scan
first-improvement pass for EXPLICIT inputs or when the candidate list covers every city.

Both paths use `n_indices = cities.len() - 1`. The `i` loop stops at `n_indices - 2` and the
`j` loop stops at `n_indices - 1`, so the last valid `i` (`n - 3`) and every `j = n - 1` are
skipped. `two_opt_move::delta` already handles `j = n - 1` through `(j + 1) % n`, and
`swap_2opt` is a plain reversal, so the move is safe once the loops reach it.

The candidate-list pass builds positions from `candidate_list::candidate_positions_into` for
the two cities at the removed edge. A closing-edge endpoint can be absent from that list, so
fixing only the loop bounds would still miss the move in candidate-list mode.

## Goals / Non-Goals

**Goals:**

- The closing-edge move is evaluated on every pass in both search paths.
- The candidate-list path evaluates it even when the endpoint is outside the candidate list.
- Full-scan mode returns a true 2-opt local optimum, including the closing edge.
- The regression tests are written and observed failing before the fix.
- The public solver surface and dispatch path do not change.
- The benchmark and documentation record the new behavior.

**Non-Goals:**

- Changing the candidate-list width, the improvement strategy, or the tie-break.
- Fixing the separate `or_opt` wrap-segment exclusion, or any other solver's move set.
- Adding a new `Solvers` variant, option, or dependency.
- Changing the 2-opt visualization or the web explainer.

## Decisions

1. **Fix both loop bounds and add a closing-edge sweep in candidate-list mode.** Change the
   `i` bound to `0..n - 2` (which includes `n - 3`) and the `j` bound to `(i + 2)..n` in the
   full scan. In the candidate-list pass, allow `j = n - 1` and additionally evaluate the
   closing-edge move for every `i` in `0..n - 2`, excluding `(0, n - 1)`.
   - Rationale: the loop-bound fix alone is not enough when the closing-edge endpoint is not a
     candidate. The sweep is O(n) per pass, negligible against O(n * k) candidate checks.
   - Alternative considered: only fix the loop bounds. Rejected because the candidate-list path
     would still miss the move and the bug would remain in the default coordinate path.
   - `tour[0]` is deliberately the fixed cut marker. The only invariant that changes is that
     `tour[n-1]` and the closing edge can move; the spec and tests check the last city, not both
     endpoints.
   - Keep the existing `-1e-6` acceptance tolerance. The local-optimum guarantee is relative to
     it, and the brute-force oracle uses the same threshold. Changing it to zero would make the
     solver chase `f32` rounding noise; the `two_opt_move::delta` `f64` accumulation already
     exists for that reason.

2. **Exclude the whole-tour reversal explicitly.** `(i, j) = (0, n - 1)` reverses the entire
   tour, has a zero delta, and is not a useful move. Keep the existing `j <= i + 1` guard and
   add the explicit exclusion in the new sweep.
   - Rationale: keeps the move set identical to the textbook 2-opt neighborhood and avoids a
     no-op in the first-improvement path.

3. **Use `n = path.len()` and remove the `n_indices` naming trap.** The current name suggests
   an inclusive last index, but it is used as an exclusive bound. The fix should make the loop
   bounds read directly from `n` and add a comment that the closing edge is intentional.
   - Rationale: the off-by-one is the bug; the type and name should not invite it back.

4. **Tests first, with a failing-test gate.** Add the regression suite before the fix and run it
   on the current code. The suite must fail for the closing-edge case and the `i = n - 3`
   boundary. Only then change the loops. The PR records the failing run and the passing run.
   - Tests:
     - a 4-city and a 6-city fixture where the only improving move is `(n - 3, n - 1)`;
     - a far-closing-edge fixture where the last city and the closing edge change;
     - a brute-force oracle for n = 5..9 that enumerates every pair, including `j = n - 1`,
       and asserts no delta below `-1e-6` remains after full-scan convergence;
     - a candidate-list fixture whose closing-edge endpoint is outside the candidate list,
       to prove the sweep, not just the loop bounds;
     - determinism and n = 0..3 degenerate checks.
   - Rationale: the bug survived because the existing fixtures pass with the closing edge
     fixed. A test that fails today is the only evidence that the regression is real.

5. **Audit, do not opportunistically fix, other 2-opt loops before the fix.** This is a
   pre-fix gate. The audit covers
   `two_opt.rs`, `tabu_search.rs`, `memetic_eax.rs`, `lin_kernighan.rs`, `or_opt.rs`,
   `simulated_annealing.rs`, and the polish calls in `particle_swarm`, `gravitational_search`,
   `flower_pollination`, and `guided_local_search`.
   - `tabu_search` and `memetic_eax` use `(i + 2)..n` and already include `j = n - 1`.
   - `lin_kernighan` uses cyclic `next`/`prev` links and does not freeze the endpoints.
   - `or_opt` documents a separate wrap-segment exclusion; it is not the closing-edge bug.
   - `simulated_annealing` and `stochastic_hill` sample random moves, not this loop.
   - The polish calls inherit the `two_opt` fix. The audit records these findings in the PR;
     any newly found defect gets its own issue.

6. **Rebaseline the direct 2-opt outputs and the affected compositions.** The fix changes
   `2opt`, `pipeline(nn,2opt)`, the `fast` and `classic` presets, and the polish steps that call
   `two_opt::solve`. Re-run the Tier A 2-opt rows into a fresh
   `--out bench/runs/tier-a-2opt-postfix.jsonl` log, because the matrix planner skips existing
   cells in `tier-a.jsonl`. Publish from the fresh log with `--runs`. Update
   `bench/solvers.json`, the published shards, and the page numbers. Rerun the affected polish
   solvers where their published rows quote the old behavior; if that is too large for one PR,
   record the stale rows explicitly and open a follow-up instead of leaving them silent.
   - Measured post-fix medians: berlin52 7,842, kroA100 21,946, a280 2,756, dsj1000
     20,529,572. The core instances improve by 2.9% to 9.3%; att48 regresses 0.47% and eil76
     0.18%, which is within the 0.5% per-instance tolerance. The page changelog records both.
   - Rationale: a quality change without a rebaseline is a regression risk. The issue #852 body
     already lists the affected surfaces. A resumed pre-fix log can silently skip every cell and
     republish the old numbers.

7. **Update the 2-opt page contract.** Bump the page `version`, add a `## Changelog` row, and
   state that candidate-list mode always evaluates the closing edge while other non-candidate
   moves remain pruned. Keep the description, options, and usage consistent.

## Risks / Trade-offs

- **The first city is fixed by the cut.** [Risk] A test that expects both endpoints to change
  will fail because `tour[0]` is the cut marker. [Mitigation] The spec and tests check the last
  city and the closing edge; the first city is allowed to stay.
- **The local-optimum guarantee is tolerance-relative.** [Risk] A move with a delta between
  `-1e-6` and zero can remain. [Mitigation] The spec and oracle use the solver's `-1e-6`
  acceptance tolerance; this change does not alter the threshold.
- **The candidate-list sweep adds work.** [Risk] O(n) extra checks per pass. [Mitigation] It is
  small against O(n * k); measure the a280 and dsj1000 wall time in the benchmark task.
- **The fix changes many saved outputs.** [Risk] Preset tests or published rows may assert the
  old numbers. [Mitigation] Re-run the affected tests and benchmarks, update quality assertions,
  and record the old/new numbers in the page changelog.
- **The published shard update is large.** [Risk] The branch grows beyond the fix. [Mitigation]
  Keep the shard update in a separate commit in the same PR, or a stacked PR if the generated
  diff is too large; the plan states which.
- **Candidate-list mode is still not a full 2-opt local optimum.** [Risk] The page's "local
  optimum" wording overclaims. [Mitigation] The page states the evaluated-neighborhood
  guarantee; the full-scan path keeps the global 2-opt local-optimum guarantee.
- **Another solver may have the same defect.** [Risk] The audit only covers the known loops.
  [Mitigation] The audit task records the checked call sites and the test evidence; any new
  finding becomes its own issue.

## Migration Plan

1. Record the failing tests and the 2-opt audit first; keep the failing-test commit as the first
   commit of the fix branch.
2. Apply the loop and sweep fix.
3. Run `task check` and the new tests.
4. Rebaseline and publish the 2-opt rows, then update the page and `bench/solvers.json`.
5. No data migration or API change. Release notes mention the corrected 2-opt quality.
