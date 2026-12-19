// Pure simulation logic for the POPMUSIC explainer.
//
// This is a teaching model, not a second solver path. It owns one pinned
// 16-city cyclic tour and mirrors the solver's window scan (src/tsp/popmusic.rs
// and src/tsp/held_karp.rs): `ceil(n / R)` window starts per offset, offsets
// `[0, R/2]`, a fixed-endpoint Held–Karp path DP with the solver's local
// indexing (interior `0..m-1`, start `m`, end `m+1`) and first-strict-`<`
// tie-breaking in both the forward pass and the reconstruction, the
// left-to-right `f64` current sum, the identity check, and the `1e-6` relative
// tolerance. Distances stay `f64` here while the solver widens its `f32` window
// matrix; design Decision 3 explains why that cannot change a verdict on the
// pinned fixture. The fixture is pinned in `design.md` Decision 3, and
// `popmusic-algo.test.ts` asserts every invariant.

export interface Pt {
  x: number
  y: number
}

// Pinned 16-city layout (SVG units, viewBox about 320 x 260). The order is the
// city index. The cities lie on a jittered ellipse in ring order.
export const CITIES: Pt[] = [
  { x: 160.0, y: 25.0 }, // 0
  { x: 207.8, y: 36.9 }, // 1
  { x: 254.7, y: 53.5 }, // 2
  { x: 277.7, y: 90.6 }, // 3
  { x: 292.6, y: 130.0 }, // 4
  { x: 276.5, y: 169.0 }, // 5
  { x: 255.6, y: 207.2 }, // 6
  { x: 209.3, y: 226.0 }, // 7
  { x: 160.0, y: 236.1 }, // 8
  { x: 112.7, y: 222.2 }, // 9
  { x: 65.3, y: 206.5 }, // 10
  { x: 42.3, y: 169.4 }, // 11
  { x: 27.4, y: 130.0 }, // 12
  { x: 43.5, y: 91.0 }, // 13
  { x: 68.1, y: 55.8 }, // 14
  { x: 108.8, y: 30.1 }, // 15
]

export const N_CITIES = CITIES.length

// Seed tour (cyclic). It has exactly two crossings: `1–3 × 2–4` (inside W0)
// and `10–12 × 11–13` (on the W6/W12 seam).
export const SEED_TOUR: number[] = [
  0, 1, 3, 2, 4, 5, 6, 7, 8, 9, 10, 12, 11, 13, 14, 15,
]

// Teaching window length. Production uses `DEFAULT_WINDOW = 14`; the explainer
// pins `R = 6` so a window has only 4 interior cities (4 · 2^4 = 64 DP states).
export const R = 6
export const HALF_SHIFT = R / 2
export const OFFSETS = [0, HALF_SHIFT] as const
export const MAX_PASSES = 4
export const EPS_FACTOR = 1e-6
export const PRODUCTION_R = 14

export type ScanMode = 'both' | 'offset0'
export type Verdict = 'splice' | 'unchanged' | 'within-eps'
export type StageId = 1 | 2 | 3 | 4 | 5
export type Edge = readonly [number, number]

export interface WindowLayout {
  pass: number
  offset: number
  start: number
  cities: number[] // full window [u, interior..., v]
  u: number // pinned first endpoint
  v: number // pinned last endpoint
  interior: number[] // R - 2 interior city ids, current order
}

export interface WindowEval extends WindowLayout {
  current: number
  candidate: number
  order: number[] // DP interior order as local indices
  delta: number
  eps: number
  identity: boolean
  verdict: Verdict
  changed: boolean
  interiorAfter: number[] // interior city ids after the splice
  removedEdges: Edge[]
  addedEdges: Edge[]
}

export interface Slot {
  start: number
  offset: number
  u: number
  v: number
  interior: number[]
  eval: WindowEval | null
}

export type FrameKind =
  'seed' | 'pin' | 'window' | 'seam-summary' | 'half-shift-disabled' | 'stop'

