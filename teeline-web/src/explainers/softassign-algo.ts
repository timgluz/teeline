// Pure simulation for the Softassign explainer.
//
// This is a teaching model, not a second solver path. It owns one pinned 8-city
// instance in three clusters and mirrors the shipped solver's rules
// (`src/tsp/softassign.rs`, `src/tsp/assignment.rs`): a geometric cooling
// schedule, log-sum-exp Sinkhorn row and column passes with the diagonal
// skipped, exact Hungarian rounding with ties snapped to the `TIE_EPS` grid,
// and greedy successor-swap patching with the first strict minimum in scan
// order. The fixture and every trace value are pinned in `design.md`
// Decision 3; `softassign-algo.test.ts` asserts every invariant. The module
// performs no runtime search or verification enumeration: exhaustive checks
// live only in the Vitest file.

export const CITIES: [number, number][] = [
  [48, 58], // 0  (C1)
  [108, 42], // 1  (C1)
  [80, 108], // 2  (C1)
  [190, 68], // 3  (C2)
  [250, 50], // 4  (C2)
  [232, 116], // 5  (C2)
  [86, 198], // 6  (C3)
  [186, 212], // 7  (C3)
]

export const N = CITIES.length

export const INPUT_ORDER = [0, 1, 2, 3, 4, 5, 6, 7]

export const TAU_STEPS = 20
export const SINKHORN_SWEEPS = 16
export const TIE_EPS = 1e-9

/** Pinned optimum, verified by exhaustive enumeration only in Vitest. */
export const OPTIMAL_TOUR = [0, 1, 3, 4, 5, 7, 6, 2]

/** Pinned optimum cost, verified by exhaustive enumeration only in Vitest. */
export const OPTIMUM = 636.1624941520236

/** 0-based schedule indices for the Hot, Warm, and Cold snapshots. */
export const SNAPSHOT_STEPS = { hot: 0, warm: 4, cold: 19 }

/** Number of derangements that tie for the maximum assignment score (Vitest only). */
export const TIED_COVER_COUNT = 4

export type TieBreakMode = 'scan' | 'other'

/** A directed edge `from -> to`. */
export interface Edge {
  from: number
  to: number
}

// ── Distances and the schedule ───────────────────────────────────────────────

export function dist(a: number, b: number): number {
  const [ax, ay] = CITIES[a]
  const [bx, by] = CITIES[b]
  return Math.hypot(bx - ax, by - ay)
}

/** The dense distance matrix with an exact zero diagonal. */
export function costMatrix(): number[][] {
  const C = Array.from({ length: N }, () => new Array<number>(N).fill(0))
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      if (i !== j) C[i][j] = dist(i, j)
    }
  }
  return C
}

export const COST_MATRIX = costMatrix()

function computeCmax(): number {
  let max = 0
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      if (i !== j) max = Math.max(max, COST_MATRIX[i][j])
    }
  }
  return max
}

export const CMAX = computeCmax()
export const TAU_0 = CMAX / 2
export const TAU_MIN = CMAX / 10000

/** The geometric cooling schedule, `tau_k = tau_0 * (tau_min / tau_0)^(k / (steps - 1))`. */
export function geometricSchedule(steps: number = TAU_STEPS): number[] {
  if (steps <= 1) return [TAU_MIN]
  const ratio = TAU_MIN / TAU_0
  return Array.from(
    { length: steps },
    (_, k) => TAU_0 * Math.pow(ratio, k / (steps - 1)),
  )
}

export const SCHEDULE = geometricSchedule(TAU_STEPS)

/** Cyclic tour cost of a route (an ordered list of city ids). */
export function tourCost(tour: number[]): number {
  let total = 0
  for (let i = 0; i < tour.length; i++) {
    total += dist(tour[i], tour[(i + 1) % tour.length])
  }
  return total
}

/** Cost of a successor array: `sum_i dist(i, succ[i])`. */
export function costOfSucc(succ: number[]): number {
  let total = 0
  for (let i = 0; i < succ.length; i++) total += dist(i, succ[i])
  return total
}

/** The successor array of an ordered route. */
export function succOfRoute(route: number[]): number[] {
  const n = route.length
  const succ = new Array<number>(n).fill(0)
  for (let i = 0; i < n; i++) succ[route[i]] = route[(i + 1) % n]
  return succ
}

/** A route (ordered city list) from a successor array, starting at `start`. */
export function routeOfSucc(succ: number[], start = 0): number[] {
  const n = succ.length
  const seen = new Array<boolean>(n).fill(false)
  const route: number[] = []
  let cur = start
  while (!seen[cur]) {
    seen[cur] = true
    route.push(cur)
    cur = succ[cur]
  }
  return route
}

/** The binary permutation matrix of a successor array: `P[i][succ[i]] = 1`. */
export function permutationMatrix(succ: number[]): number[][] {
  const n = succ.length
  const P = Array.from({ length: n }, () => new Array<number>(n).fill(0))
  for (let i = 0; i < n; i++) P[i][succ[i]] = 1
  return P
}

// ── Sinkhorn relaxation ──────────────────────────────────────────────────────

function logsumexpRow(
  v: number[],
  C: number[][],
  i: number,
  tau: number,
): number {
  let max = -Infinity
  for (let j = 0; j < N; j++) {
    if (j === i) continue
    const z = (v[j] - C[i][j]) / tau
    if (z > max) max = z
  }
  let sum = 0
  for (let j = 0; j < N; j++) {
    if (j === i) continue
    sum += Math.exp((v[j] - C[i][j]) / tau - max)
  }
  return max + Math.log(sum)
}

function logsumexpCol(
  u: number[],
  C: number[][],
  j: number,
  tau: number,
): number {
  let max = -Infinity
  for (let i = 0; i < N; i++) {
    if (i === j) continue
    const z = (u[i] - C[i][j]) / tau
    if (z > max) max = z
  }
  let sum = 0
  for (let i = 0; i < N; i++) {
    if (i === j) continue
    sum += Math.exp((u[i] - C[i][j]) / tau - max)
  }
  return max + Math.log(sum)
}

