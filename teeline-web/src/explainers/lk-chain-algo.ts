// teeline-web/src/explainers/lk-chain-algo.ts
//
// Pure-TypeScript port of the shipped `lk` solver's sequential LK chain search
// (src/tsp/lin_kernighan.rs): Regime A (`t_break = next[t_next]`), the positive
// gain bound (`EPS = 1e-6`), the forced break, the no-repeated-cities rule, the
// depth limit, and the single-cycle validity check. It also records a trace of
// every probe, push, pop, close test, and validity check so the LK Chain
// explainer can replay one search event by event.
//
// This is a visualisation, not a second solver path: it imports nothing from
// `lk.ts`, `teeline-wasm`, or any generated solver binding.

// ── Pinned fixture ───────────────────────────────────────────────────────────

// 14 cities on a 300 x 300 canvas; index = city id. Coordinates are pinned so the
// depth-1 stall and the depth-5 chain are facts the visitor can re-derive, not
// assertions we paste into copy.
export const CHAIN_CITIES: [number, number][] = [
  [132, 80],
  [150, 179],
  [105, 256],
  [205, 98],
  [76, 138],
  [253, 80],
  [56, 71],
  [167, 122],
  [56, 188],
  [232, 224],
  [199, 256],
  [225, 153],
  [30, 233],
  [129, 216],
]

// The pinned starting tour: a 2-opt local optimum whose depth-1 chain search
// stalls but whose depth-5 chain search improves.
export const CHAIN_START_TOUR = [2, 10, 9, 13, 1, 11, 5, 3, 7, 0, 6, 4, 8, 12]

export const CHAIN_K = 5
export const LK_MAX_DEPTH = 5
export const EPS = 1e-6

// ── Distance helpers ─────────────────────────────────────────────────────────

export function buildDistMatrix(cities: [number, number][]): number[][] {
  const n = cities.length
  return Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) =>
      Math.hypot(cities[i][0] - cities[j][0], cities[i][1] - cities[j][1]),
    ),
  )
}

export function tourDist(tour: number[], dist: number[][]): number {
  const n = tour.length
  let total = 0
  for (let i = 0; i < n; i++) total += dist[tour[i]][tour[(i + 1) % n]]
  return total
}

// Rows of the `k` nearest other cities, ascending distance, ties by city index.
// Matches `CandidateList::build_from_distances` (the fixture has no ties, but the
// 15-city ILS ring does, so the tie-break matters only there).
export function buildCandidates(dist: number[][], k: number): number[][] {
  const n = dist.length
  return Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => j)
      .filter((j) => j !== i)
      .sort((a, b) => dist[i][a] - dist[i][b] || a - b)
      .slice(0, k),
  )
}

// ── Adjacency representation ─────────────────────────────────────────────────

export function flatToNextPrev(tour: number[]): {
  next: number[]
  prev: number[]
} {
  const n = tour.length
  const next = new Array<number>(n).fill(0)
  const prev = new Array<number>(n).fill(0)
  for (let i = 0; i < n; i++) {
    const a = tour[i]
    const b = tour[(i + 1) % n]
    next[a] = b
    prev[b] = a
  }
  return { next, prev }
}

function isTourEdge(
  a: number,
  b: number,
  next: number[],
  prev: number[],
): boolean {
  return next[a] === b || prev[a] === b
}

// ── Chain edge helpers ───────────────────────────────────────────────────────

// Broken edges (removed): (chain[2i], chain[2i+1]) for i = 0..k-1.
export function chainBrokenEdges(chain: number[]): [number, number][] {
  const k = Math.floor(chain.length / 2)
  const edges: [number, number][] = []
  for (let i = 0; i < k; i++) edges.push([chain[2 * i], chain[2 * i + 1]])
  return edges
}

// Added edges: interior (chain[2i+1], chain[2i+2]) for i = 0..k-2, plus the
// closing edge (chain[last], chain[0]).
export function chainAddedEdges(chain: number[]): [number, number][] {
  const k = Math.floor(chain.length / 2)
  const edges: [number, number][] = []
  for (let i = 0; i < k - 1; i++)
    edges.push([chain[2 * i + 1], chain[2 * i + 2]])
  edges.push([chain[chain.length - 1], chain[0]])
  return edges
}

// ── Trace ────────────────────────────────────────────────────────────────────

export type ProbeVerdict =
  'accept' | 'prune' | 'used' | 'tour-edge' | 'break-used'

export interface RootEvent {
  kind: 'root'
  t1: number
  t2: number
  g0: number
}

export interface ProbeEvent {
  kind: 'probe'
  openEnd: number
  candidate: number
  rank: number
  g1: number
  verdict: ProbeVerdict
}

export interface PushEvent {
  kind: 'push'
  a: number
  b: number
  depth: number
  gain: number
  chain: number[]
}

export interface CloseEvent {
  kind: 'close'
  openEnd: number
  t1: number
  closeGain: number
  ok: boolean
  depth: number
  gain: number
  chain: number[]
}

export interface DepthLimitEvent {
  kind: 'depth-limit'
  depth: number
  gain: number
  chain: number[]
}

export interface PopEvent {
  kind: 'pop'
  a: number
  b: number
  depth: number
  gain: number
  chain: number[]
}

export interface ValidateEvent {
  kind: 'validate'
  valid: boolean
  chain: number[]
  cycles: number[][]
}

export type TraceEvent =
  | RootEvent
  | ProbeEvent
  | PushEvent
  | CloseEvent
  | DepthLimitEvent
  | PopEvent
  | ValidateEvent

export interface RunTotals {
  roots: number
  prunes: number
  backtracks: number
  rejected: number
}