export interface Frame {
  stage: StageId
  kind: FrameKind
  pass: number | null
  offset: number | null
  window: WindowEval | null
  pinned: WindowLayout | null
  slots: Slot[]
  tour: number[]
  tourBefore: number[]
  splices: number
  total: number
  seamPresent: boolean
  copy: string
}

export function makeEdge(u: number, v: number): Edge {
  return u < v ? [u, v] : [v, u]
}

export function edgeKey(e: Edge): string {
  return `${e[0]}-${e[1]}`
}

export function dist(i: number, j: number): number {
  return Math.hypot(CITIES[j].x - CITIES[i].x, CITIES[j].y - CITIES[i].y)
}

function distCoords(coords: Pt[], i: number, j: number): number {
  return Math.hypot(coords[j].x - coords[i].x, coords[j].y - coords[i].y)
}

export function tourEdges(tour: number[]): Edge[] {
  const out: Edge[] = []
  for (let i = 0; i < tour.length; i++) {
    out.push(makeEdge(tour[i], tour[(i + 1) % tour.length]))
  }
  return out
}

export function tourLength(tour: number[]): number {
  let total = 0
  for (let i = 0; i < tour.length; i++) {
    total += dist(tour[i], tour[(i + 1) % tour.length])
  }
  return total
}

function orientation(a: Pt, b: Pt, c: Pt): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
}

function onSegment(a: Pt, b: Pt, c: Pt): boolean {
  return (
    Math.min(a.x, b.x) <= c.x &&
    c.x <= Math.max(a.x, b.x) &&
    Math.min(a.y, b.y) <= c.y &&
    c.y <= Math.max(a.y, b.y)
  )
}

/** True when two segments properly or improperly intersect (general position). */
export function segmentsCross(p1: Pt, p2: Pt, q1: Pt, q2: Pt): boolean {
  const d1 = orientation(q1, q2, p1)
  const d2 = orientation(q1, q2, p2)
  const d3 = orientation(p1, p2, q1)
  const d4 = orientation(p1, p2, q2)
  if (
    ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
    ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
  ) {
    return true
  }
  if (d1 === 0 && onSegment(q1, q2, p1)) return true
  if (d2 === 0 && onSegment(q1, q2, p2)) return true
  if (d3 === 0 && onSegment(p1, p2, q1)) return true
  if (d4 === 0 && onSegment(p1, p2, q2)) return true
  return false
}

export function edgesCross(e1: Edge, e2: Edge): boolean {
  return segmentsCross(
    CITIES[e1[0]],
    CITIES[e1[1]],
    CITIES[e2[0]],
    CITIES[e2[1]],
  )
}

/** Every pair of non-adjacent tour edges that cross. */
export function tourCrossings(tour: number[]): Array<[Edge, Edge]> {
  const edges = tourEdges(tour)
  const n = edges.length
  const out: Array<[Edge, Edge]> = []
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === (i + 1) % n || i === (j + 1) % n) continue
      if (edgesCross(edges[i], edges[j])) out.push([edges[i], edges[j]])
    }
  }
  return out
}

/** Whether the seam crossing `10–12 × 11–13` is still present in the tour. */
export function hasSeamCrossing(tour: number[]): boolean {
  const keys = new Set(tourEdges(tour).map(edgeKey))
  return (
    keys.has(edgeKey(makeEdge(10, 12))) && keys.has(edgeKey(makeEdge(11, 13)))
  )
}

/**
 * Fixed-endpoint Held–Karp path DP. `matrix` is a packed row-major `(m + 2)^2`
 * distance table over local indices: interior `0..m-1`, `m` start, `m + 1` end.
 * Distances are accumulated in `f64`; ties break by first strict `<` in both
 * the forward pass and the reconstruction, matching the solver.
 */