/** The doubly stochastic score matrix `M_ij = exp((u_i + v_j - C_ij) / tau)`. */
export function scoresFrom(u: number[], v: number[], tau: number): number[][] {
  const M = Array.from({ length: N }, () => new Array<number>(N).fill(0))
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      if (i === j) continue
      M[i][j] = Math.exp((u[i] + v[j] - COST_MATRIX[i][j]) / tau)
    }
  }
  return M
}

export interface SinkhornRecord {
  /** 0-based schedule index. */
  k: number
  tau: number
  u: number[]
  v: number[]
  M: number[][]
}

export interface SinkhornTrace {
  /** After the sweep 1 row pass (new `u`, previous `v`). */
  rowPass: SinkhornRecord
  /** After the sweep 1 column pass (new `u`, new `v`). */
  colPass: SinkhornRecord
  /** End of every temperature step. */
  steps: SinkhornRecord[]
}

/**
 * Runs annealed Sinkhorn normalization and records the matrices the storyboard
 * shows. It takes only the cost matrix and the schedule (never a tour) and
 * starts from `u = v = 0`, so the first row pass normalizes distance-derived
 * weights `exp(-C_ij / tau_0)`.
 */
export function sinkhornTrace(
  C: number[][],
  schedule: number[],
  sweeps: number,
): SinkhornTrace {
  const u = new Array<number>(N).fill(0)
  const v = new Array<number>(N).fill(0)
  let rowPass: SinkhornRecord | null = null
  let colPass: SinkhornRecord | null = null
  const steps: SinkhornRecord[] = []

  for (let k = 0; k < schedule.length; k++) {
    const tau = schedule[k]
    for (let s = 0; s < sweeps; s++) {
      for (let i = 0; i < N; i++) {
        u[i] = -tau * logsumexpRow(v, C, i, tau)
      }
      if (k === 0 && s === 0) {
        rowPass = {
          k,
          tau,
          u: u.slice(),
          v: v.slice(),
          M: scoresFrom(u, v, tau),
        }
      }
      for (let j = 0; j < N; j++) {
        v[j] = -tau * logsumexpCol(u, C, j, tau)
      }
      if (k === 0 && s === 0) {
        colPass = {
          k,
          tau,
          u: u.slice(),
          v: v.slice(),
          M: scoresFrom(u, v, tau),
        }
      }
    }
    steps.push({ k, tau, u: u.slice(), v: v.slice(), M: scoresFrom(u, v, tau) })
  }

  return { rowPass: rowPass!, colPass: colPass!, steps }
}

export const SINKHORN_TRACE = sinkhornTrace(
  COST_MATRIX,
  SCHEDULE,
  SINKHORN_SWEEPS,
)

// ── Hungarian rounding ───────────────────────────────────────────────────────

/**
 * A direct port of the solver's `min_cost_assignment` (1-indexed potentials,
 * shortest augmenting path, lowest column first).
 */
export function minCostAssignment(cost: number[][]): number[] {
  const n = cost.length
  const u = new Array<number>(n + 1).fill(0)
  const v = new Array<number>(n + 1).fill(0)
  const p = new Array<number>(n + 1).fill(0)
  const way = new Array<number>(n + 1).fill(0)

  for (let i = 1; i <= n; i++) {
    p[0] = i
    let j0 = 0
    const minv = new Array<number>(n + 1).fill(Infinity)
    const used = new Array<boolean>(n + 1).fill(false)

    for (;;) {
      used[j0] = true
      const i0 = p[j0]
      let delta = Infinity
      let j1 = 0
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j]
        if (cur < minv[j]) {
          minv[j] = cur
          way[j] = j0
        }
        if (minv[j] < delta) {
          delta = minv[j]
          j1 = j
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]] += delta
          v[j] -= delta
        } else {
          minv[j] -= delta
        }
      }
      j0 = j1
      if (p[j0] === 0) break
    }

    for (;;) {
      const j1 = way[j0]
      p[j0] = p[j1]
      j0 = j1
      if (j0 === 0) break
    }
  }

  const assignment = new Array<number>(n).fill(0)
  for (let j = 1; j <= n; j++) {
    if (p[j] !== 0) assignment[p[j] - 1] = j - 1
  }
  return assignment
}

function reverseCycleThrough(succ: number[], city: number): number[] {
  const out = succ.slice()
  const cycle: number[] = []
  const seen = new Set<number>()
  let cur = city
  while (!seen.has(cur)) {
    seen.add(cur)
    cycle.push(cur)
    cur = out[cur]
  }
  const k = cycle.length
  for (let idx = 0; idx < k; idx++) {
    out[cycle[idx]] = cycle[(idx - 1 + k) % k]
  }
  return out
}

/** Rounds `M` to a cycle cover: snap, negate, forbid the diagonal, assign. */
export function roundCover(M: number[][], mode: TieBreakMode): number[] {
  const snapped = M.map((row) =>
    row.map((x) => Math.round(x / TIE_EPS) * TIE_EPS),
  )
  const cost = snapped.map((row) => row.map((x) => -x))
  for (let i = 0; i < N; i++) cost[i][i] = 1e9
  const succ = minCostAssignment(cost)
  return mode === 'other' ? reverseCycleThrough(succ, 3) : succ
}

// ── Patching ─────────────────────────────────────────────────────────────────

/** Rotates each cycle to its lowest city id and orders cycles by that id. */
export function cyclesOf(succ: number[]): number[][] {
  const n = succ.length
  const seen = new Array<boolean>(n).fill(false)
  const cycles: number[][] = []
  for (let start = 0; start < n; start++) {
    if (seen[start]) continue
    const cycle: number[] = []
    let cur = start
    while (!seen[cur]) {
      seen[cur] = true
      cycle.push(cur)
      cur = succ[cur]
    }
    let minIdx = 0
    for (let i = 1; i < cycle.length; i++) {
      if (cycle[i] < cycle[minIdx]) minIdx = i
    }
    cycles.push(cycle.slice(minIdx).concat(cycle.slice(0, minIdx)))
  }
  cycles.sort((a, b) => a[0] - b[0])
  return cycles
}

/** The cost of one directed cycle. */
export function cycleCost(cycle: number[]): number {
  let total = 0
  for (let i = 0; i < cycle.length; i++) {
    total += dist(cycle[i], cycle[(i + 1) % cycle.length])
  }
  return total
}