export interface LkMoveResult {
  chain: number[] | null
  trace: TraceEvent[]
  totals: RunTotals
}

// ── Chain search (line-for-line port) ────────────────────────────────────────

function findLkChain(
  t1: number,
  tOpen: number,
  gain: number,
  depth: number,
  maxDepth: number,
  chain: number[],
  used: boolean[],
  next: number[],
  prev: number[],
  dist: number[][],
  cand: number[][],
  trace: TraceEvent[],
): boolean {
  if (depth >= 1) {
    const closeGain = gain - dist[tOpen][t1]
    trace.push({
      kind: 'close',
      openEnd: tOpen,
      t1,
      closeGain,
      ok: closeGain > EPS,
      depth,
      gain,
      chain: [...chain],
    })
    if (closeGain > EPS) return true
  }

  if (depth >= maxDepth) {
    trace.push({ kind: 'depth-limit', depth, gain, chain: [...chain] })
    return false
  }

  const row = cand[tOpen]
  for (let rank = 0; rank < row.length; rank++) {
    const tNext = row[rank]
    const g1 = gain - dist[tOpen][tNext]
    if (g1 <= EPS) {
      trace.push({
        kind: 'probe',
        openEnd: tOpen,
        candidate: tNext,
        rank,
        g1,
        verdict: 'prune',
      })
      break
    }
    if (used[tNext]) {
      trace.push({
        kind: 'probe',
        openEnd: tOpen,
        candidate: tNext,
        rank,
        g1,
        verdict: 'used',
      })
      continue
    }
    if (isTourEdge(tOpen, tNext, next, prev)) {
      trace.push({
        kind: 'probe',
        openEnd: tOpen,
        candidate: tNext,
        rank,
        g1,
        verdict: 'tour-edge',
      })
      continue
    }
    const tBreak = next[tNext]
    if (used[tBreak]) {
      trace.push({
        kind: 'probe',
        openEnd: tOpen,
        candidate: tNext,
        rank,
        g1,
        verdict: 'break-used',
      })
      continue
    }
    const g2 = g1 + dist[tNext][tBreak]
    trace.push({
      kind: 'probe',
      openEnd: tOpen,
      candidate: tNext,
      rank,
      g1,
      verdict: 'accept',
    })
    chain.push(tNext)
    used[tNext] = true
    chain.push(tBreak)
    used[tBreak] = true
    trace.push({
      kind: 'push',
      a: tNext,
      b: tBreak,
      depth: depth + 1,
      gain: g2,
      chain: [...chain],
    })
    if (
      findLkChain(
        t1,
        tBreak,
        g2,
        depth + 1,
        maxDepth,
        chain,
        used,
        next,
        prev,
        dist,
        cand,
        trace,
      )
    ) {
      return true
    }
    chain.pop()
    used[tBreak] = false
    chain.pop()
    used[tNext] = false
    trace.push({
      kind: 'pop',
      a: tNext,
      b: tBreak,
      depth,
      gain,
      chain: [...chain],
    })
  }

  return false
}

export function findLkMove(
  tour: number[],
  dist: number[][],
  cand: number[][],
  maxDepth: number,
  positions?: number[],
): LkMoveResult {
  const n = tour.length
  const { next, prev } = flatToNextPrev(tour)
  const rootOrder = positions ?? [...tour]
  const used = new Array<boolean>(n).fill(false)
  const chain: number[] = []
  const trace: TraceEvent[] = []

  for (const t1 of rootOrder) {
    for (const t2 of [next[t1], prev[t1]]) {
      const g0 = dist[t1][t2]
      trace.push({ kind: 'root', t1, t2, g0 })

      chain.length = 0
      chain.push(t1, t2)
      used[t1] = true
      used[t2] = true

      const found = findLkChain(
        t1,
        t2,
        g0,
        0,
        maxDepth,
        chain,
        used,
        next,
        prev,
        dist,
        cand,
        trace,
      )

      if (found) {
        const { valid, cycles } = chainIsValidTour(chain, next, rootOrder)
        trace.push({ kind: 'validate', valid, chain: [...chain], cycles })
        if (valid) {
          return { chain: [...chain], trace, totals: countTotals(trace) }
        }
        // Invalid (subtour): abandon this root, clearing every marked city.
        for (const c of chain) used[c] = false
      } else {
        used[t1] = false
        used[t2] = false
      }
    }
  }

  return { chain: null, trace, totals: countTotals(trace) }
}

function countTotals(trace: TraceEvent[]): RunTotals {
  let roots = 0
  let prunes = 0
  let backtracks = 0
  let rejected = 0
  for (const ev of trace) {
    if (ev.kind === 'root') roots++
    else if (ev.kind === 'probe' && ev.verdict === 'prune') prunes++
    else if (ev.kind === 'pop') backtracks++
    else if (ev.kind === 'validate' && !ev.valid) rejected++
  }
  return { roots, prunes, backtracks, rejected }
}

// ── Validity check ───────────────────────────────────────────────────────────

