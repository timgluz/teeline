// Pure simulation for the Guided Local Search (GLS) explainer.
//
// This is a teaching model, not a second solver path. It owns one pinned 10-city
// instance that starts from a 2-opt local optimum, and mirrors the shipped solver's
// rules (`src/tsp/guided_local_search.rs`): best-improvement 2-opt over the same
// 35-move set with the `(i, j)` tie-break, the tie-all maximum-utility penalty rule,
// `lambda = alpha * g / n` computed after penalizing, the strict `argmin_g` best
// update, and an unpenalized full-scan polish. The fixture and every trace value are
// pinned in `design.md` Decision 3; `gls-algo.test.ts` asserts every invariant.

export const CITIES: [number, number][] = [
  [260, 195], // 0
  [150, 225], // 1
  [215, 90], // 2
  [105, 35], // 3
  [115, 165], // 4
  [65, 120], // 5
  [250, 130], // 6
  [40, 215], // 7
  [135, 70], // 8
  [175, 115], // 9
]

export const S0 = [0, 9, 4, 1, 7, 5, 3, 8, 2, 6]
export const N = S0.length

export const DEFAULT_ALPHA = 0.3
export const ALPHA_MIN = 0.1
export const ALPHA_MAX = 0.8
export const ALPHA_STEP = 0.05
export const EPOCHS = 6

/** Acceptance threshold, shared with `two_opt` / `guided_local_search`. */
const IMPROVEMENT_EPS = 1e-9

/** A city pair keyed with the smaller id first. */
export type CityPair = readonly [number, number]

/** Penalty map keyed by the unordered city pair `"min-max"`. */
export type PenaltyMap = Record<string, number>

export type DistFn = (a: number, b: number) => number

