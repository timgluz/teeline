# Design

## Context

See `proposal.md` for motivation and `docs/research-notes/plans/softassign-sinkhorn.md` for the
measured plan. The research note and the second review accepted the successor form and declined
the position form.

The solver lives in the root `teeline` crate and follows the single dispatch path
(`Solvers` -> `solve_with_context`). The relevant existing pieces:

- `DistanceSource` is the only distance interface. It returns `f32` distances for coordinate
  metrics and materialized matrices, including `EXPLICIT` input.
- `preflight_solver_size` is where `EXACT_MAX_CITIES` and the GLS city cap are enforced before
  any work starts. A pipeline checks every stage before running the seed, so a cap belongs here
  rather than inside the solver.
- `Solution::from_parts` recomputes the cost through the distance source. Solvers report progress
  through `ProgressMessage::{PathUpdate, Done}`.
- The `relaxation` family does not exist in the benchmark taxonomy or the site. The published
  families are `exact`, `constructive`, `local`, `meta`, and `utility`. The candidate list marks
  `relaxation` as a candidate family, and the research note makes an ADR a condition of accepting
  the family.
- No Hungarian implementation exists in the repository. The probe's Hungarian was checked against
  brute force on 32 random matrices up to `n = 7`.

## Goals / Non-Goals

**Goals:**

- The measured successor form, with the dense matrix, log-space Sinkhorn schedule, exact
  rounding, and greedy patching described in the plan.
- A deterministic solver with no dependency, no seed, and a fixed scan order.
- A single, honest option surface: `tau_steps` and `sinkhorn_sweeps`.
- A new `relaxation` family with an ADR, a benchmark budget, and a site group.
- Registration on every existing surface without changing any existing solver.

**Non-Goals:**

- The position-encoded formulation, which the research declined.
- A 2-opt polish, which the research rejected as tuning.
- An interactive explainer. It is a separate explainer workflow and separate OpenSpec change.
- Exposing the schedule through the WASM component interface in v1. That would change the
  component types; the browser uses the defaults, as VNS and POPMUSIC do.
- Making the Hungarian public API. It stays `pub(crate)` until a second consumer exists.

## Decisions

### Successor form only

The solver relaxes the permutation matrix, rounds it to a cycle cover, and patches the cover. The
position-encoded form is not implemented. It was measured and rejected: raw tours of 22,205 /
191,387 / 2,808 / 557,633,555, unusable on three of four instances, with no parameter separating
the good case from the collapses.

### Dense cost matrix with self-loop exclusion

The matrix is `n^2` `f32` values built from `DistanceSource`; the Sinkhorn row and column updates
skip the diagonal, and rounding forbids it explicitly. Without that exclusion the optimum is the
identity permutation at cost zero and the patcher has nothing to merge. A fixed penalty was
rejected because it can become cheaper than a real edge when the coordinate scale is large;
excluding the diagonal is scale-independent and reproduces the measured tours. `f32` matches the
distance source
and keeps the matrix at 64 MiB at the 4096-city cap; rounding adds a 128 MiB buffer, so peak
memory is about 192 MiB before the problem's distance source. A sparse or coordinate-only path would not support
`EXPLICIT` input and is not needed for a relaxation whose schedule is `O(tau_steps * sweeps * n^2)`.

### Log-space Sinkhorn with geometric cooling

Potentials are updated as `u_i = -tau * logsumexp_j((v_j - C_ij) / tau)` and symmetrically for
`v_j`. Log space avoids underflow when `tau` is small. Cooling is geometric from `cmax / 2` to
`cmax / 10000` over `tau_steps`, with `sinkhorn_sweeps` row and column normalizations per
temperature. The research note writes the best schedule as `(sweeps, tau_steps) = (16, 20)`, so
the defaults are `tau_steps = 20` and `sinkhorn_sweeps = 16`. The plan's option table transposed
those two labels; the implemented defaults follow the measured probe. This is the only knob the
explainer will animate.

### Exact Hungarian rounding, not greedy rounding

Rounding solves the assignment problem on `-M` with a shortest-augmenting-path Hungarian. Greedy
rounding is cheaper but can leave a row with no free column; it failed on `a280` in the probe.
The exact assignment costs `O(n^3)` once per run, which is small beside the Sinkhorn schedule.

The Hungarian lives in `src/tsp/assignment.rs` as `pub(crate)`. A future consumer, including the
`held-karp-bound` candidate, can share it without making it public API by accident.

### Greedy patching with a disclosed limitation

Patching repeatedly applies the cheapest successor-swap exchange that merges two subtours. The scan order
is cycles in the order their lowest city appears, then the pair of cycles, then each city in
successor order, so the first strict minimum wins on ties. That matches the measured prototype.
The patcher only tries reconnections a successor array can express, so it cannot reverse a
segment. That makes it weaker than a full patcher and order-dependent. The algorithm page states
both facts; the spec's quality bounds account for the result rather than claiming a ceiling from
the exact assignment cover.

### Determinism without a seed

The scan order is fixed, patching ties resolve in the cycle order described above, and no random
number generator is used. The result is bit-identical on a given platform and build; `exp`, `ln`,
and `powf` are libm calls, so native and WASM last-ulp differences are possible.
`softassign` ignores `HeuristicOptions::seed` and takes no solver seed. `bench/solvers.json` marks
it deterministic with measured evidence (five identical runs on `a280`) rather than an inferred
claim.

