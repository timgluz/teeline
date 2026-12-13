// teeline-web/src/explainers/lk-chain-algo.test.ts
import { describe, it, expect } from 'vitest'
import {
  CHAIN_CITIES,
  CHAIN_START_TOUR,
  CHAIN_K,
  EPS,
  buildDistMatrix,
  buildCandidates,
  tourDist,
  flatToNextPrev,
  chainBrokenEdges,
  chainAddedEdges,
  chainIsValidTour,
  applyLkChain,
  lkPass,
  findLkMove,
  buildChainFrames,
  skipSuffix,
  type SkipInfo,
  type TraceEvent,
} from './lk-chain-algo'

const CHAIN_DIST = buildDistMatrix(CHAIN_CITIES)
const CHAIN_CAND = buildCandidates(CHAIN_DIST, CHAIN_K)
const START_LENGTH = tourDist(CHAIN_START_TOUR, CHAIN_DIST)

// ── 2.1: fixture and candidate rows ──────────────────────────────────────────

// Expected candidate rows (Decision 3 table): city -> [candidate, distance] pairs,
// distance to two decimals.
const EXPECTED_CANDIDATES: Record<number, [number, number][]> = {
  0: [
    [7, 54.67],
    [3, 75.19],
    [6, 76.53],
    [4, 80.62],
    [1, 100.62],
  ],
  1: [
    [13, 42.54],
    [7, 59.48],
    [11, 79.38],
    [4, 84.6],
    [2, 89.19],
  ],
  2: [
    [13, 46.65],
    [12, 78.45],
    [8, 83.82],
    [1, 89.19],
    [10, 94.0],
  ],
  3: [
    [7, 44.94],
    [5, 51.26],
    [11, 58.52],
    [0, 75.19],
    [1, 97.91],
  ],
  4: [
    [8, 53.85],
    [6, 69.92],
    [0, 80.62],
    [1, 84.6],
    [7, 92.4],
  ],
  5: [
    [3, 51.26],
    [11, 78.19],
    [7, 95.71],
    [0, 121.0],
    [1, 142.86],
  ],
  6: [
    [4, 69.92],
    [0, 76.53],
    [8, 117.0],
    [7, 122.16],
    [1, 143.18],
  ],
  7: [
    [3, 44.94],
    [0, 54.67],
    [1, 59.48],
    [11, 65.76],
    [4, 92.4],
  ],
  8: [
    [12, 51.97],
    [4, 53.85],
    [13, 78.19],
    [2, 83.82],
    [1, 94.43],
  ],
  9: [
    [10, 45.97],
    [11, 71.34],
    [1, 93.54],
    [13, 103.31],
    [7, 120.95],
  ],
  10: [
    [9, 45.97],
    [13, 80.62],
    [1, 91.27],
    [2, 94.0],
    [11, 106.23],
  ],
  11: [
    [3, 58.52],
    [7, 65.76],
    [9, 71.34],
    [5, 78.19],
    [1, 79.38],
  ],
  12: [
    [8, 51.97],
    [2, 78.45],
    [13, 100.45],
    [4, 105.55],
    [1, 131.59],
  ],
  13: [
    [1, 42.54],
    [2, 46.65],
    [8, 78.19],
    [10, 80.62],
    [4, 94.3],
  ],
}