export function heldKarpPath(
  matrix: number[],
  m: number,
): { cost: number; order: number[] } | null {
  const stride = m + 2
  const d = (a: number, b: number): number => matrix[a * stride + b]

  if (m === 0) {
    const cost = d(m, m + 1)
    return Number.isFinite(cost) ? { cost, order: [] } : null
  }

  const states = 1 << m
  const dp = new Float64Array(states * m).fill(Infinity)
  for (let i = 0; i < m; i++) {
    dp[(1 << i) * m + i] = d(m, i)
  }

  for (let mask = 1; mask < states; mask++) {
    for (let last = 0; last < m; last++) {
      if ((mask & (1 << last)) === 0) continue
      const prevMask = mask ^ (1 << last)
      if (prevMask === 0) continue
      let best = Infinity
      for (let prev = 0; prev < m; prev++) {
        if ((prevMask & (1 << prev)) === 0) continue
        const candidate = dp[prevMask * m + prev] + d(prev, last)
        if (candidate < best) best = candidate
      }
      dp[mask * m + last] = best
    }
  }

  const full = states - 1
  let bestCost = Infinity
  let bestLast = -1
  for (let last = 0; last < m; last++) {
    const candidate = dp[full * m + last] + d(last, m + 1)
    if (candidate < bestCost) {
      bestCost = candidate
      bestLast = last
    }
  }
  if (!Number.isFinite(bestCost)) return null

  let last = bestLast
  const order: number[] = []
  let mask = full
  for (;;) {
    order.push(last)
    const prevMask = mask ^ (1 << last)
    if (prevMask === 0) break
    let bestPrev = -1
    let bestPrevCost = Infinity
    for (let prev = 0; prev < m; prev++) {
      if ((prevMask & (1 << prev)) === 0) continue
      const candidate = dp[prevMask * m + prev] + d(prev, last)
      if (candidate < bestPrevCost) {
        bestPrevCost = candidate
        bestPrev = prev
      }
    }
    last = bestPrev
    mask = prevMask
  }
  order.reverse()
  return { cost: bestCost, order }
}

/** The window's city sequence (not evaluated), for the Pin and Cut stage and slots. */
export function windowLayout(
  tour: number[],
  start: number,
  pass: number,
  offset: number,
  windowLen: number = R,
): WindowLayout {
  const n = tour.length
  const cities: number[] = []
  for (let k = 0; k < windowLen; k++) cities.push(tour[(start + k) % n])
  return {
    pass,
    offset,
    start,
    cities,
    u: cities[0],
    v: cities[windowLen - 1],
    interior: cities.slice(1, windowLen - 1),
  }
}

export function openPathEdges(
  u: number,
  interior: number[],
  v: number,
): Edge[] {
  const out: Edge[] = []
  const seq = [u, ...interior, v]
  for (let i = 0; i < seq.length - 1; i++)
    out.push(makeEdge(seq[i], seq[i + 1]))
  return out
}

/**
 * Re-optimizes one window in place. Mirrors `optimize_window`: the interior
 * order is spliced into `tour[start+1 .. start+R-1]`, leaving both endpoints
 * untouched. Returns the full evaluation (verdict, costs, removed/added edges).
 */