// The solver's verdict (degree 2 everywhere, then a walk from chain[0] must visit
// all n cities) plus a display-only cycle decomposition. The verdict walk is
// ported unchanged (`prev_c = adj[start][0]; current = adj[start][1]`, count = 1),
// which is correct for the "one cycle of n" decision but undercounts a short
// cycle; the decomposition uses its own walker that counts every city back to
// `start`, so a 3-cycle reports 3 and a 2-cycle reports 2. The decomposition never
// changes the verdict.
export function chainIsValidTour(
  chain: number[],
  next: number[],
  positions: number[],
): { valid: boolean; cycles: number[][] } {
  const n = positions.length
  if (chain.length < 4) return { valid: false, cycles: [] }
  const k = Math.floor(chain.length / 2)

  const prevMap = new Array<number>(n).fill(0)
  for (const c of positions) prevMap[next[c]] = c

  const adj: number[][] = Array.from({ length: n }, () => [])
  for (const c of positions) {
    adj[c].push(prevMap[c])
    adj[c].push(next[c])
  }

  for (let i = 0; i < k; i++) {
    const a = chain[2 * i]
    const b = chain[2 * i + 1]
    adj[a] = adj[a].filter((x) => x !== b)
    adj[b] = adj[b].filter((x) => x !== a)
  }

  for (let i = 0; i < k - 1; i++) {
    const a = chain[2 * i + 1]
    const b = chain[2 * i + 2]
    adj[a].push(b)
    adj[b].push(a)
  }

  const closeA = chain[chain.length - 1]
  const closeB = chain[0]
  adj[closeA].push(closeB)
  adj[closeB].push(closeA)

  for (const c of positions) {
    if (adj[c].length !== 2) {
      return { valid: false, cycles: decomposeCycles(adj, n) }
    }
  }

  const start = chain[0]
  let prevC = adj[start][0]
  let current = adj[start][1]
  let count = 1
  while (current !== start) {
    count += 1
    if (count > n) return { valid: false, cycles: decomposeCycles(adj, n) }
    const nextC = adj[current][0] !== prevC ? adj[current][0] : adj[current][1]
    prevC = current
    current = nextC
  }

  return { valid: count === n, cycles: decomposeCycles(adj, n) }
}

// Display-only cycle decomposition, sorted smallest cycle first. Counts every city
// in a cycle (so a 3-cycle reports 3), unlike the solver verdict walk above.
function decomposeCycles(adj: number[][], n: number): number[][] {
  const visited = new Array<boolean>(n).fill(false)
  const cycles: number[][] = []
  for (let s = 0; s < n; s++) {
    if (visited[s]) continue
    if (adj[s].length !== 2) {
      visited[s] = true
      continue
    }
    const cycle: number[] = []
    let prev = s
    let cur = adj[s][0]
    cycle.push(cur)
    let guard = 0
    while (cur !== s && guard < n + 1) {
      // A non-degree-2 city (or a missing neighbour) means the graph is not a
      // union of cycles, so the partial walk is not a valid cycle to show.
      if (adj[cur] === undefined || adj[cur].length !== 2) {
        cycle.length = 0
        break
      }
      const next = adj[cur][0] !== prev ? adj[cur][0] : adj[cur][1]
      prev = cur
      cur = next
      cycle.push(cur)
      guard++
    }
    if (cycle.length > 0) {
      for (const c of cycle) visited[c] = true
      cycles.push(cycle)
    } else {
      visited[s] = true
    }
  }
  cycles.sort((a, b) => a.length - b.length)
  return cycles
}

// ── Apply and pass ───────────────────────────────────────────────────────────

export function applyLkChain(chain: number[], tour: number[]): number[] {
  const n = tour.length
  const k = Math.floor(chain.length / 2)

  const adj: number[][] = Array.from({ length: n }, () => [])
  for (let i = 0; i < n; i++) {
    const a = tour[i]
    const b = tour[(i + 1) % n]
    adj[a].push(b)
    adj[b].push(a)
  }

  for (let i = 0; i < k; i++) {
    const a = chain[2 * i]
    const b = chain[2 * i + 1]
    adj[a] = adj[a].filter((x) => x !== b)
    adj[b] = adj[b].filter((x) => x !== a)
  }

  for (let i = 0; i < k - 1; i++) {
    const a = chain[2 * i + 1]
    const b = chain[2 * i + 2]
    adj[a].push(b)
    adj[b].push(a)
  }

  const closeA = chain[chain.length - 1]
  const closeB = chain[0]
  adj[closeA].push(closeB)
  adj[closeB].push(closeA)

  const start = tour[0]
  let prevCity = -1
  let current = start
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    out.push(current)
    const nextCity = adj[current].find((x) => x !== prevCity) ?? current
    prevCity = current
    current = nextCity
  }
  return out
}

// One applied chain plus the tour it produced, so callers can highlight each
// chain without re-applying it.
export interface LkPassMove {
  chain: number[]
  tour: number[]
}

// A full local-search pass: repeat findLkMove + applyLkChain until no move, with
// the root order fixed at the start of the pass. Returns the final tour and each
// applied chain plus the intermediate tour it produced (in order).
export function lkPass(
  tour: number[],
  dist: number[][],
  cand: number[][],
  maxDepth: number,
): { tour: number[]; moves: LkPassMove[] } {
  if (tour.length < 4) return { tour: [...tour], moves: [] }
  const positions = [...tour]
  let current = [...tour]
  const moves: LkPassMove[] = []
  while (true) {
    const result = findLkMove(current, dist, cand, maxDepth, positions)
    if (result.chain === null) break
    current = applyLkChain(result.chain, current)
    moves.push({ chain: result.chain, tour: [...current] })
  }
  return { tour: current, moves }
}

// ── Storyboard frames ────────────────────────────────────────────────────────

export type ChainMode = 'lk5' | 'lk1'

export const CHAIN_STAGES = [
  'Break Edge',
  'Candidate & Break',
  'Prune & Backtrack',
  'Extend Chain',
  'Close & Validate',
  'Apply & Compare',
] as const

export interface SkipInfo {
  openEnd: number
  candidate: number
  rank: number
  reason: ProbeVerdict
}