export interface MergeCandidate {
  a: number
  b: number
  removed: Edge[]
  added: Edge[]
  delta: number
  dA: number
  dB: number
  rA: number
  rB: number
  note: boolean
}

function makeCandidate(
  a: number,
  b: number,
  removed: Edge[],
  added: Edge[],
  delta: number,
  C: number[][],
): MergeCandidate {
  const dA = C[added[0].from][added[0].to]
  const dB = C[added[1].from][added[1].to]
  const rA = C[removed[0].from][removed[0].to]
  const rB = C[removed[1].from][removed[1].to]
  return {
    a,
    b,
    removed,
    added,
    delta,
    dA,
    dB,
    rA,
    rB,
    note: !operandsReadd([dA, dB, -rA, -rB], delta, 2),
  }
}

/**
 * Every candidate swap in the solver's scan order: cycles by lowest city id,
 * then cycle pairs, then cities in successor order.
 */
export function cheapestMergeCandidates(
  succ: number[],
  C: number[][] = COST_MATRIX,
): MergeCandidate[] {
  const cycles = cyclesOf(succ)
  const out: MergeCandidate[] = []
  for (let ci = 0; ci < cycles.length; ci++) {
    for (let cb = ci + 1; cb < cycles.length; cb++) {
      for (const a of cycles[ci]) {
        for (const b of cycles[cb]) {
          const sa = succ[a]
          const sb = succ[b]
          const delta = C[a][sb] + C[b][sa] - C[a][sa] - C[b][sb]
          const removed: Edge[] = [
            { from: a, to: sa },
            { from: b, to: sb },
          ]
          const added: Edge[] = [
            { from: a, to: sb },
            { from: b, to: sa },
          ]
          out.push(makeCandidate(a, b, removed, added, delta, C))
        }
      }
    }
  }
  return out
}

/** Applies a successor swap: exchange `succ[a]` and `succ[b]`. */
export function applyMerge(succ: number[], a: number, b: number): number[] {
  const out = succ.slice()
  const tmp = out[a]
  out[a] = out[b]
  out[b] = tmp
  return out
}

export interface MergeStep {
  candidates: MergeCandidate[]
  applied: MergeCandidate
  succBefore: number[]
  succAfter: number[]
  costBefore: number
  costAfter: number
  cyclesBefore: number[][]
  cyclesAfter: number[][]
}

/** Repeats the cheapest first-strict-minimum merge until one cycle remains. */
export function patchingTrace(
  succ: number[],
  C: number[][] = COST_MATRIX,
): MergeStep[] {
  const steps: MergeStep[] = []
  let cur = succ.slice()
  for (;;) {
    const cyc = cyclesOf(cur)
    if (cyc.length <= 1) break
    const cands = cheapestMergeCandidates(cur, C)
    let best = Infinity
    let chosen: MergeCandidate | null = null
    for (const c of cands) {
      if (c.delta < best) {
        best = c.delta
        chosen = c
      }
    }
    if (!chosen) break
    const after = applyMerge(cur, chosen.a, chosen.b)
    steps.push({
      candidates: cands,
      applied: chosen,
      succBefore: cur.slice(),
      succAfter: after,
      costBefore: costOfSucc(cur),
      costAfter: costOfSucc(after),
      cyclesBefore: cyc,
      cyclesAfter: cyclesOf(after),
    })
    cur = after
  }
  return steps
}

// ── Formatters ───────────────────────────────────────────────────────────────

/** Matrix cell to three decimals. */
export function fmtCell(value: number): string {
  return value.toFixed(3)
}

/** Temperature: two decimals at `tau >= 1`, three significant figures below. */
export function fmtTau(value: number): string {
  return value >= 1 ? value.toFixed(2) : value.toPrecision(3)
}

/** Cost to one decimal. */
export function fmtCost(value: number): string {
  return value.toFixed(1)
}

function fmtSigned(value: number, decimals: number): string {
  let d = decimals
  let rounded = Number(value.toFixed(d))
  // A nonzero value must keep its sign, even when it would vanish at the
  // requested precision; add decimals until it no longer rounds to zero.
  while (rounded === 0 && value !== 0 && d < 6) {
    d++
    rounded = Number(value.toFixed(d))
  }
  // Below the fixed-point resolution, fall back to signed scientific notation
  // so a genuinely nonzero sub-resolution value never renders as a bare zero.
  if (rounded === 0 && value !== 0) {
    const sign = value > 0 ? '+' : '-'
    return `${sign}${Math.abs(value).toExponential(1)}`
  }
  if (Object.is(rounded, -0)) rounded = 0
  const sign = rounded > 0 ? '+' : ''
  return `${sign}${rounded.toFixed(d)}`
}

/** A signed delta to one decimal, normalizing `-0.0` to `0.0`. */
export function fmtDelta(value: number): string {
  return fmtSigned(value, 1)
}

/** A signed delta to two decimals. */
export function fmtDelta2(value: number): string {
  return fmtSigned(value, 2)
}

/** A signed percentage with one decimal, normalizing `-0.0`. */
export function fmtPct(value: number): string {
  return `${fmtSigned(value, 1)}%`
}

/** An edge length to two decimals (used in arithmetic lines). */
export function fmtEdge(value: number): string {
  return value.toFixed(2)
}

/** True when the rounded operands re-add to the rounded result. */
export function operandsReadd(
  terms: number[],
  result: number,
  decimals: number,
): boolean {
  const sum = terms.reduce((acc, t) => acc + Number(t.toFixed(decimals)), 0)
  return Math.abs(sum - Number(result.toFixed(decimals))) < 1e-9
}

/** Merge arithmetic line: `dA + dB - rA - rB = ±delta` at two decimals. */
export function mergeArithmetic(
  dA: number,
  dB: number,
  rA: number,
  rB: number,
  delta: number,
): string {
  return `${fmtEdge(dA)} + ${fmtEdge(dB)} - ${fmtEdge(rA)} - ${fmtEdge(rB)} = ${fmtDelta2(delta)}`
}