export function optimizeWindow(
  tour: number[],
  start: number,
  offset: number,
  pass: number,
  windowLen: number = R,
  coords: Pt[] = CITIES,
): WindowEval {
  const n = tour.length
  const interiorLen = windowLen - 2
  const stride = windowLen

  const cities: number[] = []
  for (let k = 0; k < windowLen; k++) cities.push(tour[(start + k) % n])
  const u = cities[0]
  const v = cities[windowLen - 1]
  const interior = cities.slice(1, windowLen - 1)

  const localCity = (local: number): number => {
    if (local < interiorLen) return cities[local + 1]
    if (local === interiorLen) return cities[0]
    return cities[windowLen - 1]
  }

  const matrix = new Array<number>(stride * stride)
  for (let a = 0; a < stride; a++) {
    const ca = localCity(a)
    for (let b = 0; b < stride; b++) {
      const cb = localCity(b)
      matrix[a * stride + b] = ca === cb ? 0 : distCoords(coords, ca, cb)
    }
  }

  const d = (a: number, b: number): number => matrix[a * stride + b]

  // Current open path, summed in the same left-to-right f64 order the DP uses
  // so an unchanged order compares bit-identically.
  let current = d(interiorLen, 0)
  for (let i = 1; i < interiorLen; i++) current += d(i - 1, i)
  current += d(interiorLen - 1, interiorLen + 1)

  const eps = EPS_FACTOR * Math.max(Math.abs(current), 1)
  const res = heldKarpPath(matrix, interiorLen)
  const removedEdges: Edge[] = []
  const addedEdges: Edge[] = []
  const interiorAfter = interior.slice()

  // Non-finite distances have no finite optimum. Mirror the solver's no-op
  // instead of crashing on a missing result.
  if (!res) {
    return {
      pass,
      offset,
      start,
      cities,
      u,
      v,
      interior,
      current,
      candidate: current,
      order: interior.map((_, i) => i),
      delta: 0,
      eps,
      identity: true,
      verdict: 'unchanged',
      changed: false,
      interiorAfter,
      removedEdges,
      addedEdges,
    }
  }

  const candidate = res.cost
  const order = res.order

  const identity = order.every((local, i) => local === i)

  let verdict: Verdict
  let changed = false

  if (identity) {
    verdict = 'unchanged'
  } else if (candidate >= current - eps) {
    verdict = 'within-eps'
  } else {
    verdict = 'splice'
    changed = true
    for (let i = 0; i < interiorLen; i++) {
      interiorAfter[i] = interior[order[i]]
      tour[(start + 1 + i) % n] = interiorAfter[i]
    }
    const before = openPathEdges(u, interior, v)
    const after = openPathEdges(u, interiorAfter, v)
    const afterKeys = new Set(after.map(edgeKey))
    const beforeKeys = new Set(before.map(edgeKey))
    removedEdges.push(...before.filter((e) => !afterKeys.has(edgeKey(e))))
    addedEdges.push(...after.filter((e) => !beforeKeys.has(edgeKey(e))))
  }

  return {
    pass,
    offset,
    start,
    cities,
    u,
    v,
    interior,
    current,
    candidate,
    order,
    delta: candidate - current,
    eps,
    identity,
    verdict,
    changed,
    interiorAfter,
    removedEdges,
    addedEdges,
  }
}

/** The scan order for a pass: offset 0 windows, then offset R/2 windows. */
export function passWindows(
  mode: ScanMode,
): Array<{ offset: number; start: number }> {
  const startsPerOffset = Math.ceil(N_CITIES / R)
  const out: Array<{ offset: number; start: number }> = []
  for (const offset of OFFSETS) {
    if (mode === 'offset0' && offset !== 0) continue
    for (let k = 0; k < startsPerOffset; k++) {
      out.push({ offset, start: (offset + k * R) % N_CITIES })
    }
  }
  return out
}

function slotList(
  tour: number[],
  mode: ScanMode,
  pass: number,
  evals: WindowEval[],
): Slot[] {
  const byKey = new Map(evals.map((e) => [`${e.offset}:${e.start}`, e]))
  return passWindows(mode).map(({ offset, start }) => {
    const ev = byKey.get(`${offset}:${start}`)
    if (ev) {
      return {
        start,
        offset,
        u: ev.u,
        v: ev.v,
        interior: ev.interior,
        eval: ev,
      }
    }
    const layout = windowLayout(tour, start, pass, offset)
    return {
      start,
      offset,
      u: layout.u,
      v: layout.v,
      interior: layout.interior,
      eval: null,
    }
  })
}

interface EvalEvent {
  pass: number
  offset: number
  start: number
  result: WindowEval
  tourBefore: number[]
  tourAfter: number[]
  splices: number
}

interface RunResult {
  events: EvalEvent[]
  stopPass: number
  converged: boolean
  finalTour: number[]
}