describe('pinned chain fixture', () => {
  it('has 14 cities within the 300x300 canvas bounds', () => {
    expect(CHAIN_CITIES).toHaveLength(14)
    for (const [x, y] of CHAIN_CITIES) {
      expect(x).toBeGreaterThanOrEqual(30)
      expect(x).toBeLessThanOrEqual(253)
      expect(y).toBeGreaterThanOrEqual(71)
      expect(y).toBeLessThanOrEqual(256)
    }
  })

  it('start tour is a permutation of the 14 cities', () => {
    expect(CHAIN_START_TOUR).toHaveLength(14)
    expect([...CHAIN_START_TOUR].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 14 }, (_, i) => i),
    )
  })

  it('minimum pairwise separation is 42.54', () => {
    let min = Infinity
    for (let i = 0; i < 14; i++) {
      for (let j = i + 1; j < 14; j++) {
        min = Math.min(min, CHAIN_DIST[i][j])
      }
    }
    expect(min).toBeCloseTo(42.54, 2)
  })

  it('start tour length is 924.99', () => {
    expect(START_LENGTH).toBeCloseTo(924.99, 2)
  })

  it('every candidate row matches the Decision 3 table', () => {
    for (let c = 0; c < 14; c++) {
      const row = CHAIN_CAND[c]
      expect(row).toHaveLength(5)
      const expected = EXPECTED_CANDIDATES[c]
      for (let r = 0; r < 5; r++) {
        expect(row[r]).toBe(expected[r][0])
        expect(CHAIN_DIST[c][row[r]]).toBeCloseTo(expected[r][1], 2)
      }
    }
  })

  it('no two of a row five candidates are at equal distance', () => {
    for (let c = 0; c < 14; c++) {
      const dists = CHAIN_CAND[c].map((j) => CHAIN_DIST[c][j])
      expect(new Set(dists.map((d) => d.toFixed(6))).size).toBe(5)
    }
  })

  it('buildCandidates excludes the city itself', () => {
    for (let c = 0; c < 14; c++) {
      expect(CHAIN_CAND[c]).not.toContain(c)
    }
  })
})

// ── 2.2: parity with the Rust solver's own unit tests ────────────────────────

function distOf(cities: [number, number][]): number[][] {
  return buildDistMatrix(cities)
}

describe('solver parity', () => {
  it('crossed unit square improves at depth 1', () => {
    const cities: [number, number][] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]
    const dist = distOf(cities)
    const cand = buildCandidates(dist, 3)
    const tour = [0, 1, 3, 2]
    const res = findLkMove(tour, dist, cand, 1)
    expect(res.chain).not.toBeNull()
  })

  it('hexagon perimeter stalls at depth 1', () => {
    const cities: [number, number][] = Array.from({ length: 6 }, (_, i) => [
      Math.cos((i * Math.PI) / 3),
      Math.sin((i * Math.PI) / 3),
    ])
    const dist = distOf(cities)
    const cand = buildCandidates(dist, 5)
    const tour = [0, 1, 2, 3, 4, 5]
    const res = findLkMove(tour, dist, cand, 1)
    expect(res.chain).toBeNull()
  })

  it('hexagon star [0,2,4,1,3,5] improves at depth 2', () => {
    const cities: [number, number][] = Array.from({ length: 6 }, (_, i) => [
      Math.cos((i * Math.PI) / 3),
      Math.sin((i * Math.PI) / 3),
    ])
    const dist = distOf(cities)
    const cand = buildCandidates(dist, 5)
    const tour = [0, 2, 4, 1, 3, 5]
    const before = tourDist(tour, dist)
    const res = findLkMove(tour, dist, cand, 2)
    expect(res.chain).not.toBeNull()
    const after = tourDist(applyLkChain(res.chain!, tour), dist)
    expect(after).toBeLessThan(before)
  })
})

// ── 2.3: chainIsValidTour ────────────────────────────────────────────────────