/** Cover arithmetic line: `c1 + c2 + c3 = total` at two decimals. */
export function coverArithmetic(
  c1: number,
  c2: number,
  c3: number,
  total: number,
): string {
  return `${fmtEdge(c1)} + ${fmtEdge(c2)} + ${fmtEdge(c3)} = ${fmtEdge(total)}`
}

// ── Frame model ──────────────────────────────────────────────────────────────

export type Stage = 1 | 2 | 3 | 4 | 5

export type FrameKind =
  | 'permutation'
  | 'row-pass'
  | 'col-pass'
  | 'sweep-end'
  | 'temp-step'
  | 'tie'
  | 'cover'
  | 'merge-candidates'
  | 'merge-applied'
  | 'final'

export type CostLabel = 'tour' | 'cover' | 'merged'

export interface FrameMatrix {
  values: number[][]
  rowSums: number[]
  colSums: number[]
  max: number
  maxCell: [number, number]
  tieCells: [number, number][]
  succCells: [number, number][]
}

export interface CurveState {
  /** 0-based index of the current step. */
  current: number
  schedule: number[]
}

export type CandidateVerdict = 'cheapest' | 'not cheapest' | 'applied'

export interface CandidateRow extends MergeCandidate {
  verdict: CandidateVerdict
}

export interface CandidateTable {
  rows: CandidateRow[]
  total: number
}

export interface CoverArithmetic {
  c1: number
  c2: number
  c3: number
  total: number
  note: boolean
}

export interface FinalPayoff {
  mode: TieBreakMode
  inputCost: number
  coverCost: number
  finalCost: number
  optimum: number
  gapAbs: number
  gapPct: number
  merges: number
  finalTour: number[]
  c2: number[]
  /** The locked detour path (city ids), or null when the C2 direction is not reversed. */
  detour: number[] | null
}

export interface Frame {
  index: number
  stage: Stage
  kind: FrameKind
  label: string
  tau: number | null
  step: number | null
  matrix: FrameMatrix | null
  succ: number[] | null
  cycles: number[][] | null
  cost: number | null
  costLabel: CostLabel | null
  merges: number
  candidates: CandidateTable | null
  preview: MergeCandidate | null
  applied: MergeCandidate | null
  coverArith: CoverArithmetic | null
  curve: CurveState | null
  tieCells: [number, number][]
  tieValue: number
  /** Absolute difference between the two tie cells of the Cold matrix. */
  tieDiff: number
  tiedCoverCount: number
  maxScore: number
  signedAreas: { c1: number; c2: number } | null
  payoff: FinalPayoff | null
  mergeNumber: number | null
  previewSucc: number[] | null
  previewCycles: number[][] | null
  /** Original cover-cycle ids per current cycle (parallel to `cycles`). */
  cycleOrigins: number[][] | null
  /** Original cover-cycle ids per preview cycle (parallel to `previewCycles`). */
  previewCycleOrigins: number[][] | null
}

/** Signed shoelace area of a directed cycle (positive = counter-clockwise). */
export function signedArea(cycle: number[]): number {
  let sum = 0
  for (let i = 0; i < cycle.length; i++) {
    const a = CITIES[cycle[i]]
    const b = CITIES[cycle[(i + 1) % cycle.length]]
    sum += a[0] * b[1] - b[0] * a[1]
  }
  return sum / 2
}

function matrixInfo(
  values: number[][],
  tieCells: [number, number][] = [],
  succCells: [number, number][] = [],
): FrameMatrix {
  const rowSums = values.map((row) => row.reduce((a, b) => a + b, 0))
  const colSums = Array.from({ length: N }, (_, j) =>
    values.reduce((a, row) => a + row[j], 0),
  )
  let max = -Infinity
  let maxCell: [number, number] = [0, 0]
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      if (values[i][j] > max) {
        max = values[i][j]
        maxCell = [i, j]
      }
    }
  }
  return { values, rowSums, colSums, max, maxCell, tieCells, succCells }
}

/** The four cheapest candidates of a cover, cheapest first, with verdicts. */
function topCandidates(
  candidates: MergeCandidate[],
  applied: MergeCandidate | null,
  appliedVerdict: boolean,
): CandidateTable {
  const sorted = candidates
    .slice()
    .sort((a, b) => a.delta - b.delta || a.a - b.a || a.b - b.b)
  const rows = sorted.slice(0, 4).map((c) => {
    const isApplied = applied !== null && c.a === applied.a && c.b === applied.b
    const verdict: CandidateVerdict = isApplied
      ? appliedVerdict
        ? 'applied'
        : 'cheapest'
      : 'not cheapest'
    return { ...c, verdict }
  })
  return { rows, total: candidates.length }
}

function cycleDirectionNote(areas: { c1: number; c2: number }): string {
  const same = areas.c1 > 0 === areas.c2 > 0
  if (same) {
    return `C1 and C2 already turn the same way (signed areas ${fmtSigned(areas.c1, 0)} and ${fmtSigned(areas.c2, 0)})`
  }
  return `C2 turns the other way (signed area ${fmtSigned(areas.c2, 0)}) and the patcher cannot flip it`
}

function coldTieCells(): [number, number][] {
  return [
    [3, 4],
    [3, 5],
  ]
}

function coverSuccCells(succ: number[]): [number, number][] {
  const cells: [number, number][] = []
  for (let i = 0; i < N; i++) cells.push([i, succ[i]])
  return cells
}

/** Maps each city to its original cover-cycle id (1-based, by lowest city). */
function cityToOriginalId(coverCycles: number[][]): number[] {
  const map = new Array<number>(N).fill(0)
  coverCycles.forEach((cycle, i) => {
    for (const c of cycle) map[c] = i + 1
  })
  return map
}

/** The sorted original cover-cycle ids contained in each cycle. */
function cycleOriginsOf(cycles: number[][], originalId: number[]): number[][] {
  return cycles.map((cycle) => {
    const ids = new Set(cycle.map((c) => originalId[c]))
    return [...ids].sort((a, b) => a - b)
  })
}

/**
 * The locked detour path in the final tour: the city preceding the run of C2
 * cities, followed by that run. Returns null when the run cannot be found.
 */