function runEvents(mode: ScanMode): RunResult {
  const tour = [...SEED_TOUR]
  const events: EvalEvent[] = []
  let splices = 0
  let stopPass = MAX_PASSES
  let converged = false

  for (let pass = 1; pass <= MAX_PASSES; pass++) {
    let improved = false
    for (const { offset, start } of passWindows(mode)) {
      const before = [...tour]
      const result = optimizeWindow(tour, start, offset, pass)
      if (result.changed) {
        improved = true
        splices++
      }
      events.push({
        pass,
        offset,
        start,
        result,
        tourBefore: before,
        tourAfter: [...tour],
        splices,
      })
    }
    if (!improved) {
      stopPass = pass
      converged = true
      break
    }
  }
  return { events, stopPass, converged, finalTour: [...tour] }
}

function seedCopy(): string {
  return `Seed tour of ${N_CITIES} cities, total length ${tourLength(SEED_TOUR).toFixed(3)}. POPMUSIC improves an existing tour: a pipeline warm start, or a nearest-neighbour tour when there is none.`
}

function pinCopy(layout: WindowLayout): string {
  const teaching = `${R - 2} \\cdot 2^{${R - 2}} = ${(R - 2) * 2 ** (R - 2)}`
  const production = `${PRODUCTION_R - 2} \\cdot 2^{${PRODUCTION_R - 2}} = ${(PRODUCTION_R - 2) * 2 ** (PRODUCTION_R - 2)}`
  return `Cut one window of $R = ${R}$ out of the cyclic tour. Its endpoints ${layout.u} and ${layout.v} stay pinned; only the interior ${layout.interior.join(', ')} may be reordered, so any interior order keeps a valid cycle. The teaching window has ${R - 2} interior cities ($${teaching}$ DP states), while production $R = ${PRODUCTION_R}$ has ${PRODUCTION_R - 2} interior cities ($${production}$ states).`
}

function windowCopy(result: WindowEval): string {
  const eps = result.eps
  if (result.verdict === 'splice') {
    return `Window W${result.start} (offset ${result.offset}): the DP finds a shorter open path, Δ ${result.delta.toFixed(3)}. Current ${result.current.toFixed(3)} → candidate ${result.candidate.toFixed(3)} (eps ${eps.toExponential(1)}). Spliced.`
  }
  if (result.verdict === 'within-eps') {
    return `Window W${result.start} (offset ${result.offset}): a different order costs ${result.candidate.toFixed(3)}, within eps (${eps.toExponential(1)}) of current ${result.current.toFixed(3)}. Rejected.`
  }
  return `Window W${result.start} (offset ${result.offset}): the DP returns the identity order, so nothing changes. Current ${result.current.toFixed(3)} (eps ${eps.toExponential(1)}).`
}

function seamSummaryCopy(
  tour: number[],
  splices: number,
  evals: WindowEval[],
): string {
  const splicesText = `${splices} splice${splices === 1 ? '' : 's'} so far.`
  if (!hasSeamCrossing(tour)) {
    return `Offset-0 scan complete. The crossing 10–12 × 11–13 is already gone after the offset-0 windows. ${splicesText}`
  }
  const seamWindows = evals.filter(
    (e) => e.offset === 0 && (e.start === 6 || e.start === 12),
  )
  const bothIdentity =
    seamWindows.length === 2 &&
    seamWindows.every((e) => e.verdict === 'unchanged')
  const why = bothIdentity
    ? 'W6 and W12 both returned the identity order, so neither could move its pinned endpoint'
    : 'the offset-0 windows that own the seam did not remove it'
  return `Offset-0 scan complete. The crossing 10–12 × 11–13 on the boundary between windows W6 and W12 survives: ${why}. ${splicesText}`
}