describe('chainIsValidTour', () => {
  it('accepts a valid chain and returns a single 14-city cycle', () => {
    const chain = [2, 10, 1, 11, 9, 13]
    const { next } = flatToNextPrev(CHAIN_START_TOUR)
    const { valid, cycles } = chainIsValidTour(chain, next, CHAIN_START_TOUR)
    expect(valid).toBe(true)
    expect(cycles).toHaveLength(1)
    expect(cycles[0]).toHaveLength(14)
  })

  it('rejects the (1,11) subtour chain with cycles of 3 and 11', () => {
    const chain = [1, 11, 3, 7]
    const { next } = flatToNextPrev(CHAIN_START_TOUR)
    const { valid, cycles } = chainIsValidTour(chain, next, CHAIN_START_TOUR)
    expect(valid).toBe(false)
    expect(cycles.map((c) => c.length).sort((a, b) => a - b)).toEqual([3, 11])
    // the 3-cycle is {11, 5, 3}
    const three = cycles.find((c) => c.length === 3)!
    expect([...three].sort((a, b) => a - b)).toEqual([3, 5, 11])
  })

  it('rejects the (9,13) duplicate-edge two-city loop with cycles of 2 and 12', () => {
    const chain = [9, 13, 2, 10]
    const { next } = flatToNextPrev(CHAIN_START_TOUR)
    const { valid, cycles } = chainIsValidTour(chain, next, CHAIN_START_TOUR)
    expect(valid).toBe(false)
    expect(cycles.map((c) => c.length).sort((a, b) => a - b)).toEqual([2, 12])
    const two = cycles.find((c) => c.length === 2)!
    expect([...two].sort((a, b) => a - b)).toEqual([9, 10])
  })

  it('the decomposition never changes the verdict', () => {
    const { next } = flatToNextPrev(CHAIN_START_TOUR)
    for (const chain of [
      [2, 10, 1, 11, 9, 13],
      [1, 11, 3, 7],
      [9, 13, 2, 10],
    ]) {
      const { valid, cycles } = chainIsValidTour(chain, next, CHAIN_START_TOUR)
      // The verdict is "one cycle of 14 cities": valid iff exactly one cycle of 14.
      const recomputed = cycles.length === 1 && cycles[0].length === 14
      expect(valid).toBe(recomputed)
    }
  })
})

// ── 2.4: the fixture proof ───────────────────────────────────────────────────

// Best (unrestricted) 2-opt move: the maximum removed-minus-added over every pair.
function best2OptDelta(tour: number[], dist: number[][]): number {
  const n = tour.length
  let best = -Infinity
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      const removed =
        dist[tour[i]][tour[i + 1]] + dist[tour[j]][tour[(j + 1) % n]]
      const added =
        dist[tour[i]][tour[j]] + dist[tour[i + 1]][tour[(j + 1) % n]]
      best = Math.max(best, removed - added)
    }
  }
  return best
}

describe('fixture proof', () => {
  it('the best unrestricted 2-opt move changes the length by +1.37 (no improvement)', () => {
    // Max removed-minus-added is -1.37, i.e. the best move still lengthens by +1.37.
    const best = best2OptDelta(CHAIN_START_TOUR, CHAIN_DIST)
    expect(best).toBeLessThan(0)
    expect(best).toBeCloseTo(-1.37, 2)
  })

  it('depth 1 returns no move with 28 roots, 26 prunes, 13 backtracks, 2 rejects', () => {
    const res = findLkMove(CHAIN_START_TOUR, CHAIN_DIST, CHAIN_CAND, 1)
    expect(res.chain).toBeNull()
    expect(res.totals.roots).toBe(28)
    expect(res.totals.prunes).toBe(26)
    expect(res.totals.backtracks).toBe(13)
    expect(res.totals.rejected).toBe(2)
  })

  it('depth 5 returns [2,10,1,11,9,13] at depth 2 from the first root', () => {
    const res = findLkMove(CHAIN_START_TOUR, CHAIN_DIST, CHAIN_CAND, 5)
    expect(res.chain).toEqual([2, 10, 1, 11, 9, 13])
    // 3 prunes and 3 backtracks in the winning root.
    expect(res.totals.prunes).toBe(3)
    expect(res.totals.backtracks).toBe(3)
    expect(res.totals.roots).toBe(1)
    // closing gain 67.43
    const { next } = flatToNextPrev(CHAIN_START_TOUR)
    const { valid } = chainIsValidTour(res.chain!, next, CHAIN_START_TOUR)
    expect(valid).toBe(true)
    const closeGain = res.trace.find((e) => e.kind === 'close' && e.ok) as {
      closeGain: number
    }
    expect(closeGain.closeGain).toBeCloseTo(67.43, 2)
  })

  it('applying the chain yields [2,12,8,4,6,0,7,3,5,11,9,10,1,13] with length 857.56', () => {
    const newTour = applyLkChain([2, 10, 1, 11, 9, 13], CHAIN_START_TOUR)
    expect(newTour).toEqual([2, 12, 8, 4, 6, 0, 7, 3, 5, 11, 9, 10, 1, 13])
    expect(tourDist(newTour, CHAIN_DIST)).toBeCloseTo(857.56, 2)
  })

  it('a depth-5 rescan of the new tour finds no move', () => {
    const newTour = applyLkChain([2, 10, 1, 11, 9, 13], CHAIN_START_TOUR)
    const res = findLkMove(newTour, CHAIN_DIST, CHAIN_CAND, 5)
    expect(res.chain).toBeNull()
  })

  it('the same stall and chain hold for k = 3, 4, 5, 6, 8', () => {
    for (const k of [3, 4, 5, 6, 8]) {
      const cand = buildCandidates(CHAIN_DIST, k)
      const d1 = findLkMove(CHAIN_START_TOUR, CHAIN_DIST, cand, 1)
      expect(d1.chain, `k=${k} depth-1 must stall`).toBeNull()
      const d5 = findLkMove(CHAIN_START_TOUR, CHAIN_DIST, cand, 5)
      expect(d5.chain, `k=${k} depth-5 chain`).toEqual([2, 10, 1, 11, 9, 13])
    }
  })
})