### Options on the CLI, TOML, and API

`SoftassignOptions` carries `tau_steps` (20) and `sinkhorn_sweeps` (16). Both are exposed because
the schedule is the algorithm's only knob and the explainer animates it. Validation rejects zero
for either value. The API gets a `SoftassignConfig` with the same two optional fields so an API
run can tune the schedule; the plan listed CLI and TOML explicitly, and the API mapping follows
the VNS and LK precedent for solver-specific numeric options. WASM keeps the defaults in v1.

### Size cap in preflight

`SOFTASSIGN_MAX_CITIES = 4096` is checked in `preflight_solver_size`, before the dense matrix is
allocated. The message names the 64 MiB cost so the limit is a visible memory trade, not a magic
number. The cap is a memory choice, not a measured quality boundary, and the algorithm page says
so.

### Constructive registration, no automatic prefix

`Solvers::Softassign` is constructive: it builds its own tour from the distance matrix and ignores
a warm-start tour. It is not added to `auto_expand_with_nn` or `auto_expand_with_shuffle`, and the
CLI does not prepend a seed. The four coordinated registration points and `SOLVER_LIST` are
updated, taking the UI-facing list from 28 to 29 solvers.

### The relaxation family becomes a first-class taxonomy value

`relaxation` is added to the benchmark `SolverFamily` union, `SOLVER_GROUPS`, the solver-index test
mapping, the tier `[budgets]` and `[coverage]` tables, and `bench/budgets.json`. The budget is
300 s, the same allowance the research bar used for `dsj1000`, and ADR-015 records it as agreed.
A separate family, rather than `meta`, reflects what the candidate list already says: the mechanism
is a continuous relaxation, not a metaheuristic schedule.

The landing page keeps its four curated family cards. The algorithms index renders every group,
so the new family appears there with its own description. Changing the landing narrative is not
required to make the solver discoverable and would be a separate design decision.

### ADR-015 fixes the family bar

ADR-015 records the `relaxation` family, its 300 s budget, and the acceptance bar: valid tours,
deterministic, no dependencies, beats `nn` on at least three of four core instances, inside the
5% to 35% band, and a mechanism worth teaching. The research note requires the bar in an ADR so
the next relaxation candidate, including `held-karp-bound`, is judged the same way. The ADR does
not claim competitive quality.

### WASM uses the generic solve entry

The component exposes one `solve` entry keyed by solver id, not per-solver Rust exports. The
"solve_softassign" wording in the plan maps to a `build_opts` arm that returns
`SoftassignOptions::default()`, an algorithm-list entry with category `Relaxation`, a
recommendation string, no solver-specific parameter specs in v1, and the component count bump. The
WIT interface is unchanged, so the change is additive for hosts.

### Progress updates batched by ten merges

The input order is sent immediately, the rounded cover follows, merge updates are batched so at
most one is sent per ten merges, the final tour is always sent, and a single `Done` ends the run.
On `dsj1000` this caps the channel at roughly 50 messages instead of 460, which keeps the Qt and
API consumers responsive without hiding progress. Intermediate snapshots concatenate the current
cycles, so their reported cost includes the joins between cycles; the final snapshot is the
patched tour.

## Risks / Trade-offs

- **`f32` accumulation differs from the `f64` probe.** The acceptance tolerance is 1%, and the
  `balas-simonetti-dp` session measured a 0.02% drift on `dsj1000` from the same difference. If a
  core instance misses the tolerance, the design reports the measured number rather than widening
  the tolerance silently.
- **The dense matrix is quadratic in memory.** The 4096-city cap is 64 MiB and rejects larger
  problems before allocation. Users who need larger instances keep `nn`, `2opt`, and `popmusic`.
- **The patcher is order-dependent and weaker than a full patcher.** The page discloses it, the
  quality claims use the measured patched tours, and the plan rejects a polish as tuning.
- **A new family touches published taxonomy and tooling.** A missing `[coverage]` or budget entry
  fails the tier checks by design. The tasks update `bench/budgets.json`, the tier matrix, the
  TypeScript union, and the group tests together.
- **WASM users cannot tune the schedule in v1.** This matches VNS and POPMUSIC. Extending the
  component types is a separate, versioned change if browser tuning is wanted.
- **The API config extends the OpenAPI schema.** The addition is optional and nullable, so existing
  requests are unaffected.

## Migration Plan

- Additive change: a new solver variant, a new `[softassign]` table, a new API config, and a new
  family value. No existing option, config key, response shape, or benchmark row changes.
- `teeline-wasm` takes a patch version bump for the new algorithm and the component test count.
- The algorithm page starts at version 1.0.0. The README, `docs/wasm.md`, and `docs/patterns.md`
  rows ship in the same PR.
- After the implementation PR merges, move the `softassign-sinkhorn` row in
  `docs/algorithm-candidates.md` from `accepted` to `implemented` with the merged PR and the docs
  page, and update the note that calls `relaxation` a candidate family. Archive the change after
  review.
- Rollback is a revert of the implementation PR. No persisted data or published schema depends on
  it.

## Open Questions

None that affect the specs, the approach, or the task breakdown. The explainer is a separate
workflow, and the position form stays declined.