function disabledCopy(tour: number[]): string {
  if (!hasSeamCrossing(tour)) {
    return `Half-shift scan disabled in this mode. The crossing 10–12 × 11–13 was already removed before stage 4.`
  }
  return `Half-shift scan disabled in this mode. The offset-${OFFSETS[1]} scan never runs, so the crossing 10–12 × 11–13 stays on the W6/W12 boundary.`
}

function stopCopy(run: RunResult, other: RunResult, mode: ScanMode): string {
  const total = tourLength(run.finalTour)
  const otherTotal = tourLength(other.finalTour)
  const otherSeam = hasSeamCrossing(other.finalTour)
  const stopped = run.converged
    ? `Pass ${run.stopPass} made zero splices, so the run stops at pass ${run.stopPass} of at most ${MAX_PASSES}.`
    : `Pass ${MAX_PASSES} still made splices, so the run stops at the ${MAX_PASSES}-pass cap.`
  let comparison: string
  if (mode === 'both') {
    comparison = otherSeam
      ? `Without the R/2 scan the same seed stops at ${otherTotal.toFixed(3)} with crossing 10–12 × 11–13 intact; try Offset 0 only.`
      : `Without the R/2 scan the same seed stops at ${otherTotal.toFixed(3)}.`
  } else {
    comparison = otherSeam
      ? `With the R/2 scan the same seed reaches ${otherTotal.toFixed(3)}.`
      : `With the R/2 scan the same seed reaches ${otherTotal.toFixed(3)} and clears crossing 10–12 × 11–13; try Offset 0 + R/2.`
  }
  return `${stopped} Final length ${total.toFixed(3)}. ${comparison}`
}

/** Builds the flat `Frame[]` for a scan mode. Default mode is 16 frames. */
export function buildFrames(mode: ScanMode): Frame[] {
  return framesFromRun(mode, runEvents(mode))
}