// ── 2.5: chain invariants over every chain in both traces ───────────────────

function collectPushedChains(trace: TraceEvent[]): number[][] {
  return trace
    .filter((e) => e.kind === 'push')
    .map((e) => (e as { chain: number[] }).chain)
}

function isTourEdgeOf(
  a: number,
  b: number,
  next: number[],
  prev: number[],
): boolean {
  return next[a] === b || prev[a] === b
}

describe('chain invariants', () => {
  const traces: { name: string; trace: TraceEvent[]; tour: number[] }[] = [
    {
      name: 'lk5',
      trace: findLkMove(CHAIN_START_TOUR, CHAIN_DIST, CHAIN_CAND, 5).trace,
      tour: CHAIN_START_TOUR,
    },
    {
      name: 'lk1',
      trace: findLkMove(CHAIN_START_TOUR, CHAIN_DIST, CHAIN_CAND, 1).trace,
      tour: CHAIN_START_TOUR,
    },
  ]

  for (const { name, trace, tour } of traces) {
    const { next, prev } = flatToNextPrev(tour)

    it(`${name}: broken and added edges alternate`, () => {
      for (const chain of collectPushedChains(trace)) {
        const broken = chainBrokenEdges(chain)
        const added = chainAddedEdges(chain)
        // broken count == added count (k each), interleaved by construction.
        expect(broken).toHaveLength(added.length)
        expect(broken[0]).toEqual([chain[0], chain[1]])
        expect(added[added.length - 1]).toEqual([
          chain[chain.length - 1],
          chain[0],
        ])
      }
    })

    it(`${name}: broken edges are tour edges and added edges are not`, () => {
      for (const chain of collectPushedChains(trace)) {
        for (const [a, b] of chainBrokenEdges(chain)) {
          expect(isTourEdgeOf(a, b, next, prev)).toBe(true)
        }
        const added = chainAddedEdges(chain)
        // Interior added edges (exclude the closing edge) are never tour edges.
        for (const [a, b] of added.slice(0, -1)) {
          expect(isTourEdgeOf(a, b, next, prev)).toBe(false)
        }
      }
    })

    it(`${name}: no city repeats in a chain`, () => {
      for (const chain of collectPushedChains(trace)) {
        expect(new Set(chain).size).toBe(chain.length)
      }
    })

    it(`${name}: every accepted probe has g1 > EPS`, () => {
      for (const ev of trace) {
        if (ev.kind === 'probe' && ev.verdict === 'accept') {
          expect(ev.g1).toBeGreaterThan(EPS)
        }
      }
    })

    it(`${name}: every prune has g1 <= EPS`, () => {
      for (const ev of trace) {
        if (ev.kind === 'probe' && ev.verdict === 'prune') {
          expect(ev.g1).toBeLessThanOrEqual(EPS)
        }
      }
    })

    it(`${name}: no push exceeds the depth limit`, () => {
      const maxDepth = name === 'lk5' ? 5 : 1
      for (const ev of trace) {
        if (ev.kind === 'push') {
          expect(ev.depth).toBeLessThanOrEqual(maxDepth)
        }
      }
    })
  }

  it('the applied chain gives a permutation that is one cycle and changes length by the closing gain', () => {
    const res = findLkMove(CHAIN_START_TOUR, CHAIN_DIST, CHAIN_CAND, 5)
    const chain = res.chain!
    const newTour = applyLkChain(chain, CHAIN_START_TOUR)
    expect([...newTour].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 14 }, (_, i) => i),
    )
    // A flat tour from applyLkChain is a single cycle: walking next[] from the
    // first city visits all 14 before returning.
    const { next } = flatToNextPrev(newTour)
    let count = 1
    let cur = next[newTour[0]]
    while (cur !== newTour[0]) {
      count++
      cur = next[cur]
    }
    expect(count).toBe(14)
    const closeGain = (
      res.trace.find((e) => e.kind === 'close' && e.ok) as { closeGain: number }
    ).closeGain
    const delta =
      tourDist(CHAIN_START_TOUR, CHAIN_DIST) - tourDist(newTour, CHAIN_DIST)
    expect(delta).toBeCloseTo(closeGain, 2)
  })
})