function detourPath(
  finalTour: number[],
  c2Cities: Set<number>,
): number[] | null {
  const n = finalTour.length
  for (let i = 0; i < n; i++) {
    if (!c2Cities.has(finalTour[i])) continue
    let j = i
    while (j < n && c2Cities.has(finalTour[j])) j++
    const run = finalTour.slice(i, j)
    const pred = finalTour[(i - 1 + n) % n]
    return [pred, ...run]
  }
  return null
}

export interface BuildOptions {
  /** Test-only: replace frame 1's tour to prove it never reaches the trace. */
  inputTour?: number[]
}

export function buildFrames(
  mode: TieBreakMode,
  options: BuildOptions = {},
): { frames: Frame[]; payoff: FinalPayoff } {
  const inputTour = options.inputTour ?? INPUT_ORDER
  const inputSucc = succOfRoute(inputTour)
  const inputCost = tourCost(inputTour)

  const trace = SINKHORN_TRACE
  const cold = trace.steps[SNAPSHOT_STEPS.cold]
  const coldM = cold.M
  const coldTau = cold.tau

  const coverSucc = roundCover(coldM, mode)
  const coverCost = costOfSucc(coverSucc)
  const coverCycles = cyclesOf(coverSucc)
  const mergeSteps = patchingTrace(coverSucc)

  // The pinned fixture always rounds to a 3-cycle cover and always merges
  // exactly twice; assert the invariant before anything reads those indices.
  if (coverCycles.length !== 3) {
    throw new Error(
      `Softassign explainer expects a 3-cycle cover, got ${coverCycles.length}`,
    )
  }
  if (mergeSteps.length !== 2) {
    throw new Error(
      `Softassign explainer expects exactly 2 merges, got ${mergeSteps.length}`,
    )
  }

  const finalSucc =
    mergeSteps.length > 0
      ? mergeSteps[mergeSteps.length - 1].succAfter
      : coverSucc
  const finalCost = costOfSucc(finalSucc)
  const finalTour = routeOfSucc(finalSucc)
  const gapAbs = finalCost - OPTIMUM
  const gapPct = (gapAbs / OPTIMUM) * 100
  const c2 = coverCycles.find((c) => c.includes(3))!

  const tieValue = coldM[3][4]
  const tieDiff = Math.abs(coldM[3][4] - coldM[3][5])
  // The maximum assignment score is the same for both tied orientations, so
  // compute it from a fixed (scan-order) cover to keep frames 1-7 identical.
  const scanCoverSucc = roundCover(coldM, 'scan')
  const maxScore = scanCoverSucc.reduce((acc, j, i) => acc + coldM[i][j], 0)

  // Original cover-cycle identity per city, so a surviving cycle keeps its
  // original C1/C2/C3 label and style after merges.
  const originalId = cityToOriginalId(coverCycles)

  const coverCycleCosts = coverCycles.map(cycleCost)
  const coverArith: CoverArithmetic = {
    c1: coverCycleCosts[0],
    c2: coverCycleCosts[1],
    c3: coverCycleCosts[2],
    total: coverCost,
    note: !operandsReadd(coverCycleCosts, coverCost, 2),
  }

  const signedAreas = {
    c1: signedArea(coverCycles[0]),
    c2: signedArea(c2),
  }

  // The locked detour exists only when the C2 cycle turns the other way from
  // C1 (reversed orientation); derive its path from the final tour.
  const c2Reversed = signedAreas.c2 < 0
  const detour = c2Reversed ? detourPath(finalTour, new Set(c2)) : null

  const frames: Frame[] = []

  const base = {
    tieCells: coldTieCells(),
    tieValue,
    tieDiff,
    tiedCoverCount: TIED_COVER_COUNT,
    maxScore,
    mergeNumber: null,
    previewSucc: null,
    previewCycles: null,
    cycleOrigins: null,
    previewCycleOrigins: null,
  }

  // Frame 1: permutation matrix.
  frames.push({
    index: 0,
    stage: 1,
    kind: 'permutation',
    label: 'Permutation Matrix',
    tau: null,
    step: null,
    matrix: matrixInfo(permutationMatrix(inputSucc)),
    succ: inputSucc,
    cycles: cyclesOf(inputSucc),
    cost: inputCost,
    costLabel: 'tour',
    merges: 0,
    candidates: null,
    preview: null,
    applied: null,
    coverArith: null,
    curve: null,
    ...base,
    signedAreas: null,
    payoff: null,
  })

  // Frame 2: sweep 1 row pass.
  frames.push({
    index: 1,
    stage: 2,
    kind: 'row-pass',
    label: 'sweep 1 row pass',
    tau: TAU_0,
    step: 0,
    matrix: matrixInfo(trace.rowPass.M),
    succ: null,
    cycles: null,
    cost: null,
    costLabel: null,
    merges: 0,
    candidates: null,
    preview: null,
    applied: null,
    coverArith: null,
    curve: { current: 0, schedule: SCHEDULE },
    ...base,
    signedAreas: null,
    payoff: null,
  })

  // Frame 3: sweep 1 column pass.
  frames.push({
    index: 2,
    stage: 2,
    kind: 'col-pass',
    label: 'sweep 1 column pass',
    tau: TAU_0,
    step: 0,
    matrix: matrixInfo(trace.colPass.M),
    succ: null,
    cycles: null,
    cost: null,
    costLabel: null,
    merges: 0,
    candidates: null,
    preview: null,
    applied: null,
    coverArith: null,
    curve: { current: 0, schedule: SCHEDULE },
    ...base,
    signedAreas: null,
    payoff: null,
  })

  // Frame 4: after sweep 16 at tau_0 (same matrix as Hot).
  const hot = trace.steps[SNAPSHOT_STEPS.hot]
  frames.push({
    index: 3,
    stage: 2,
    kind: 'sweep-end',
    label: `after sweep ${SINKHORN_SWEEPS}`,
    tau: TAU_0,
    step: 0,
    matrix: matrixInfo(hot.M),
    succ: null,
    cycles: null,
    cost: null,
    costLabel: null,
    merges: 0,
    candidates: null,
    preview: null,
    applied: null,
    coverArith: null,
    curve: { current: 0, schedule: SCHEDULE },
    ...base,
    signedAreas: null,
    payoff: null,
  })

  // Frames 5-7: Hot, Warm, Cold snapshots on the cooling curve.
  const snapshotDefs = [
    {
      kind: 'temp-step' as const,
      label: `Hot, step ${SNAPSHOT_STEPS.hot + 1} of ${TAU_STEPS}`,
      k: SNAPSHOT_STEPS.hot,
    },
    {
      kind: 'temp-step' as const,
      label: `Warm, step ${SNAPSHOT_STEPS.warm + 1} of ${TAU_STEPS}`,
      k: SNAPSHOT_STEPS.warm,
    },
    {
      kind: 'temp-step' as const,
      label: `Cold, step ${SNAPSHOT_STEPS.cold + 1} of ${TAU_STEPS}`,
      k: SNAPSHOT_STEPS.cold,
    },
  ]
  snapshotDefs.forEach((snap, idx) => {
    const rec = trace.steps[snap.k]
    frames.push({
      index: 4 + idx,
      stage: 3,
      kind: snap.kind,
      label: snap.label,
      tau: rec.tau,
      step: snap.k,
      matrix: matrixInfo(rec.M),
      succ: null,
      cycles: null,
      cost: null,
      costLabel: null,
      merges: 0,
      candidates: null,
      preview: null,
      applied: null,
      coverArith: null,
      curve: { current: snap.k, schedule: SCHEDULE },
      ...base,
      signedAreas: null,
      payoff: null,
    })
  })

  // Frame 8: the tie (Cold matrix, tie cells highlighted, no cover).
  frames.push({
    index: 7,
    stage: 4,
    kind: 'tie',
    label: 'the tie',
    tau: coldTau,
    step: SNAPSHOT_STEPS.cold,
    matrix: matrixInfo(coldM, base.tieCells),
    succ: null,
    cycles: null,
    cost: null,
    costLabel: null,
    merges: 0,
    candidates: null,
    preview: null,
    applied: null,
    coverArith: null,
    curve: null,
    ...base,
    signedAreas: null,
    payoff: null,
  })

  // Frame 9: the cover (Cold matrix with the chosen cells outlined).
  frames.push({
    index: 8,
    stage: 4,
    kind: 'cover',
    label: 'the cycle cover',
    tau: coldTau,
    step: SNAPSHOT_STEPS.cold,
    matrix: matrixInfo(coldM, [], coverSuccCells(coverSucc)),
    succ: coverSucc,
    cycles: coverCycles,
    cost: coverCost,
    costLabel: 'cover',
    merges: 0,
    candidates: null,
    preview: null,
    applied: null,
    coverArith,
    curve: null,
    ...base,
    signedAreas,
    payoff: null,
    cycleOrigins: cycleOriginsOf(coverCycles, originalId),
  })

  // Frames 10-13: two candidate/applied pairs.
  const m1 = mergeSteps[0]
  const m2 = mergeSteps[1]

  const candidateDefs = [
    {
      index: 9,
      kind: 'merge-candidates' as const,
      label: 'before merge 1',
      step: m1,
    },
    {
      index: 10,
      kind: 'merge-applied' as const,
      label: 'after merge 1',
      step: m1,
    },
    {
      index: 11,
      kind: 'merge-candidates' as const,
      label: 'before merge 2',
      step: m2,
    },
    {
      index: 12,
      kind: 'merge-applied' as const,
      label: 'after merge 2',
      step: m2,
    },
  ]

  candidateDefs.forEach((def) => {
    const isApplied = def.kind === 'merge-applied'
    const mergeNumber = def.step === m1 ? 1 : 2
    const succ = isApplied ? def.step.succAfter : def.step.succBefore
    const cost = isApplied ? def.step.costAfter : def.step.costBefore
    const cycles = isApplied ? def.step.cyclesAfter : def.step.cyclesBefore
    const merges = isApplied ? mergeNumber : mergeNumber - 1
    let costLabel: CostLabel
    if (mergeNumber === 1) {
      costLabel = isApplied ? 'merged' : 'cover'
    } else {
      costLabel = isApplied ? 'tour' : 'merged'
    }
    const candidates = topCandidates(
      def.step.candidates,
      def.step.applied,
      isApplied,
    )
    const preview = def.step.applied
    frames.push({
      index: def.index,
      stage: 5,
      kind: def.kind,
      label: def.label,
      tau: null,
      step: null,
      matrix: null,
      succ,
      cycles,
      cost,
      costLabel,
      merges,
      candidates,
      preview,
      applied: isApplied ? def.step.applied : null,
      coverArith: null,
      curve: null,
      ...base,
      signedAreas: null,
      payoff: null,
      mergeNumber,
      previewSucc: def.step.succBefore,
      previewCycles: def.step.cyclesBefore,
      cycleOrigins: cycleOriginsOf(cycles, originalId),
      previewCycleOrigins: cycleOriginsOf(def.step.cyclesBefore, originalId),
    })
  })

  const payoff: FinalPayoff = {
    mode,
    inputCost,
    coverCost,
    finalCost,
    optimum: OPTIMUM,
    gapAbs,
    gapPct,
    merges: mergeSteps.length,
    finalTour,
    c2,
    detour,
  }

  // Frame 14: final.
  frames.push({
    index: 13,
    stage: 5,
    kind: 'final',
    label: 'final tour',
    tau: null,
    step: null,
    matrix: null,
    succ: finalSucc,
    cycles: cyclesOf(finalSucc),
    cost: finalCost,
    costLabel: 'tour',
    merges: mergeSteps.length,
    candidates: null,
    preview: null,
    applied: null,
    coverArith: null,
    curve: null,
    ...base,
    signedAreas,
    payoff,
    cycleOrigins: cycleOriginsOf(cyclesOf(finalSucc), originalId),
  })

  return { frames, payoff }
}