function framesFromRun(mode: ScanMode, run: RunResult): Frame[] {
  const { events, stopPass, finalTour } = run
  // The stop copy states the counterfactual, so it needs the other scan mode's
  // result. Both runs are deterministic and tiny (16 cities, R = 6).
  const other = runEvents(mode === 'both' ? 'offset0' : 'both')
  const frames: Frame[] = []

  const seedTour = [...SEED_TOUR]
  const seedTotal = tourLength(seedTour)

  // Stages 1–2 precede any scan and are mode-independent: the slots preview the
  // offset-0 scan's three windows, which are identical in both modes (the
  // `Offset 0 only` mode only removes the later half-shift scan).
  const preScanSlots = (tour: number[]): Slot[] =>
    slotList(tour, 'offset0', 1, [])

  // Stage 1: Seed Tour.
  frames.push({
    stage: 1,
    kind: 'seed',
    pass: null,
    offset: null,
    window: null,
    pinned: null,
    slots: preScanSlots(seedTour),
    tour: [...seedTour],
    tourBefore: [...seedTour],
    splices: 0,
    total: seedTotal,
    seamPresent: hasSeamCrossing(seedTour),
    copy: seedCopy(),
  })

  // Stage 2: Pin and Cut.
  const pinLayout = windowLayout(seedTour, 0, 1, 0)
  frames.push({
    stage: 2,
    kind: 'pin',
    pass: null,
    offset: null,
    window: null,
    pinned: pinLayout,
    slots: preScanSlots(seedTour),
    tour: [...seedTour],
    tourBefore: [...seedTour],
    splices: 0,
    total: seedTotal,
    seamPresent: hasSeamCrossing(seedTour),
    copy: pinCopy(pinLayout),
  })

  // Pass 1 offset 0 -> Stage 3; pass 1 half-shift -> Stage 4; pass >= 2 -> Stage 5.
  const p1o0 = events.filter((e) => e.pass === 1 && e.offset === 0)
  const p1o3 = events.filter((e) => e.pass === 1 && e.offset === OFFSETS[1])
  const later = events.filter((e) => e.pass >= 2)

  const emitWindow = (
    stage: StageId,
    ev: EvalEvent,
    passEvals: WindowEval[],
  ): void => {
    frames.push({
      stage,
      kind: 'window',
      pass: ev.pass,
      offset: ev.offset,
      window: ev.result,
      pinned: null,
      slots: slotList(ev.tourAfter, mode, ev.pass, passEvals),
      tour: [...ev.tourAfter],
      tourBefore: [...ev.tourBefore],
      splices: ev.splices,
      total: tourLength(ev.tourAfter),
      seamPresent: hasSeamCrossing(ev.tourAfter),
      copy: windowCopy(ev.result),
    })
  }

  const p1Evals: WindowEval[] = []
  for (const ev of p1o0) {
    p1Evals.push(ev.result)
    emitWindow(3, ev, p1Evals)
  }

  // Seam summary (Stage 3) after the offset-0 scan.
  const afterOffset0 =
    p1o0.length > 0 ? [...p1o0[p1o0.length - 1].tourAfter] : [...seedTour]
  const splicesAfterOffset0 =
    p1o0.length > 0 ? p1o0[p1o0.length - 1].splices : 0
  frames.push({
    stage: 3,
    kind: 'seam-summary',
    pass: 1,
    offset: 0,
    window: null,
    pinned: null,
    slots: slotList(afterOffset0, mode, 1, p1Evals),
    tour: afterOffset0,
    tourBefore: afterOffset0,
    splices: splicesAfterOffset0,
    total: tourLength(afterOffset0),
    seamPresent: hasSeamCrossing(afterOffset0),
    copy: seamSummaryCopy(afterOffset0, splicesAfterOffset0, p1Evals),
  })

  // Stage 4: the half-shift scan, or a disabled note in Offset-0 only mode.
  if (mode === 'both') {
    for (const ev of p1o3) {
      p1Evals.push(ev.result)
      emitWindow(4, ev, p1Evals)
    }
  } else {
    frames.push({
      stage: 4,
      kind: 'half-shift-disabled',
      pass: 1,
      offset: null,
      window: null,
      pinned: null,
      slots: slotList(afterOffset0, mode, 1, p1Evals),
      tour: afterOffset0,
      tourBefore: afterOffset0,
      splices: splicesAfterOffset0,
      total: tourLength(afterOffset0),
      seamPresent: hasSeamCrossing(afterOffset0),
      copy: disabledCopy(afterOffset0),
    })
  }

  // Stage 5: pass 2 (and any later passes), then the stop frame. The eval list
  // resets per pass so an unevaluated slot never shows the previous pass's
  // verdict.
  let p2Evals: WindowEval[] = []
  let evalPass = -1
  for (const ev of later) {
    if (ev.pass !== evalPass) {
      p2Evals = []
      evalPass = ev.pass
    }
    p2Evals.push(ev.result)
    emitWindow(5, ev, p2Evals)
  }

  const stopEvals = events
    .filter((e) => e.pass === stopPass)
    .map((e) => e.result)
  const finalSplices = events.length > 0 ? events[events.length - 1].splices : 0
  frames.push({
    stage: 5,
    kind: 'stop',
    pass: stopPass,
    offset: null,
    window: null,
    pinned: null,
    slots: slotList(finalTour, mode, stopPass, stopEvals),
    tour: [...finalTour],
    tourBefore: [...finalTour],
    splices: finalSplices,
    total: tourLength(finalTour),
    seamPresent: hasSeamCrossing(finalTour),
    copy: stopCopy(run, other, mode),
  })

  return frames
}

export function simulate(mode: ScanMode): {
  frames: Frame[]
  finalTour: number[]
  finalLength: number
  stopPass: number
  splices: number
} {
  const run = runEvents(mode)
  const frames = framesFromRun(mode, run)
  return {
    frames,
    finalTour: run.finalTour,
    finalLength: tourLength(run.finalTour),
    stopPass: run.stopPass,
    splices:
      run.events.length > 0 ? run.events[run.events.length - 1].splices : 0,
  }
}