// ── 2.6: branches the UI never reaches ───────────────────────────────────────

describe('unreachable branches', () => {
  it('break-used appears on the rejected first-search fixture', () => {
    const cities: [number, number][] = [
      [105, 252],
      [58, 77],
      [253, 269],
      [212, 109],
      [77, 194],
      [149, 62],
      [89, 44],
      [250, 127],
      [37, 143],
      [156, 138],
      [190, 182],
      [159, 262],
    ]
    const tour = [4, 10, 9, 8, 1, 6, 5, 3, 7, 2, 11, 0]
    const dist = buildDistMatrix(cities)
    const cand = buildCandidates(dist, 5)
    const res = findLkMove(tour, dist, cand, 5)
    const breakUsed = res.trace.find(
      (e) =>
        e.kind === 'probe' &&
        e.verdict === 'break-used' &&
        e.candidate === 0 &&
        e.openEnd === 2,
    )
    expect(breakUsed).toBeDefined()
  })

  it('depth-limit at depth 2 still returns the same chain', () => {
    const res = findLkMove(CHAIN_START_TOUR, CHAIN_DIST, CHAIN_CAND, 2)
    expect(res.chain).toEqual([2, 10, 1, 11, 9, 13])
    expect(
      res.trace.some((e) => e.kind === 'depth-limit' && e.depth === 2),
    ).toBe(true)
  })
})

// ── 2.7: buildChainFrames ────────────────────────────────────────────────────

const LK5_EVENTS = [
  'break',
  'accept',
  'close',
  'prune',
  'pop',
  'accept',
  'close',
  'accept',
  'close',
  'prune',
  'pop',
  'accept',
  'close',
  'prune',
  'pop',
  'accept',
  'close-win',
  'validate',
  'apply',
  'compare',
]

const LK1_EVENTS = [
  'break',
  'accept',
  'close',
  'depth-limit',
  'pop',
  'accept',
  'close',
  'depth-limit',
  'pop',
  'prune',
  'reject',
  'reject',
  'compare',
]