export interface CompareInfo {
  depth1: {
    roots: number
    prunes: number
    backtracks: number
    rejected: number
    length: number
    found: boolean
  }
  depth5: {
    found: boolean
    improvement: number | null
    newLength: number | null
  }
  depth5Rescan: { found: boolean }
}

export interface ChainFrame {
  index: number
  stage: number
  stageName: string
  mode: ChainMode
  chain: number[]
  depth: number
  gain: number
  tour: number[]
  tourLength: number
  rootsTried: number
  prunes: number
  backtracks: number
  rejectedCloses: number
  event: string
  callout: string
  summary: string
  fullTour: boolean
  probeEdge: [number, number] | null
  probeRank: number | null
  probeG1: number | null
  probeVerdict: ProbeVerdict | null
  skipped: SkipInfo[]
  closingEdge: [number, number] | null
  closeGain: number | null
  closeOk: boolean | null
  poppedEdge: [number, number] | null
  valid: boolean | null
  cycles: number[][] | null
  applied: boolean
  newTour: number[] | null
  newLength: number | null
  improvement: number | null
  compare: CompareInfo | null
}

function fmt(x: number): string {
  return x.toFixed(2)
}

// Signed two-decimal formatting, shared with the UI so frame callouts and the
// stats panel always format numbers the same way.
export function fmtSigned(x: number): string {
  if (Math.abs(x) < 0.005) return '0.00'
  return `${x > 0 ? '+' : '-'}${Math.abs(x).toFixed(2)}`
}

interface Counters {
  rootsTried: number
  prunes: number
  backtracks: number
  rejectedCloses: number
}

function stageName(stage: number): string {
  return CHAIN_STAGES[stage - 1] ?? ''
}

function baseFrame(
  mode: ChainMode,
  stage: number,
  event: string,
  chain: number[],
  depth: number,
  gain: number,
  tour: number[],
  tourLength: number,
  counters: Counters,
): ChainFrame {
  return {
    index: 0,
    stage,
    stageName: stageName(stage),
    mode,
    chain,
    depth,
    gain,
    tour,
    tourLength,
    rootsTried: counters.rootsTried,
    prunes: counters.prunes,
    backtracks: counters.backtracks,
    rejectedCloses: counters.rejectedCloses,
    event,
    callout: '',
    summary: '',
    fullTour: false,
    probeEdge: null,
    probeRank: null,
    probeG1: null,
    probeVerdict: null,
    skipped: [],
    closingEdge: null,
    closeGain: null,
    closeOk: null,
    poppedEdge: null,
    valid: null,
    cycles: null,
    applied: false,
    newTour: null,
    newLength: null,
    improvement: null,
    compare: null,
  }
}

function finalize(frames: ChainFrame[]): ChainFrame[] {
  frames.forEach((f, i) => {
    f.index = i + 1
  })
  return frames
}

// ── Shared frame builders ────────────────────────────────────────────────────
//
// Both storyboards walk the same trace and build the same per-event frames; only
// the filtering (lk1 shows only the first root plus rejected closes) and the
// final frames differ. Keeping one copy of each frame builder means a fix like
// the `openEnd` or `valid` correction is made once instead of twice.

interface FrameCtx {
  mode: ChainMode
  start: number[]
  startLength: number
  counters: Counters
}

interface WalkState {
  stage: number
  seenStop: boolean
  seenPop: boolean
  pendingSkips: SkipInfo[]
}

interface ChainState {
  chain: number[]
  depth: number
  gain: number
}

function reasonWord(reason: ProbeVerdict): string {
  switch (reason) {
    case 'used':
      return 'used'
    case 'tour-edge':
      return 'tour edge'
    case 'break-used':
      return 'break used'
    default:
      return reason
  }
}

// Names the skipped candidates folded into a frame, with their reason, e.g.
// " Skipped from 10: 9 (rank 0, tour edge)." Each skip is labelled with its own
// open end, so a group that mixes open ends is still read correctly.
export function skipSuffix(skips: SkipInfo[]): string {
  if (skips.length === 0) return ''
  const groups = new Map<number, SkipInfo[]>()
  for (const s of skips) {
    const list = groups.get(s.openEnd)
    if (list) list.push(s)
    else groups.set(s.openEnd, [s])
  }
  const sentences = [...groups.entries()].map(([openEnd, list]) => {
    const items = list
      .map((s) => `${s.candidate} (rank ${s.rank}, ${reasonWord(s.reason)})`)
      .join(', ')
    return `Skipped from ${openEnd}: ${items}.`
  })
  return ` ${sentences.join(' ')}`
}

function nextStopStage(state: WalkState): number {
  if (!state.seenStop) {
    state.stage = 3
    state.seenStop = true
  } else {
    state.stage = 4
  }
  return state.stage
}

function nextPopStage(state: WalkState): number {
  if (!state.seenPop) {
    state.stage = 3
    state.seenPop = true
  } else {
    state.stage = 4
  }
  return state.stage
}

function makeBreakFrame(ctx: FrameCtx, ev: RootEvent): ChainFrame {
  const f = baseFrame(
    ctx.mode,
    1,
    'break',
    [ev.t1, ev.t2],
    0,
    ev.g0,
    ctx.start,
    ctx.startLength,
    ctx.counters,
  )
  const roots = ctx.start.length * 2
  f.callout = `Break edge (${ev.t1}, ${ev.t2}). Gain budget g0 = d(${ev.t1}, ${ev.t2}) = ${fmtSigned(ev.g0)}. Start tour length ${fmt(ctx.startLength)}. This is one root of ${ctx.start.length} cities x 2 orientations = ${roots}.`
  f.summary = `Stage 1 of 6, Break Edge. Break edge (${ev.t1}, ${ev.t2}), running gain ${fmtSigned(ev.g0)}, depth 0. One root of ${ctx.start.length} cities x 2 orientations = ${roots}.`
  return f
}