/** The signed-area outcome note for the final frame. */
export function outcomeNote(areas: { c1: number; c2: number }): string {
  return cycleDirectionNote(areas)
}

// ── Copy building (derived entirely from the frame and payoff) ───────────────

export const STAGE_NAMES: Record<Stage, string> = {
  1: 'Permutation Matrix',
  2: 'Sinkhorn Relaxation',
  3: 'Annealing',
  4: 'Hungarian Rounding',
  5: 'Subtour Patching',
}

const ZEROS = new Array<number>(N).fill(0)

/** The pre-update distance weights `exp(-C_ij / tau_0)` and their stats. */
export const PRE_WEIGHTS = scoresFrom(ZEROS, ZEROS, TAU_0)

export const PRE_WEIGHT_STATS = (() => {
  let min = Infinity
  let max = -Infinity
  const rowSums: number[] = []
  for (let i = 0; i < N; i++) {
    let row = 0
    for (let j = 0; j < N; j++) {
      if (i === j) continue
      const v = PRE_WEIGHTS[i][j]
      if (v < min) min = v
      if (v > max) max = v
      row += v
    }
    rowSums.push(row)
  }
  return {
    min,
    max,
    rowMin: Math.min(...rowSums),
    rowMax: Math.max(...rowSums),
  }
})()