describe('buildChainFrames', () => {
  const lk5 = buildChainFrames('lk5')
  const lk1 = buildChainFrames('lk1')

  it('builds 20 frames for lk5 and 13 for lk1', () => {
    expect(lk5).toHaveLength(20)
    expect(lk1).toHaveLength(13)
  })

  it('lk5 events and stages match the Decision 2 table', () => {
    expect(lk5.map((f) => f.event)).toEqual(LK5_EVENTS)
    expect(lk5.map((f) => f.stage)).toEqual([
      1, 2, 2, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 5, 5, 6, 6,
    ])
  })

  it('lk1 events and stages match the Decision 2 table', () => {
    expect(lk1.map((f) => f.event)).toEqual(LK1_EVENTS)
    expect(lk1.map((f) => f.stage)).toEqual([
      1, 2, 2, 3, 3, 4, 4, 4, 4, 4, 5, 5, 6,
    ])
  })

  it('stage numbers never decrease', () => {
    for (const frames of [lk5, lk1]) {
      for (let i = 1; i < frames.length; i++) {
        expect(frames[i].stage).toBeGreaterThanOrEqual(frames[i - 1].stage)
      }
    }
  })

  it('lk5 frame chains, depths, and gains match Decision 2', () => {
    const rows: Array<[number, number[], number, number]> = [
      [1, [2, 10], 0, 94.0],
      [2, [2, 10, 13, 1], 1, 55.92],
      [3, [2, 10, 13, 1], 1, 55.92],
      [4, [2, 10, 13, 1], 1, 55.92],
      [5, [2, 10], 0, 94.0],
      [6, [2, 10, 1, 11], 1, 82.11],
      [7, [2, 10, 1, 11], 1, 82.11],
      [8, [2, 10, 1, 11, 3, 7], 2, 68.53],
      [9, [2, 10, 1, 11, 3, 7], 2, 68.53],
      [10, [2, 10, 1, 11, 3, 7], 2, 68.53],
      [11, [2, 10, 1, 11], 1, 82.11],
      [12, [2, 10, 1, 11, 7, 0], 2, 71.02],
      [13, [2, 10, 1, 11, 7, 0], 2, 71.02],
      [14, [2, 10, 1, 11, 7, 0], 2, 71.02],
      [15, [2, 10, 1, 11], 1, 82.11],
      [16, [2, 10, 1, 11, 9, 13], 2, 114.08],
      [17, [2, 10, 1, 11, 9, 13], 2, 114.08],
      [18, [2, 10, 1, 11, 9, 13], 2, 114.08],
    ]
    for (const [idx, chain, depth, gain] of rows) {
      const f = lk5[idx - 1]
      expect(f.chain, `frame ${idx} chain`).toEqual(chain)
      expect(f.depth, `frame ${idx} depth`).toBe(depth)
      expect(f.gain, `frame ${idx} gain`).toBeCloseTo(gain, 2)
    }
  })

  it('lk5 counters accumulate prunes and backtracks', () => {
    // roots tried stays 1 (single winning root).
    expect(lk5.every((f) => f.rootsTried === 1)).toBe(true)
    // prunes hit 1 at frame 4, 2 at frame 10, 3 at frame 14.
    expect(lk5[3].prunes).toBe(1)
    expect(lk5[9].prunes).toBe(2)
    expect(lk5[13].prunes).toBe(3)
    expect(lk5[19].prunes).toBe(3)
    // backtracks hit 1 at frame 5, 2 at frame 11, 3 at frame 15.
    expect(lk5[4].backtracks).toBe(1)
    expect(lk5[10].backtracks).toBe(2)
    expect(lk5[14].backtracks).toBe(3)
  })

  it('lk1 counters: frames 11/12 carry cumulative scan totals, frame 13 the full scan', () => {
    expect(lk1[10].rootsTried).toBeGreaterThan(1)
    expect(lk1[11].rootsTried).toBeGreaterThan(lk1[10].rootsTried)
    // frame 13 carries the full totals
    expect(lk1[12].rootsTried).toBe(28)
    expect(lk1[12].prunes).toBe(26)
    expect(lk1[12].backtracks).toBe(13)
    expect(lk1[12].rejectedCloses).toBe(2)
    // the rejected closes are frames 11 and 12 (indices 10 and 11)
    expect(lk1[10].event).toBe('reject')
    expect(lk1[11].event).toBe('reject')
    expect(lk1[10].rejectedCloses).toBe(1)
    expect(lk1[11].rejectedCloses).toBe(2)
  })

  it('lk1 reject frames report the correct cycle sizes', () => {
    expect(lk1[10].cycles?.map((c) => c.length).sort((a, b) => a - b)).toEqual([
      2, 12,
    ])
    expect(lk1[11].cycles?.map((c) => c.length).sort((a, b) => a - b)).toEqual([
      3, 11,
    ])
  })

  it('apply and compare frames carry the new tour and improvement', () => {
    const apply = lk5[18]
    expect(apply.event).toBe('apply')
    expect(apply.applied).toBe(true)
    expect(apply.newLength).toBeCloseTo(857.56, 2)
    expect(apply.improvement).toBeCloseTo(67.43, 2)
    const compare = lk5[19]
    expect(compare.compare?.depth1.found).toBe(false)
    expect(compare.compare?.depth1.roots).toBe(28)
    expect(compare.compare?.depth5Rescan.found).toBe(false)
  })

  it('two builds of the same mode are deep-equal', () => {
    expect(buildChainFrames('lk5')).toEqual(lk5)
    expect(buildChainFrames('lk1')).toEqual(lk1)
  })
})