function makeAcceptFrame(
  ctx: FrameCtx,
  stage: number,
  ev: ProbeEvent,
  push: PushEvent,
  skips: SkipInfo[],
): ChainFrame {
  const f = baseFrame(
    ctx.mode,
    stage,
    'accept',
    push.chain,
    push.depth,
    push.gain,
    ctx.start,
    ctx.startLength,
    ctx.counters,
  )
  f.probeEdge = [ev.openEnd, ev.candidate]
  f.probeRank = ev.rank
  f.probeG1 = ev.g1
  f.probeVerdict = 'accept'
  f.skipped = skips
  // The running gain (push.gain) differs from g1 because the forced break
  // refills the budget by its edge length, so spell out the full arithmetic.
  const breakAdd = push.gain - ev.g1
  f.callout = `Candidate ${ev.candidate} (rank ${ev.rank}) accepted from ${ev.openEnd}: g1 = ${fmtSigned(ev.g1)} after adding (${ev.openEnd}, ${ev.candidate}). The forced break (${ev.candidate}, ${push.b}) adds ${fmtSigned(breakAdd)}, so the running gain is ${fmtSigned(push.gain)}.${skipSuffix(skips)}`
  f.summary = `Stage ${stage} of 6, ${f.stageName}. Candidate ${ev.candidate} accepted: g1 = ${fmtSigned(ev.g1)} after adding (${ev.openEnd}, ${ev.candidate}); the forced break (${ev.candidate}, ${push.b}) adds ${fmtSigned(breakAdd)}, so the running gain is ${fmtSigned(push.gain)}, depth ${push.depth}.${skipSuffix(skips)}`
  return f
}

function makePruneFrame(
  ctx: FrameCtx,
  stage: number,
  ev: ProbeEvent,
  state: ChainState,
  skips: SkipInfo[],
): ChainFrame {
  const f = baseFrame(
    ctx.mode,
    stage,
    'prune',
    state.chain,
    state.depth,
    state.gain,
    ctx.start,
    ctx.startLength,
    ctx.counters,
  )
  f.probeEdge = [ev.openEnd, ev.candidate]
  f.probeRank = ev.rank
  f.probeG1 = ev.g1
  f.probeVerdict = 'prune'
  f.skipped = skips
  f.callout = `Candidate ${ev.candidate} (rank ${ev.rank}) from ${ev.openEnd}: g1 = ${fmtSigned(ev.g1)} <= 0. The row is distance-sorted, so later candidates cannot do better: stop.${skipSuffix(skips)}`
  f.summary = `Stage ${stage} of 6, ${f.stageName}. Candidate ${ev.candidate} pruned with g1 ${fmtSigned(ev.g1)}, running gain ${fmtSigned(state.gain)}, depth ${state.depth}.${skipSuffix(skips)}`
  return f
}

function makeCloseLoseFrame(
  ctx: FrameCtx,
  stage: number,
  ev: CloseEvent,
): ChainFrame {
  const f = baseFrame(
    ctx.mode,
    stage,
    'close',
    ev.chain,
    ev.depth,
    ev.gain,
    ctx.start,
    ctx.startLength,
    ctx.counters,
  )
  f.closingEdge = [ev.openEnd, ev.t1]
  f.closeGain = ev.closeGain
  f.closeOk = false
  f.callout = `Close test: ${fmtSigned(ev.gain)} - d(${ev.openEnd}, ${ev.t1}) = ${fmtSigned(ev.closeGain)}. It loses, so keep searching.`
  f.summary = `Stage ${stage} of 6, ${f.stageName}. Close test loses, closing gain ${fmtSigned(ev.closeGain)}, running gain ${fmtSigned(ev.gain)}, depth ${ev.depth}.`
  return f
}

function makeCloseWinFrame(ctx: FrameCtx, ev: CloseEvent): ChainFrame {
  const f = baseFrame(
    ctx.mode,
    5,
    'close-win',
    ev.chain,
    ev.depth,
    ev.gain,
    ctx.start,
    ctx.startLength,
    ctx.counters,
  )
  f.closingEdge = [ev.openEnd, ev.t1]
  f.closeGain = ev.closeGain
  f.closeOk = true
  f.callout = `Close test: ${fmtSigned(ev.gain)} - d(${ev.openEnd}, ${ev.t1}) = ${fmtSigned(ev.closeGain)} > 0. A candidate tour found.`
  f.summary = `Stage 5 of 6, ${f.stageName}. Close edge (${ev.openEnd}, ${ev.t1}), closing gain ${fmtSigned(ev.closeGain)}.`
  return f
}

function makeValidateFrame(
  ctx: FrameCtx,
  validate: ValidateEvent,
  closeEv: CloseEvent,
): ChainFrame {
  const depth = Math.floor(validate.chain.length / 2) - 1
  const f = baseFrame(
    ctx.mode,
    5,
    'validate',
    validate.chain,
    depth,
    closeEv.gain,
    ctx.start,
    ctx.startLength,
    ctx.counters,
  )
  f.valid = true
  f.cycles = validate.cycles
  f.callout = `Single-cycle check: every city has degree 2, and a walk from ${validate.chain[0]} visits all ${ctx.start.length} cities. Valid.`
  f.summary = `Stage 5 of 6, ${f.stageName}. Single-cycle check passed, ${ctx.start.length} cities in one cycle.`
  return f
}