export function edgeKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`
}

export function makePair(a: number, b: number): CityPair {
  return a < b ? [a, b] : [b, a]
}

export function penaltyOf(penalty: PenaltyMap, a: number, b: number): number {
  return penalty[edgeKey(a, b)] ?? 0
}

export function dist(a: number, b: number): number {
  const [ax, ay] = CITIES[a]
  const [bx, by] = CITIES[b]
  return Math.hypot(bx - ax, by - ay)
}

export function tourCost(tour: number[], distFn: DistFn = dist): number {
  let total = 0
  for (let i = 0; i < tour.length; i++) {
    total += distFn(tour[i], tour[(i + 1) % tour.length])
  }
  return total
}

export function tourEdges(tour: number[]): CityPair[] {
  const out: CityPair[] = []
  for (let i = 0; i < tour.length; i++) {
    out.push(makePair(tour[i], tour[(i + 1) % tour.length]))
  }
  return out
}

/** One 2-opt move evaluated against a penalty map (no `lambda` yet). */
export interface RawMove {
  i: number
  j: number
  removed: [CityPair, CityPair]
  added: [CityPair, CityPair]
  deltaG: number
  deltaP: number
}

function moveDeltaP(
  move: { removed: [CityPair, CityPair]; added: [CityPair, CityPair] },
  penalty: PenaltyMap,
): number {
  const [r1, r2] = move.removed
  const [a1, a2] = move.added
  return (
    penaltyOf(penalty, a1[0], a1[1]) +
    penaltyOf(penalty, a2[0], a2[1]) -
    penaltyOf(penalty, r1[0], r1[1]) -
    penaltyOf(penalty, r2[0], r2[1])
  )
}

/**
 * Every 2-opt move for a tour: position pairs `i` in `0..n`, `j` in `i+2..n`,
 * skipping the closing-edge pair `(0, n-1)`. For `n = 10` this is 35 moves. Each
 * move reports the removed and added pair keys, `Delta g`, and `Delta p`.
 */
export function enumerateMoves(
  tour: number[],
  penalty: PenaltyMap,
  distFn: DistFn = dist,
): RawMove[] {
  const n = tour.length
  const out: RawMove[] = []
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      const iNext = (i + 1) % n
      const jNext = (j + 1) % n
      const a = tour[i]
      const b = tour[iNext]
      const c = tour[j]
      const d = tour[jNext]
      const deltaG = distFn(a, c) + distFn(b, d) - distFn(a, b) - distFn(c, d)
      const removed: [CityPair, CityPair] = [makePair(a, b), makePair(c, d)]
      const added: [CityPair, CityPair] = [makePair(a, c), makePair(b, d)]
      out.push({
        i,
        j,
        removed,
        added,
        deltaG,
        deltaP: moveDeltaP({ removed, added }, penalty),
      })
    }
  }
  return out
}

/** A move with its augmented-cost delta resolved for a fixed `lambda`. */
export interface MoveInfo {
  i: number
  j: number
  removed: [CityPair, CityPair]
  added: [CityPair, CityPair]
  deltaG: number
  deltaP: number
  deltaH: number
}

function isBetterMove(
  deltaH: number,
  i: number,
  j: number,
  best: MoveInfo | null,
): boolean {
  if (best === null) return true
  if (deltaH < best.deltaH - 1e-12) return true
  if (deltaH > best.deltaH + 1e-12) return false
  if (i < best.i) return true
  if (i > best.i) return false
  return j < best.j
}

/**
 * The single best-improvement 2-opt move under `h = g + lambda * sum(p)`, or null.
 * Accepts only `deltaH < -1e-9`, breaks ties by the smallest `(i, j)`.
 */
export function bestImprovingMove(
  tour: number[],
  penalty: PenaltyMap,
  lambda: number,
  distFn: DistFn = dist,
): MoveInfo | null {
  let best: MoveInfo | null = null
  for (const m of enumerateMoves(tour, penalty, distFn)) {
    const deltaH = m.deltaG + lambda * m.deltaP
    if (deltaH >= -IMPROVEMENT_EPS) continue
    if (isBetterMove(deltaH, m.i, m.j, best)) {
      best = {
        i: m.i,
        j: m.j,
        removed: m.removed,
        added: m.added,
        deltaG: m.deltaG,
        deltaP: m.deltaP,
        deltaH,
      }
    }
  }
  return best
}

function reverseSegment(tour: number[], from: number, to: number): void {
  if (from >= to) return
  for (let l = from, r = to; l < r; l++, r--) {
    const tmp = tour[l]
    tour[l] = tour[r]
    tour[r] = tmp
  }
}

export function applyMove(
  tour: number[],
  move: { i: number; j: number },
): number[] {
  const t = tour.slice()
  reverseSegment(t, move.i + 1, move.j)
  return t
}

/** Runs the inner loop under `h` and returns the applied moves. */
export function localSearch(
  tour: number[],
  penalty: PenaltyMap,
  lambda: number,
  distFn: DistFn = dist,
): { moves: MoveInfo[]; endTour: number[] } {
  let t = tour.slice()
  const moves: MoveInfo[] = []
  while (true) {
    const m = bestImprovingMove(t, penalty, lambda, distFn)
    if (!m) break
    t = applyMove(t, m)
    moves.push(m)
  }
  return { moves, endTour: t }
}

export interface UtilityRow {
  edge: CityPair
  length: number
  penalty: number
  utility: number
}

export function utility(length: number, penalty: number): number {
  return length / (1 + penalty)
}

export function computeUtilities(
  tour: number[],
  penalty: PenaltyMap,
  distFn: DistFn = dist,
): UtilityRow[] {
  const out: UtilityRow[] = []
  for (let i = 0; i < tour.length; i++) {
    const a = tour[i]
    const b = tour[(i + 1) % tour.length]
    const pair = makePair(a, b)
    const p = penaltyOf(penalty, a, b)
    const length = distFn(a, b)
    out.push({ edge: pair, length, penalty: p, utility: utility(length, p) })
  }
  return out
}

/**
 * Penalizes every edge whose utility equals the maximum (the tie-all rule), and
 * returns the edges that received `+1` this step.
 */
export function penalizeMaxUtilities(
  utilities: UtilityRow[],
  penalty: PenaltyMap,
): CityPair[] {
  let maxUtility = -Infinity
  for (const u of utilities) if (u.utility > maxUtility) maxUtility = u.utility
  const penalized: CityPair[] = []
  for (const u of utilities) {
    if (u.utility === maxUtility) {
      const key = edgeKey(u.edge[0], u.edge[1])
      penalty[key] = (penalty[key] ?? 0) + 1
      penalized.push(u.edge)
    }
  }
  return penalized
}

export interface OnTourStats {
  sum: number
  count: number
}

export function onTourPenaltyStats(
  tour: number[],
  penalty: PenaltyMap,
): OnTourStats {
  let sum = 0
  let count = 0
  for (const edge of tourEdges(tour)) {
    const p = penaltyOf(penalty, edge[0], edge[1])
    if (p > 0) {
      sum += p
      count++
    }
  }
  return { sum, count }
}

export function totalPenaltyCount(penalty: PenaltyMap): number {
  let total = 0
  for (const key of Object.keys(penalty)) {
    total += penalty[key]
  }
  return total
}

/** The unpenalized polish: best-improvement 2-opt on `tour` with `p = 0`. */
export function polish(
  tour: number[],
  distFn: DistFn = dist,
): { tour: number[]; moves: number; minDeltaG: number } {
  let t = tour.slice()
  let moves = 0
  const empty: PenaltyMap = {}
  while (true) {
    const m = bestImprovingMove(t, empty, 0, distFn)
    if (!m) break
    t = applyMove(t, m)
    moves++
  }
  let minDeltaG = Infinity
  for (const m of enumerateMoves(t, empty, distFn)) {
    if (m.deltaG < minDeltaG) minDeltaG = m.deltaG
  }
  return { tour: t, moves, minDeltaG }
}

// ── Trace ─────────────────────────────────────────────────────────────────────

export interface EpochRecord {
  epoch: number
  utilities: UtilityRow[]
  penalizedEdges: CityPair[]
  lambda: number
  penalty: PenaltyMap
  startTour: number[]
  moves: MoveInfo[]
  afterMoves: number[][]
  g: number
  h: number
  bestG: number
  bestTour: number[]
  onTourSum: number
  onTourCount: number
  totalCount: number
}

export interface Trace {
  s0G: number
  epochs: EpochRecord[]
  bestG: number
  bestTour: number[]
  polishedTour: number[]
  polishedG: number
  polishMoves: number
  polishMinDeltaG: number
  penalty: PenaltyMap
}

export function simulate(alpha: number): Trace {
  let tour = S0.slice()
  const penalty: PenaltyMap = {}
  let bestTour = S0.slice()
  let bestG = tourCost(S0)
  const s0G = bestG

  const epochs: EpochRecord[] = []

  for (let epoch = 1; epoch <= EPOCHS; epoch++) {
    const utilities = computeUtilities(tour, penalty)
    const penalizedEdges = penalizeMaxUtilities(utilities, penalty)
    const lambda = (alpha * tourCost(tour)) / N
    const startTour = tour.slice()
    const penaltySnapshot: PenaltyMap = { ...penalty }

    const { moves, endTour } = localSearch(tour, penalty, lambda)
    tour = endTour
    const afterMoves: number[][] = []
    let cursor = startTour.slice()
    for (const m of moves) {
      cursor = applyMove(cursor, m)
      afterMoves.push(cursor.slice())
    }

    const g = tourCost(tour)
    const onTour = onTourPenaltyStats(tour, penalty)
    const h = g + lambda * onTour.sum
    if (g < bestG - IMPROVEMENT_EPS) {
      bestTour = tour.slice()
      bestG = g
    }

    epochs.push({
      epoch,
      utilities,
      penalizedEdges,
      lambda,
      penalty: penaltySnapshot,
      startTour,
      moves,
      afterMoves,
      g,
      h,
      bestG,
      bestTour: bestTour.slice(),
      onTourSum: onTour.sum,
      onTourCount: onTour.count,
      totalCount: totalPenaltyCount(penalty),
    })
  }

  const polished = polish(bestTour)
  const polishedG = tourCost(polished.tour)

  return {
    s0G,
    epochs,
    bestG,
    bestTour: bestTour.slice(),
    polishedTour: polished.tour,
    polishedG,
    polishMoves: polished.moves,
    polishMinDeltaG: polished.minDeltaG,
    penalty: { ...penalty },
  }
}

// ── Frame model ───────────────────────────────────────────────────────────────

export type Stage = 1 | 2 | 3 | 4 | 5 | 6

export type FrameKind =
  | 'baseline'
  | 'rank'
  | 'penalize'
  | 'lambda'
  | 'move'
  | 'no-move'
  | 'close'
  | 'polish'
  | 'summary'

export type StripVerdict = 'selected' | 'improves-h' | 'rejected'

export const STRIP_VERDICT_LABEL: Record<StripVerdict, string> = {
  selected: 'selected',
  'improves-h': 'improves h, not best',
  rejected: 'rejected',
}

export interface StripRow {
  removed: [CityPair, CityPair]
  added: [CityPair, CityPair]
  deltaG: number
  deltaP: number
  deltaH: number
  verdict: StripVerdict
}

export interface ChartPoint {
  epoch: number
  g: number
  h: number
  best: number
}

export interface FinalPayoff {
  s0G: number
  bestG: number
  polishedG: number
  polishMoves: number
  deltaG: number
  pct: number
}

export type BestVerdict = 'improved' | 'equal' | 'not-below'

export interface Frame {
  stage: Stage
  epoch: number
  kind: FrameKind
  tour: number[]
  penalty: PenaltyMap
  lambda: number
  g: number
  h: number
  bestG: number
  bestTour: number[]
  onTourSum: number
  onTourCount: number
  totalCount: number
  utilities: UtilityRow[] | null
  winner: CityPair[] | null
  move: MoveInfo | null
  strip: StripRow[] | null
  chart: ChartPoint[]
  verdict: BestVerdict | null
  minDeltaH: number | null
  polishMoves: number | null
  polishMinDeltaG: number | null
  /** Optional teaching note (e.g. the Epoch 2 undo comparison). */
  note: string | null
}

/** The four cheapest swaps on `s0`, the candidate strip from Decision 3. */
export const S0_STRIP_MOVES: RawMove[] = enumerateMoves(S0, {})
  .slice()
  .sort((a, b) => a.deltaG - b.deltaG || a.i - b.i || a.j - b.j)
  .slice(0, 4)

/** Builds the four strip rows with verdicts for a penalty map and `lambda`. */
export function stripRows(penalty: PenaltyMap, lambda: number): StripRow[] {
  const best = bestImprovingMove(S0, penalty, lambda)
  const bestKey = best ? `${best.i}-${best.j}` : null
  return S0_STRIP_MOVES.map((m) => {
    const deltaP = moveDeltaP(m, penalty)
    const deltaH = m.deltaG + lambda * deltaP
    let verdict: StripVerdict = 'rejected'
    if (bestKey !== null && `${m.i}-${m.j}` === bestKey) verdict = 'selected'
    else if (deltaH < -IMPROVEMENT_EPS) verdict = 'improves-h'
    return {
      removed: m.removed,
      added: m.added,
      deltaG: m.deltaG,
      deltaP,
      deltaH,
      verdict,
    }
  })
}

// ── Display arithmetic helpers ────────────────────────────────────────────────

/** Formats a signed value to `decimals`, normalizing `-0.0` to `0.0`. */
export function fmtSigned(value: number, decimals: number): string {
  let rounded = Number(value.toFixed(decimals))
  if (Object.is(rounded, -0)) rounded = 0
  const sign = rounded > 0 ? '+' : ''
  return `${sign}${rounded.toFixed(decimals)}`
}

/** `Delta g` / `Delta h` to one decimal with an explicit sign. */
export function fmtDelta1(value: number): string {
  return fmtSigned(value, 1)
}

/**
 * `Delta h` for a move, with enough precision that a nonzero accepted move never
 * displays as `0.0`. A move whose `Delta h` rounds to `0.0` at one decimal but is
 * strictly negative (or positive) shows three decimals instead, so an accepted
 * worse move reads as a genuine negative rather than a tie. Genuine zero final
 * changes still render `0.0`.
 */
export function fmtDeltaH(value: number): string {
  const one = fmtDelta1(value)
  if (one !== '0.0') return one
  const three = fmtSigned(value, 3)
  if (three === '0.000') return '0.0'
  return three
}

/** `lambda` to two decimals. */
export function fmtLambda(value: number): string {
  return value.toFixed(2)
}

/** A signed percentage with one decimal, normalizing `-0.0`. */
export function fmtPercent(value: number): string {
  return `${fmtSigned(value, 1)}%`
}

/** The escape-move arithmetic line: `+20.8 + 24.43 * (-1) = -3.6`. */
export function moveArithmetic(
  deltaG: number,
  lambda: number,
  deltaP: number,
  deltaH: number,
): string {
  return `${fmtDelta1(deltaG)} + ${fmtLambda(lambda)} * (${deltaP}) = ${fmtDeltaH(deltaH)}`
}

// ── Frame construction ────────────────────────────────────────────────────────

function buildChartSeries(trace: Trace): ChartPoint[] {
  const series: ChartPoint[] = [
    { epoch: 0, g: trace.s0G, h: trace.s0G, best: trace.s0G },
  ]
  for (const e of trace.epochs) {
    series.push({ epoch: e.epoch, g: e.g, h: e.h, best: e.bestG })
  }
  return series
}

interface FrameOpts {
  stage: Stage
  epoch: number
  kind: FrameKind
  tour: number[]
  penalty: PenaltyMap
  lambda: number
  bestTour: number[]
  bestG: number
  utilities?: UtilityRow[] | null
  winner?: CityPair[] | null
  move?: MoveInfo | null
  strip?: StripRow[] | null
  verdict?: BestVerdict | null
  minDeltaH?: number | null
  polishMoves?: number | null
  polishMinDeltaG?: number | null
  note?: string | null
  /** Number of completed epochs the chart shows; defaults to the frame's epoch. */
  chartUpTo?: number
}

function buildFrame(opts: FrameOpts, chart: ChartPoint[]): Frame {
  const g = tourCost(opts.tour)
  const onTour = onTourPenaltyStats(opts.tour, opts.penalty)
  const h = g + opts.lambda * onTour.sum
  const chartUpTo = opts.chartUpTo ?? opts.epoch
  return {
    stage: opts.stage,
    epoch: opts.epoch,
    kind: opts.kind,
    tour: opts.tour.slice(),
    penalty: { ...opts.penalty },
    lambda: opts.lambda,
    g,
    h,
    bestG: opts.bestG,
    bestTour: opts.bestTour.slice(),
    onTourSum: onTour.sum,
    onTourCount: onTour.count,
    totalCount: totalPenaltyCount(opts.penalty),
    utilities: opts.utilities ? opts.utilities.map((u) => ({ ...u })) : null,
    winner: opts.winner ?? null,
    move: opts.move ?? null,
    strip: opts.strip ?? null,
    chart: chart.slice(0, chartUpTo + 1),
    verdict: opts.verdict ?? null,
    minDeltaH: opts.minDeltaH ?? null,
    polishMoves: opts.polishMoves ?? null,
    polishMinDeltaG: opts.polishMinDeltaG ?? null,
    note: opts.note ?? null,
  }
}

function bestVerdict(g: number, prevBestG: number): BestVerdict {
  if (g < prevBestG - IMPROVEMENT_EPS) return 'improved'
  if (g <= prevBestG + IMPROVEMENT_EPS) return 'equal'
  return 'not-below'
}

/** The smallest `deltaH` over every 2-opt move under a penalty map and `lambda`. */
function minDeltaH(
  tour: number[],
  penalty: PenaltyMap,
  lambda: number,
): number {
  let best = Infinity
  for (const m of enumerateMoves(tour, penalty)) {
    const dh = m.deltaG + lambda * moveDeltaP(m, penalty)
    if (dh < best) best = dh
  }
  return best
}

function pairText(p: CityPair): string {
  return `(${p[0]},${p[1]})`
}

/**
 * The Epoch 2 undo comparison: the reverse of Epoch 1's escape, evaluated under
 * Epoch 2's penalty map, loses to Epoch 2's actual first move because removing
 * `(0,2)` refunds `lambda` while re-adding `(0,9)` charges it back.
 */
function epoch2UndoNote(e1: EpochRecord, e2: EpochRecord): string {
  const escape = e1.moves[0]
  if (!escape) return ''
  const undo = { removed: escape.added, added: escape.removed }
  const undoDeltaP = moveDeltaP(undo, e2.penalty)
  const undoDeltaH = -escape.deltaG + e2.lambda * undoDeltaP
  const winner = e2.moves[0]
  const base = `Undoing Epoch 1 (re-adding ${pairText(escape.removed[0])} and ${pairText(escape.removed[1])}) scores only ${fmtDelta1(undoDeltaH)}: removing the penalized ${pairText(escape.added[0])} refunds lambda, but re-adding the penalized ${pairText(escape.removed[0])} charges it back (Delta p = 0).`
  if (!winner) return base
  return `${base} The chosen move scores ${fmtDelta1(winner.deltaH)} and wins.`
}

export function buildFrames(alpha: number): {
  frames: Frame[]
  payoff: FinalPayoff
} {
  const trace = simulate(alpha)
  const chart = buildChartSeries(trace)
  const frames: Frame[] = []

  // Stage 1: baseline local optimum.
  frames.push(
    buildFrame(
      {
        stage: 1,
        epoch: 0,
        kind: 'baseline',
        tour: S0,
        penalty: {},
        lambda: 0,
        bestTour: S0,
        bestG: trace.s0G,
        strip: stripRows({}, 0),
      },
      chart,
    ),
  )

  // Stage 2: rank then penalize (Epoch 1's penalty step).
  const e1 = trace.epochs[0]
  frames.push(
    buildFrame(
      {
        stage: 2,
        epoch: 1,
        kind: 'rank',
        tour: S0,
        penalty: {},
        lambda: 0,
        bestTour: S0,
        bestG: trace.s0G,
        utilities: e1.utilities,
        winner: e1.penalizedEdges,
        chartUpTo: 0,
      },
      chart,
    ),
  )
  frames.push(
    buildFrame(
      {
        stage: 2,
        epoch: 1,
        kind: 'penalize',
        tour: S0,
        penalty: e1.penalty,
        lambda: 0,
        bestTour: S0,
        bestG: trace.s0G,
        utilities: e1.utilities,
        winner: e1.penalizedEdges,
        chartUpTo: 0,
      },
      chart,
    ),
  )

  // Stage 3: lambda and the penalty field.
  frames.push(
    buildFrame(
      {
        stage: 3,
        epoch: 1,
        kind: 'lambda',
        tour: S0,
        penalty: e1.penalty,
        lambda: e1.lambda,
        bestTour: S0,
        bestG: trace.s0G,
        strip: stripRows(e1.penalty, e1.lambda),
        chartUpTo: 0,
      },
      chart,
    ),
  )

  // Stage 4: Epoch 1's moves (or a no-move frame) then a close frame. The best
  // before Epoch 1 is s0, so the in-progress frames show s0 as best; only the
  // close frame applies Epoch 1's best update.
  const e1PrevBest = trace.s0G
  if (e1.moves.length > 0) {
    for (let k = 0; k < e1.moves.length; k++) {
      frames.push(
        buildFrame(
          {
            stage: 4,
            epoch: 1,
            kind: 'move',
            tour: e1.afterMoves[k],
            penalty: e1.penalty,
            lambda: e1.lambda,
            bestTour: S0,
            bestG: trace.s0G,
            move: e1.moves[k],
            strip: stripRows(e1.penalty, e1.lambda),
            chartUpTo: 0,
          },
          chart,
        ),
      )
    }
  } else {
    frames.push(
      buildFrame(
        {
          stage: 4,
          epoch: 1,
          kind: 'no-move',
          tour: e1.startTour,
          penalty: e1.penalty,
          lambda: e1.lambda,
          bestTour: S0,
          bestG: trace.s0G,
          strip: stripRows(e1.penalty, e1.lambda),
          minDeltaH: minDeltaH(S0, e1.penalty, e1.lambda),
          chartUpTo: 0,
        },
        chart,
      ),
    )
  }
  frames.push(
    buildFrame(
      {
        stage: 4,
        epoch: 1,
        kind: 'close',
        tour:
          e1.afterMoves.length > 0
            ? e1.afterMoves[e1.afterMoves.length - 1]
            : e1.startTour,
        penalty: e1.penalty,
        lambda: e1.lambda,
        bestTour: e1.bestTour,
        bestG: e1.bestG,
        verdict: bestVerdict(e1.g, e1PrevBest),
        chartUpTo: 1,
      },
      chart,
    ),
  )

  // Stage 5: epochs 2 to 6, one penalty frame, one move frame per move, one close
  // frame. The in-progress penalty and move frames carry the previous epoch's
  // best (the update has not happened yet); only the close frame applies it.
  for (let idx = 1; idx < trace.epochs.length; idx++) {
    const e = trace.epochs[idx]
    const prev = trace.epochs[idx - 1]
    const prevBestG = prev.bestG
    const prevBestTour = prev.bestTour
    frames.push(
      buildFrame(
        {
          stage: 5,
          epoch: e.epoch,
          kind: 'penalize',
          tour: e.startTour,
          penalty: e.penalty,
          lambda: e.lambda,
          bestTour: prevBestTour,
          bestG: prevBestG,
          utilities: e.utilities,
          winner: e.penalizedEdges,
          chartUpTo: e.epoch - 1,
        },
        chart,
      ),
    )
    for (let k = 0; k < e.moves.length; k++) {
      frames.push(
        buildFrame(
          {
            stage: 5,
            epoch: e.epoch,
            kind: 'move',
            tour: e.afterMoves[k],
            penalty: e.penalty,
            lambda: e.lambda,
            bestTour: prevBestTour,
            bestG: prevBestG,
            move: e.moves[k],
            note:
              idx === 1 && k === 0 ? epoch2UndoNote(trace.epochs[0], e) : null,
            chartUpTo: e.epoch - 1,
          },
          chart,
        ),
      )
    }
    frames.push(
      buildFrame(
        {
          stage: 5,
          epoch: e.epoch,
          kind: 'close',
          tour:
            e.afterMoves.length > 0
              ? e.afterMoves[e.afterMoves.length - 1]
              : e.startTour,
          penalty: e.penalty,
          lambda: e.lambda,
          bestTour: e.bestTour,
          bestG: e.bestG,
          verdict: bestVerdict(e.g, prevBestG),
          chartUpTo: e.epoch,
        },
        chart,
      ),
    )
  }

  // Stage 6: polish then summary (lambda = 0, h = g, post-run penalty retained).
  frames.push(
    buildFrame(
      {
        stage: 6,
        epoch: EPOCHS,
        kind: 'polish',
        tour: trace.polishedTour,
        penalty: trace.penalty,
        lambda: 0,
        bestTour: trace.polishedTour,
        bestG: trace.polishedG,
        polishMoves: trace.polishMoves,
        polishMinDeltaG: trace.polishMinDeltaG,
      },
      chart,
    ),
  )
  frames.push(
    buildFrame(
      {
        stage: 6,
        epoch: EPOCHS,
        kind: 'summary',
        tour: trace.polishedTour,
        penalty: trace.penalty,
        lambda: 0,
        bestTour: trace.polishedTour,
        bestG: trace.polishedG,
      },
      chart,
    ),
  )

  const payoff: FinalPayoff = {
    s0G: trace.s0G,
    bestG: trace.bestG,
    polishedG: trace.polishedG,
    polishMoves: trace.polishMoves,
    deltaG: trace.polishedG - trace.s0G,
    pct: ((trace.polishedG - trace.s0G) / trace.s0G) * 100,
  }

  return { frames, payoff }
}

/** All slider values, `0.10..0.80` step `0.05`. */
export function sliderValues(): number[] {
  const out: number[] = []
  for (let v = ALPHA_MIN; v <= ALPHA_MAX + 1e-9; v += ALPHA_STEP) {
    out.push(Number(v.toFixed(2)))
  }
  return out
}

/**
 * The exact optimum of the pinned 10 cities, by brute force over every distinct
 * Hamiltonian tour (city 0 fixed, so 9! orders; reverse duplicates double the work
 * but not the minimum). The explainer compares the polished cost against this
 * rather than claiming "exact optimum" unconditionally.
 */
export function bruteForceOptimum(distFn: DistFn = dist): number {
  const rest = S0.slice(1)
  let best = Infinity
  const permute = (arr: number[], l: number): void => {
    if (l === arr.length) {
      const cost = tourCost([0, ...arr], distFn)
      if (cost < best) best = cost
      return
    }
    for (let i = l; i < arr.length; i++) {
      ;[arr[l], arr[i]] = [arr[i], arr[l]]
      permute(arr, l + 1)
      ;[arr[l], arr[i]] = [arr[i], arr[l]]
    }
  }
  permute(rest, 0)
  return best
}

/** The pinned instance's optimum, computed once at module load. */
export const OPTIMUM = bruteForceOptimum()