// ── Review fixes: computed results, skip open ends, and crash guards ─────────

describe('review fixes', () => {
  const lk5 = buildChainFrames('lk5')
  const lk1 = buildChainFrames('lk1')

  it('comparison table carries the computed depth-5 result on both modes', () => {
    const apply = lk5.find((f) => f.event === 'apply')!
    const compare = lk5.find((f) => f.event === 'compare')!
    for (const f of [apply, compare]) {
      expect(f.compare?.depth5.found).toBe(true)
      expect(f.compare?.depth5.improvement).toBeCloseTo(67.43, 2)
      expect(f.compare?.depth5.newLength).toBeCloseTo(857.56, 2)
      expect(f.compare?.depth5Rescan.found).toBe(false)
    }
    // The lk1 summary also carries the computed depth-5 result, not a literal.
    const summary = lk1[lk1.length - 1]
    expect(summary.compare?.depth5.found).toBe(true)
    expect(summary.compare?.depth5.improvement).toBeCloseTo(67.43, 2)
    expect(summary.compare?.depth5.newLength).toBeCloseTo(857.56, 2)
    expect(summary.compare?.depth5Rescan.found).toBe(false)
    expect(summary.compare?.depth1.found).toBe(false)
  })

  it('apply/compare frames use the computed depth and improvement, not literals', () => {
    const apply = lk5.find((f) => f.event === 'apply')!
    const compare = lk5.find((f) => f.event === 'compare')!
    expect(apply.depth).toBe(2)
    expect(apply.gain).toBeCloseTo(67.43, 2)
    expect(apply.improvement).toBeCloseTo(67.43, 2)
    expect(apply.callout).toContain('at depth 2')
    // The compare frame (depth-5 frame 20) must also carry the improvement, so
    // the stage-6 stats panel does not say "no move" next to the +67.43 table.
    expect(compare.depth).toBe(2)
    expect(compare.gain).toBeCloseTo(67.43, 2)
    expect(compare.improvement).toBeCloseTo(67.43, 2)
    expect(compare.newLength).toBeCloseTo(857.56, 2)
    expect(compare.newTour).toEqual(apply.newTour)
    expect(compare.callout).toContain('no further move')
  })

  it('skipped probes carry their open end and are named in the copy', () => {
    const frame2 = lk5[1]
    expect(frame2.skipped).toHaveLength(1)
    expect(frame2.skipped[0]).toMatchObject({
      openEnd: 10,
      candidate: 9,
      rank: 0,
      reason: 'tour-edge',
    })
    expect(frame2.callout).toContain('Skipped from 10: 9 (rank 0, tour edge)')
    expect(frame2.summary).toContain('Skipped from 10')
  })

  it('skipSuffix groups skips by their own open end', () => {
    const skips: SkipInfo[] = [
      { openEnd: 10, candidate: 9, rank: 0, reason: 'tour-edge' },
      { openEnd: 7, candidate: 3, rank: 0, reason: 'used' },
      { openEnd: 7, candidate: 11, rank: 3, reason: 'used' },
    ]
    const text = skipSuffix(skips)
    expect(text).toContain('Skipped from 10: 9 (rank 0, tour edge)')
    expect(text).toContain(
      'Skipped from 7: 3 (rank 0, used), 11 (rank 3, used)',
    )
  })

  it('each fixture skip is labelled with its own open end', () => {
    // frame 4 (prune from 1): one used skip from 1.
    expect(lk5[3].callout).toContain('Skipped from 1: 13 (rank 0, used)')
    // frame 10 (prune from 7): four skips from 7.
    expect(lk5[9].callout).toContain(
      'Skipped from 7: 3 (rank 0, used), 0 (rank 1, tour edge), 1 (rank 2, used), 11 (rank 3, used)',
    )
    // frame 14 (prune from 0): one used skip from 0.
    expect(lk5[13].callout).toContain('Skipped from 0: 7 (rank 0, used)')
  })

  it('validate frames are valid and reject frames are invalid, from data', () => {
    const validate = lk5.find((f) => f.event === 'validate')!
    expect(validate.valid).toBe(true)
    const rejects = lk1.filter((f) => f.event === 'reject')
    expect(rejects).toHaveLength(2)
    expect(rejects.every((f) => f.valid === false)).toBe(true)
    expect(rejects.every((f) => f.cycles && f.cycles.length >= 2)).toBe(true)
  })

  it('depth-1 limit callout uses the event depth', () => {
    const depthLimit = lk1.find((f) => f.event === 'depth-limit')!
    expect(depthLimit.callout).toContain('Depth limit 1 reached')
  })

  it('the accepted-candidate copy spells out the full gain arithmetic', () => {
    const frame2 = lk5[1]
    expect(frame2.callout).toContain('g1 = +13.38 after adding (10, 13)')
    expect(frame2.callout).toContain('forced break (13, 1) adds +42.54')
    expect(frame2.callout).toContain('running gain is +55.92')
    expect(frame2.summary).toContain('forced break (13, 1) adds +42.54')
    expect(frame2.summary).toContain('running gain is +55.92')
  })

  it('the break frame and stage 6 name the two orientations', () => {
    const breakFrame = lk5[0]
    expect(breakFrame.callout).toContain('14 cities x 2 orientations = 28')
    const compare = lk5.find((f) => f.event === 'compare')!
    expect(compare.callout).toContain('28 roots (14 cities x 2 orientations)')
    const lk1Summary = lk1[lk1.length - 1]
    expect(lk1Summary.callout).toContain(
      '28 roots (14 cities x 2 orientations)',
    )
  })
})