function makeRejectFrame(
  ctx: FrameCtx,
  ev: CloseEvent,
  validate: ValidateEvent,
): ChainFrame {
  const f = baseFrame(
    ctx.mode,
    5,
    'reject',
    ev.chain,
    ev.depth,
    ev.gain,
    ctx.start,
    ctx.startLength,
    ctx.counters,
  )
  f.closingEdge = [ev.openEnd, ev.t1]
  f.closeGain = ev.closeGain
  f.closeOk = true
  f.valid = validate.valid
  f.cycles = validate.cycles
  const sizes = validate.cycles.map((c) => c.length)
  f.callout = rejectCallout(ev.t1, ev.chain[1], ev.openEnd, ev.closeGain, sizes)
  f.summary = `Stage 5 of 6, ${f.stageName}. Closing gain ${fmtSigned(ev.closeGain)}, but the close splits the tour into ${describeCycles(sizes)}. Root abandoned.`
  return f
}

function makeDepthLimitFrame(
  ctx: FrameCtx,
  stage: number,
  ev: DepthLimitEvent,
  skips: SkipInfo[],
): ChainFrame {
  const f = baseFrame(
    ctx.mode,
    stage,
    'depth-limit',
    ev.chain,
    ev.depth,
    ev.gain,
    ctx.start,
    ctx.startLength,
    ctx.counters,
  )
  f.skipped = skips
  f.callout = `Depth limit ${ev.depth} reached: no extension past depth ${ev.depth}.${skipSuffix(skips)}`
  f.summary = `Stage ${stage} of 6, ${f.stageName}. Depth limit reached, running gain ${fmtSigned(ev.gain)}, depth ${ev.depth}.${skipSuffix(skips)}`
  return f
}

function makePopFrame(ctx: FrameCtx, stage: number, ev: PopEvent): ChainFrame {
  const f = baseFrame(
    ctx.mode,
    stage,
    'pop',
    ev.chain,
    ev.depth,
    ev.gain,
    ctx.start,
    ctx.startLength,
    ctx.counters,
  )
  f.poppedEdge = [ev.a, ev.b]
  f.callout = `Pop (${ev.a}, ${ev.b}): the branch is dead, backtrack to open end ${ev.chain[ev.chain.length - 1] ?? ''}.`
  f.summary = `Stage ${stage} of 6, ${f.stageName}. Pop (${ev.a}, ${ev.b}), running gain ${fmtSigned(ev.gain)}, depth ${ev.depth}.`
  return f
}

// The depth-5 result on the pinned tour: the improvement the Apply & Compare
// stage reports, so it never fabricates a "no move" verdict.
function computeDepth5Result(
  start: number[],
  dist: number[][],
  cand: number[][],
  startLength: number,
): CompareInfo['depth5'] {
  const res = findLkMove(start, dist, cand, LK_MAX_DEPTH)
  if (res.chain === null) {
    return { found: false, improvement: null, newLength: null }
  }
  const newTour = applyLkChain(res.chain, start)
  const newLength = tourDist(newTour, dist)
  return { found: true, improvement: startLength - newLength, newLength }
}

// ── Depth-5 frames ───────────────────────────────────────────────────────────