function clusterOf(i: number): number {
  return i < 3 ? 0 : i < 6 ? 1 : 2
}

function crossClusterMax(M: number[][]): number {
  let max = 0
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      if (i !== j && clusterOf(i) !== clusterOf(j)) max = Math.max(max, M[i][j])
    }
  }
  return max
}

function minMax(values: number[]): [number, number] {
  return [Math.min(...values), Math.max(...values)]
}

function swapText(a: number, b: number): string {
  return `swap(${a},${b})`
}

function removedText(m: { removed: Edge[] }): string {
  return m.removed.map((e) => `${e.from}->${e.to}`).join(', ')
}

function addedText(m: { added: Edge[] }): string {
  return m.added.map((e) => `${e.from}->${e.to}`).join(', ')
}

function arithWithNote(line: string, note: boolean): string {
  return note ? `${line} (operands are rounded)` : line
}

function modeRule(mode: TieBreakMode): string {
  if (mode === 'scan') {
    return "Solver scan order sends ties within $10^{-9}$ to the lowest column, as the shipped solver's assignment scans. The shipped solver breaks exact ties by scan order, and its result on a near-tie can depend on last-digit floating-point noise."
  }
  return 'Other orientation of $C_2$ reverses the cycle through city 3.'
}

export function frameCallout(frame: Frame, payoff: FinalPayoff): string {
  const m = frame.matrix
  switch (frame.kind) {
    case 'permutation': {
      const tour = frame.cycles?.[0] ?? []
      return `A tour is one permutation matrix: exactly one 1 in each row and column, none on the excluded diagonal. The input tour [${tour.join(',')}] is the binary matrix $P$ at cost ${fmtCost(frame.cost ?? 0)}.`
    }
    case 'row-pass': {
      const [colMin, colMax] = minMax(m!.colSums)
      return `At $\\tau = ${fmtTau(frame.tau!)}$ the potentials start at $u = v = 0$, so the relaxation begins from the distance weights $\\exp(-C_{ij} / \\tau_0)$, not from normalizing $P$ (off the diagonal ${PRE_WEIGHT_STATS.min.toFixed(3)} to ${PRE_WEIGHT_STATS.max.toFixed(3)}, row sums ${PRE_WEIGHT_STATS.rowMin.toFixed(3)} to ${PRE_WEIGHT_STATS.rowMax.toFixed(3)}). The sweep 1 row pass applies $u_i = -\\tau \\cdot \\operatorname{logsumexp}_{j \\ne i}\\bigl((v_j - C_{ij}) / \\tau\\bigr)$ and rescales each row to 1.000, so columns now range ${fmtCell(colMin)} to ${fmtCell(colMax)}. $M$ is built from the distances, not from $P$.`
    }
    case 'col-pass': {
      const [rowMin, rowMax] = minMax(m!.rowSums)
      return `The sweep 1 column pass applies $v_j = -\\tau \\cdot \\operatorname{logsumexp}_{i \\ne j}\\bigl((u_i - C_{ij}) / \\tau\\bigr)$ and rescales each column to 1.000; rows now range ${fmtCell(rowMin)} to ${fmtCell(rowMax)}. Fixing the columns unbalances the rows.`
    }
    case 'sweep-end':
      return `After ${SINKHORN_SWEEPS} sweeps (the row then column pair applied ${SINKHORN_SWEEPS} times) at $\\tau = ${fmtTau(frame.tau!)}$, $M$ is doubly stochastic: every row and column sums to 1.000 and the largest entry is ${fmtCell(m!.max)}. $M$ is now a point inside the Birkhoff polytope, still nearly uniform.`
    case 'temp-step': {
      const stepNumber = (frame.step ?? 0) + 1
      if (frame.step === SNAPSHOT_STEPS.hot) {
        return `This frame places the frame 4 matrix on the cooling curve at step ${stepNumber} of ${TAU_STEPS} ($\\tau = ${fmtTau(frame.tau!)}$); the matrix is unchanged.`
      }
      if (frame.step === SNAPSHOT_STEPS.warm) {
        return `Step ${stepNumber} of ${TAU_STEPS} ($\\tau = ${fmtTau(frame.tau!)}$): the three cluster blocks dominate. The largest entry is ${fmtCell(m!.max)} and the largest cross-cluster entry is ${fmtCell(crossClusterMax(m!.values))}.`
      }
      return `Step ${stepNumber} of ${TAU_STEPS} ($\\tau = ${fmtTau(frame.tau!)}$): the $\\{0,1,2\\}$ and $\\{3,4,5\\}$ entries read ${fmtCell(m!.values[0][1])} and $\\{6,7\\}$ reads ${fmtCell(m!.values[6][7])}$. The matrix is still not a permutation.`
    }
    case 'tie': {
      const [a, b] = frame.tieCells
      const tie = fmtCell(frame.tieValue)
      const diff = frame.tieDiff
      const diffText = diff === 0 ? '0' : diff.toExponential(1)
      const hub = a[0]
      const optA = a[1]
      const optB = b[1]
      const orientA = `${hub} \\to ${optA} \\to ${optB}`
      const orientB = `${hub} \\to ${optB} \\to ${optA}`
      return `$M_{${a[0]},${a[1]}}$ and $M_{${b[0]},${b[1]}}$ both read $${tie}$ and differ by $${diffText}$, below the $10^{-9}$ snap threshold, so the two orientations are an exact tie. Symmetric distances make the two directions of each 3-city block tied; for $C_2$, $M_{C_2} = ${tie} \\cdot P(${orientA}) + ${tie} \\cdot P(${orientB})$. An assignment score sums the selected $M$ entries over all rows. Both 3-city blocks, $C_1$ and $C_2$, have two directions, while the 2-city block $C_3$ has one, so ${frame.tiedCoverCount} cycle covers tie for the maximum assignment score $${fmtCell(frame.maxScore)}$. The tie-break comparison holds $C_1$ fixed and flips only $C_2$. ${modeRule(payoff.mode)} Neither direction is more correct than the other; both have the same assignment score and cover cost.`
    }
    case 'cover': {
      const ar = frame.coverArith!
      const succ = frame.succ!.join(',')
      const lengths = frame.cycles!.map((c) => c.length).join(' + ')
      return `Rounding picks one corner: the cycle cover ${succ} with ${frame.cycles!.length} cycles (${lengths}) and cover cost ${fmtCost(frame.cost!)}. ${arithWithNote(coverArithmetic(ar.c1, ar.c2, ar.c3, ar.total), ar.note)}. ${fmtCost(frame.cost!)} is below the optimum ${fmtCost(payoff.optimum)} because ${frame.cycles!.length} subtours are not one tour.`
    }
    case 'merge-candidates': {
      const winner = frame.preview!
      const line = mergeArithmetic(
        winner.dA,
        winner.dB,
        winner.rA,
        winner.rB,
        winner.delta,
      )
      return `before merge ${frame.mergeNumber}: the patcher scans cycle pairs, then cities in successor order, and keeps the first strict minimum Delta. The cheapest swap is ${swapText(winner.a, winner.b)}, ${arithWithNote(line, winner.note)}. The table lists the ${frame.candidates!.rows.length} cheapest of ${frame.candidates!.total} candidates.`
    }
    case 'merge-applied': {
      const app = frame.applied!
      const line = mergeArithmetic(app.dA, app.dB, app.rA, app.rB, app.delta)
      const oneTour = frame.cycles!.length === 1
      const outcome = oneTour
        ? `one tour, merges ${frame.merges}`
        : `${frame.cycles!.length} cycles, merges ${frame.merges}`
      return `after merge ${frame.mergeNumber}: swap the successors of ${app.a} and ${app.b}, replacing ${removedText(app)} with ${addedText(app)}. ${arithWithNote(line, app.note)}. Cost ${fmtCost(frame.cost!)}, ${outcome}. No cycle was reversed.`
    }
    case 'final': {
      const areas = frame.signedAreas!
      const c2 = payoff.c2
      const c2Text = c2.join(' \\to ')
      const c2ReverseText = [c2[0], ...c2.slice(1).reverse()].join(' \\to ')
      const reversed = areas.c2 < 0
      if (reversed) {
        return `A successor swap keeps every cycle's direction. ${outcomeNote(areas)}. $${c2Text}$ cannot become $${c2ReverseText}$, and Softassign ships no 2-opt polish that could reverse the segment.`
      }
      const reachedOptimum = Math.abs(payoff.gapAbs) < 1e-9
      if (reachedOptimum) {
        return `A successor swap keeps every cycle's direction. The merges reached the optimum here without reversing a cycle, because ${outcomeNote(areas)}.`
      }
      return `A successor swap keeps every cycle's direction. ${outcomeNote(areas)}.`
    }
    default:
      return ''
  }
}