describe('chainIsValidTour crash guard', () => {
  it('returns valid=false without throwing on a degree-failing chain', () => {
    const tour = [0, 1, 2, 3, 4, 5]
    const { next } = flatToNextPrev(tour)
    // A chain of odd length leaves city 3 with degree 1 and city 4 with degree 3,
    // exercising the non-degree-2 guard in decomposeCycles.
    const result = chainIsValidTour([0, 1, 2, 3, 4], next, tour)
    expect(result.valid).toBe(false)
    expect(Array.isArray(result.cycles)).toBe(true)
  })
})

// ── lkPass smoke ─────────────────────────────────────────────────────────────

describe('lkPass', () => {
  it('improves the crossed square once and stops', () => {
    const cities: [number, number][] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]
    const dist = distOf(cities)
    const cand = buildCandidates(dist, 3)
    const tour = [0, 1, 3, 2]
    const before = tourDist(tour, dist)
    const { tour: out, moves } = lkPass(tour, dist, cand, 1)
    expect(moves).toHaveLength(1)
    expect(tourDist(out, dist)).toBeLessThan(before)
  })

  it('intermediate tours end at the final tour', () => {
    const cities: [number, number][] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]
    const dist = distOf(cities)
    const cand = buildCandidates(dist, 3)
    const tour = [0, 1, 3, 2]
    const { tour: out, moves } = lkPass(tour, dist, cand, 1)
    expect(moves.length).toBeGreaterThan(0)
    expect(moves[moves.length - 1].tour).toEqual(out)
    expect([...moves[0].tour].sort((a, b) => a - b)).toEqual([0, 1, 2, 3])
  })
})