function buildLk5Frames(
  start: number[],
  dist: number[][],
  cand: number[][],
  startLength: number,
): ChainFrame[] {
  const result = findLkMove(start, dist, cand, LK_MAX_DEPTH)
  const chain = result.chain
  if (chain === null) return []
  const trace = result.trace
  const frames: ChainFrame[] = []

  const counters: Counters = {
    rootsTried: 0,
    prunes: 0,
    backtracks: 0,
    rejectedCloses: 0,
  }
  const ctx: FrameCtx = { mode: 'lk5', start, startLength, counters }
  const state: WalkState = {
    stage: 1,
    seenStop: false,
    seenPop: false,
    pendingSkips: [],
  }

  let i = 0
  while (i < trace.length) {
    const ev = trace[i]

    if (ev.kind === 'root') {
      counters.rootsTried++
      frames.push(makeBreakFrame(ctx, ev))
      i++
      continue
    }

    if (ev.kind === 'probe') {
      if (ev.verdict === 'accept') {
        const push = trace[i + 1] as PushEvent
        state.stage = state.seenPop ? 4 : 2
        frames.push(
          makeAcceptFrame(ctx, state.stage, ev, push, state.pendingSkips),
        )
        state.pendingSkips = []
        i += 2
        continue
      }
      if (ev.verdict === 'prune') {
        counters.prunes++
        state.stage = nextStopStage(state)
        frames.push(
          makePruneFrame(
            ctx,
            state.stage,
            ev,
            traceChainOf(trace, i),
            state.pendingSkips,
          ),
        )
        state.pendingSkips = []
        i++
        continue
      }
      // used / tour-edge / break-used: fold into the next frame.
      state.pendingSkips.push({
        openEnd: ev.openEnd,
        candidate: ev.candidate,
        rank: ev.rank,
        reason: ev.verdict,
      })
      i++
      continue
    }

    if (ev.kind === 'close') {
      if (ev.ok) {
        const validate = trace[i + 1] as ValidateEvent
        if (validate.valid) {
          frames.push(makeCloseWinFrame(ctx, ev))
          frames.push(makeValidateFrame(ctx, validate, ev))
        } else {
          counters.rejectedCloses++
          frames.push(makeRejectFrame(ctx, ev, validate))
        }
        i += 2
        continue
      }
      state.stage = state.seenPop ? 4 : 2
      frames.push(makeCloseLoseFrame(ctx, state.stage, ev))
      i++
      continue
    }

    if (ev.kind === 'depth-limit') {
      state.stage = nextStopStage(state)
      frames.push(makeDepthLimitFrame(ctx, state.stage, ev, state.pendingSkips))
      state.pendingSkips = []
      i++
      continue
    }

    if (ev.kind === 'pop') {
      counters.backtracks++
      state.stage = nextPopStage(state)
      frames.push(makePopFrame(ctx, state.stage, ev))
      // A pop ends the branch, so any skips accumulated on the dead branch must
      // not carry over to the next frame's (different) open end.
      state.pendingSkips = []
      i++
      continue
    }

    i++
  }

  // Apply + compare frames, all computed from the winning chain.
  const newTour = applyLkChain(chain, start)
  const newLength = tourDist(newTour, dist)
  const improvement = startLength - newLength
  const moveDepth = Math.floor(chain.length / 2) - 1
  const k = Math.floor(chain.length / 2)
  const depth1 = findLkMove(start, dist, cand, 1)
  const rescan = findLkMove(newTour, dist, cand, LK_MAX_DEPTH)
  const compareInfo: CompareInfo = {
    depth1: {
      roots: depth1.totals.roots,
      prunes: depth1.totals.prunes,
      backtracks: depth1.totals.backtracks,
      rejected: depth1.totals.rejected,
      length: startLength,
      found: depth1.chain !== null,
    },
    depth5: { found: true, improvement, newLength },
    depth5Rescan: { found: rescan.chain !== null },
  }

  const apply = baseFrame(
    'lk5',
    6,
    'apply',
    chain,
    moveDepth,
    improvement,
    newTour,
    newLength,
    counters,
  )
  apply.fullTour = true
  apply.applied = true
  apply.newTour = newTour
  apply.newLength = newLength
  apply.improvement = improvement
  apply.compare = compareInfo
  apply.callout = `Apply the chain: ${fmt(startLength)} -> ${fmt(newLength)}, improvement ${fmtSigned(improvement)} at depth ${moveDepth}. ${k} edges out, ${k} in.`
  apply.summary = `Stage 6 of 6, Apply & Compare. Applied the chain, tour ${fmt(startLength)} to ${fmt(newLength)}, improvement ${fmtSigned(improvement)}, depth ${moveDepth}.`
  frames.push(apply)

  const compare = baseFrame(
    'lk5',
    6,
    'compare',
    chain,
    moveDepth,
    improvement,
    newTour,
    newLength,
    counters,
  )
  compare.fullTour = true
  compare.applied = true
  compare.newTour = newTour
  compare.newLength = newLength
  compare.improvement = improvement
  compare.compare = compareInfo
  const depth1Found = depth1.chain !== null
  const rescanFound = rescan.chain !== null
  const rootsLabel = `${depth1.totals.roots} roots (${start.length} cities x 2 orientations)`
  compare.callout = `Depth-1 on the same tour: ${depth1Found ? 'found a move' : `${rootsLabel}, no move`}. Depth-5 rescan of the new tour: ${rescanFound ? 'found a further move' : 'no further move'}.`
  compare.summary = `Stage 6 of 6, Apply & Compare. Depth-1 ${depth1Found ? 'found a move' : `found no move after ${rootsLabel}`}; depth-5 rescan of the new tour ${rescanFound ? 'found a further move' : 'found no further move'}.`
  frames.push(compare)

  return finalize(frames)
}

// ── Depth-1 frames ───────────────────────────────────────────────────────────