export function frameSummary(frame: Frame, payoff: FinalPayoff): string {
  const stage = `Stage ${frame.stage} of 5, ${STAGE_NAMES[frame.stage]}.`
  let event = ''
  let values = ''
  switch (frame.kind) {
    case 'permutation':
      event = 'Permutation matrix P.'
      values = `cost ${fmtCost(frame.cost ?? 0)}.`
      break
    case 'row-pass':
      event = 'Sweep 1 row pass.'
      values = `tau ${fmtTau(frame.tau!)}, max ${fmtCell(frame.matrix!.max)}.`
      break
    case 'col-pass':
      event = 'Sweep 1 column pass.'
      values = `tau ${fmtTau(frame.tau!)}, max ${fmtCell(frame.matrix!.max)}.`
      break
    case 'sweep-end':
      event = `After sweep ${SINKHORN_SWEEPS}.`
      values = `tau ${fmtTau(frame.tau!)}, max ${fmtCell(frame.matrix!.max)}.`
      break
    case 'temp-step':
      event = `Temperature step ${(frame.step ?? 0) + 1} of ${TAU_STEPS}.`
      values = `tau ${fmtTau(frame.tau!)}, max ${fmtCell(frame.matrix!.max)}.`
      break
    case 'tie':
      event = 'The direction tie.'
      values = `${frame.tiedCoverCount} tied covers at score ${fmtCell(frame.maxScore)}.`
      break
    case 'cover':
      event = 'The cycle cover.'
      values = `cost ${fmtCost(frame.cost!)}, ${frame.cycles!.length} cycles.`
      break
    case 'merge-candidates': {
      const winner = frame.preview!
      event = `Merge ${frame.mergeNumber} candidates.`
      values = `cheapest ${swapText(winner.a, winner.b)}, Delta ${fmtDelta2(winner.delta)}.`
      break
    }
    case 'merge-applied': {
      const app = frame.applied!
      event = `Merge ${frame.mergeNumber} applied.`
      values = `${swapText(app.a, app.b)}, Delta ${fmtDelta2(app.delta)}, cost ${fmtCost(frame.cost!)}.`
      break
    }
    case 'final':
      event = 'Final tour.'
      values = `${fmtCost(payoff.finalCost)} vs optimum ${fmtCost(payoff.optimum)}, ${fmtDelta(payoff.gapAbs)}, ${fmtPct(payoff.gapPct)}.`
      break
  }
  return `${stage} ${event} ${values}`
}

/** The inspected-row sentence appended to the live summary. */
export function candidateSummary(row: MergeCandidate): string {
  return ` Inspecting swap ${swapText(row.a, row.b)}: ${removedText(row)} to ${addedText(row)}, Delta ${fmtDelta2(row.delta)}.`
}