function buildLk1Frames(
  start: number[],
  dist: number[][],
  cand: number[][],
  startLength: number,
): ChainFrame[] {
  const result = findLkMove(start, dist, cand, 1)
  const trace = result.trace
  const frames: ChainFrame[] = []

  const counters: Counters = {
    rootsTried: 0,
    prunes: 0,
    backtracks: 0,
    rejectedCloses: 0,
  }
  const ctx: FrameCtx = { mode: 'lk1', start, startLength, counters }
  const state: WalkState = {
    stage: 1,
    seenStop: false,
    seenPop: false,
    pendingSkips: [],
  }
  let rootCount = 0

  let i = 0
  while (i < trace.length) {
    const ev = trace[i]

    if (ev.kind === 'root') {
      counters.rootsTried++
      rootCount++
      if (rootCount === 1) frames.push(makeBreakFrame(ctx, ev))
      i++
      continue
    }

    if (ev.kind === 'probe') {
      if (ev.verdict === 'accept') {
        const push = trace[i + 1] as PushEvent
        if (rootCount === 1) {
          state.stage = state.seenPop ? 4 : 2
          frames.push(
            makeAcceptFrame(ctx, state.stage, ev, push, state.pendingSkips),
          )
          state.pendingSkips = []
        }
        i += 2
        continue
      }
      if (ev.verdict === 'prune') {
        counters.prunes++
        state.stage = nextStopStage(state)
        if (rootCount === 1) {
          frames.push(
            makePruneFrame(
              ctx,
              state.stage,
              ev,
              traceChainOf(trace, i),
              state.pendingSkips,
            ),
          )
          state.pendingSkips = []
        }
        i++
        continue
      }
      state.pendingSkips.push({
        openEnd: ev.openEnd,
        candidate: ev.candidate,
        rank: ev.rank,
        reason: ev.verdict,
      })
      i++
      continue
    }

    if (ev.kind === 'close') {
      if (ev.ok) {
        const validate = trace[i + 1] as ValidateEvent
        if (validate.valid) {
          // A valid close in depth-1 (unreachable on the pinned fixture): emit
          // the close-win + validate frames exactly as depth-5 does.
          frames.push(makeCloseWinFrame(ctx, ev))
          frames.push(makeValidateFrame(ctx, validate, ev))
        } else {
          counters.rejectedCloses++
          frames.push(makeRejectFrame(ctx, ev, validate))
        }
        i += 2
        continue
      }
      state.stage = state.seenPop ? 4 : 2
      if (rootCount === 1) {
        frames.push(makeCloseLoseFrame(ctx, state.stage, ev))
      }
      i++
      continue
    }

    if (ev.kind === 'depth-limit') {
      state.stage = nextStopStage(state)
      if (rootCount === 1) {
        frames.push(
          makeDepthLimitFrame(ctx, state.stage, ev, state.pendingSkips),
        )
        state.pendingSkips = []
      }
      i++
      continue
    }

    if (ev.kind === 'pop') {
      counters.backtracks++
      state.stage = nextPopStage(state)
      if (rootCount === 1) frames.push(makePopFrame(ctx, state.stage, ev))
      // A pop ends the branch, so skips accumulated on the dead branch must not
      // carry over to the next frame's (different) open end.
      state.pendingSkips = []
      i++
      continue
    }

    i++
  }

  // Summary frame, computed from the real runs: the depth-1 result is this run,
  // and the depth-5 result is an actual findLkMove at LK_MAX_DEPTH (so the
  // comparison never fabricates a "no move" for depth 5).
  const found = result.chain !== null
  const summary = baseFrame(
    'lk1',
    6,
    'compare',
    [],
    0,
    0,
    start,
    startLength,
    counters,
  )
  summary.fullTour = true
  summary.compare = {
    depth1: {
      roots: counters.rootsTried,
      prunes: counters.prunes,
      backtracks: counters.backtracks,
      rejected: counters.rejectedCloses,
      length: startLength,
      found,
    },
    depth5: computeDepth5Result(start, dist, cand, startLength),
    depth5Rescan: depth5RescanFound(start, dist, cand),
  }
  summary.callout = `${found ? 'Found a move' : 'No move'}: ${counters.rootsTried} roots (${start.length} cities x 2 orientations), ${counters.prunes} prunes, ${counters.backtracks} backtracks, ${counters.rejectedCloses} rejected closes. Length stays ${fmt(startLength)}.`
  summary.summary = `Stage 6 of 6, Apply & Compare. Depth-1 ${found ? 'found a move' : 'found no move'}: ${counters.rootsTried} roots (${start.length} cities x 2 orientations), ${counters.prunes} prunes, ${counters.backtracks} backtracks, ${counters.rejectedCloses} rejected closes. Length ${fmt(startLength)}.`
  frames.push(summary)

  return finalize(frames)
}

// Whether a depth-5 rescan of the depth-5 result's tour finds a further move.
function depth5RescanFound(
  start: number[],
  dist: number[][],
  cand: number[][],
): { found: boolean } {
  const res = findLkMove(start, dist, cand, LK_MAX_DEPTH)
  if (res.chain === null) return { found: false }
  const newTour = applyLkChain(res.chain, start)
  return { found: findLkMove(newTour, dist, cand, LK_MAX_DEPTH).chain !== null }
}

// ── Frame helpers ────────────────────────────────────────────────────────────

// The prune and depth-limit frames reuse the chain/gain/depth of the surrounding
// recursion level. The closest "state" event is the most recent push; this helper
// finds the chain for a prune/depth-limit event by scanning backward to the last
// push (or the root if none).
function traceChainOf(
  trace: TraceEvent[],
  index: number,
): {
  chain: number[]
  depth: number
  gain: number
} {
  for (let j = index; j >= 0; j--) {
    const ev = trace[j]
    if (ev.kind === 'push')
      return { chain: ev.chain, depth: ev.depth, gain: ev.gain }
    if (ev.kind === 'root') {
      return { chain: [ev.t1, ev.t2], depth: 0, gain: ev.g0 }
    }
    if (ev.kind === 'pop')
      return { chain: ev.chain, depth: ev.depth, gain: ev.gain }
    if (ev.kind === 'close')
      return { chain: ev.chain, depth: ev.depth, gain: ev.gain }
    if (ev.kind === 'depth-limit') {
      return { chain: ev.chain, depth: ev.depth, gain: ev.gain }
    }
  }
  return { chain: [], depth: 0, gain: 0 }
}

function describeCycles(sizes: number[]): string {
  const parts = sizes.map((s) => `${s}-city cycle`)
  if (parts.length === 1) return `a ${parts[0]}`
  return `a ${parts[0]} and a ${parts[1]}`
}

function rejectCallout(
  t1: number,
  t2: number,
  openEnd: number,
  closeGain: number,
  sizes: number[],
): string {
  const [small, big] =
    sizes.length >= 2 ? [sizes[0], sizes[1]] : [sizes[0] ?? 0, sizes[0] ?? 0]
  return `Root (${t1}, ${t2}): closing gain ${fmtSigned(closeGain)} > 0, but the closing edge (${openEnd}, ${t1}) leaves a ${small}-city cycle beside a ${big}-city cycle. Root abandoned.`
}

export function buildChainFrames(mode: ChainMode): ChainFrame[] {
  const dist = buildDistMatrix(CHAIN_CITIES)
  const cand = buildCandidates(dist, CHAIN_K)
  const start = [...CHAIN_START_TOUR]
  const startLength = tourDist(start, dist)
  if (mode === 'lk5') return buildLk5Frames(start, dist, cand, startLength)
  return buildLk1Frames(start, dist, cand, startLength)
}
