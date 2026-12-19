import { describe, it, expect } from 'vitest'
import {
  CITIES,
  S0,
  N,
  DEFAULT_ALPHA,
  dist,
  tourCost,
  tourEdges,
  edgeKey,
  enumerateMoves,
  bestImprovingMove,
  applyMove,
  localSearch,
  computeUtilities,
  penalizeMaxUtilities,
  utility,
  totalPenaltyCount,
  polish,
  simulate,
  buildFrames,
  stripRows,
  sliderValues,
  fmtDelta1,
  fmtDeltaH,
  fmtLambda,
  fmtPercent,
  moveArithmetic,
  epoch2UndoNote,
  OPTIMAL_TOUR,
  OPTIMUM,
  STRIP_VERDICT_LABEL,
  type DistFn,
  type EpochRecord,
  type MoveInfo,
  type PenaltyMap,
} from './gls-algo'

const ALPHAS = sliderValues()

describe('pinned fixture (task 1.1)', () => {
  it('has 10 cities and S0 is a permutation of 0..9', () => {
    expect(CITIES).toHaveLength(10)
    expect(N).toBe(10)
    expect([...S0].sort((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
    ])
  })

  it('g(S0) is 814.396 to 1e-3', () => {
    expect(tourCost(S0)).toBeCloseTo(814.3957, 3)
  })

  it('the ten edge lengths match Decision 3', () => {
    const expected: Record<string, number> = {
      '0-9': 116.726,
      '1-7': 110.454,
      '5-7': 98.234,
      '3-5': 93.941,
      '2-8': 82.462,
      '4-9': 78.102,
      '1-4': 69.462,
      '0-6': 65.765,
      '2-6': 53.151,
      '3-8': 46.098,
    }
    const edges = tourEdges(S0)
    expect(edges).toHaveLength(10)
    for (const e of edges) {
      const key = edgeKey(e[0], e[1])
      expect(dist(e[0], e[1]), key).toBeCloseTo(expected[key], 3)
    }
  })

  it('the brute-force optimum of the 10 cities is 738.1854911001964', () => {
    // Independently enumerate the optimum here, so the runtime module never
    // performs a factorial search in the browser.
    const rest = S0.slice(1)
    let best = Infinity
    const permute = (arr: number[], l: number): void => {
      if (l === arr.length) {
        const cost = tourCost([0, ...arr])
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
    expect(best).toBeCloseTo(738.1854911001964, 9)
    // The pinned optimal tour is a valid permutation whose cost equals that optimum.
    expect([...OPTIMAL_TOUR].sort((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
    ])
    expect(tourCost(OPTIMAL_TOUR)).toBeCloseTo(738.1854911001964, 9)
    expect(OPTIMUM).toBeCloseTo(738.1854911001964, 9)
    // The polish at 0.30 reaches this optimum.
    expect(simulate(0.3).polishedG).toBeCloseTo(738.1854911001964, 6)
  })

  it('the runtime module never performs a factorial search', () => {
    // gls-algo.ts must not enumerate tours: no permutation/brute-force code.
    const mod = import.meta.glob<string>('./gls-algo.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    })
    const source = Object.values(mod)[0]
    expect(source).not.toMatch(/bruteForce|permute|362880|9!/)
  })
})

describe('35-move enumerator (task 1.2)', () => {
  it('yields exactly 35 moves on S0, all with Delta g > 0', () => {
    const moves = enumerateMoves(S0, {})
    expect(moves).toHaveLength(35)
    for (const m of moves) expect(m.deltaG).toBeGreaterThan(0)
  })

  it('the four smallest are the strip rows of Decision 3 in order', () => {
    const moves = enumerateMoves(S0, {})
      .slice()
      .sort((a, b) => a.deltaG - b.deltaG)
    const four = moves.slice(0, 4)
    expect(four.map((m) => m.deltaG)).toHaveLength(4)
    expect(four[0].deltaG).toBeCloseTo(14.388, 3)
    expect(four[1].deltaG).toBeCloseTo(20.845, 3)
    expect(four[2].deltaG).toBeCloseTo(24.643, 3)
    expect(four[3].deltaG).toBeCloseTo(24.758, 3)

    const key = (e: readonly [number, number]) => edgeKey(e[0], e[1])
    // (1,7),(4,9) -> (1,9),(4,7)
    expect(new Set(four[0].removed.map(key))).toEqual(new Set(['1-7', '4-9']))
    expect(new Set(four[0].added.map(key))).toEqual(new Set(['1-9', '4-7']))
    // (0,9),(2,6) -> (0,2),(6,9)
    expect(new Set(four[1].removed.map(key))).toEqual(new Set(['0-9', '2-6']))
    expect(new Set(four[1].added.map(key))).toEqual(new Set(['0-2', '6-9']))
    // (2,8),(4,9) -> (2,4),(8,9)
    expect(new Set(four[2].removed.map(key))).toEqual(new Set(['2-8', '4-9']))
    expect(new Set(four[2].added.map(key))).toEqual(new Set(['2-4', '8-9']))
    // (0,9),(2,8) -> (0,8),(2,9)
    expect(new Set(four[3].removed.map(key))).toEqual(new Set(['0-9', '2-8']))
    expect(new Set(four[3].added.map(key))).toEqual(new Set(['0-8', '2-9']))
  })
})

describe('best-improvement step (task 1.3)', () => {
  it('breaks ties by the smallest (i, j)', () => {
    const mockDist: DistFn = (a, b) => {
      const M: Record<string, number> = {
        '0-1': 10,
        '0-2': 5,
        '0-3': 5,
        '0-4': 5,
        '1-2': 10,
        '1-3': 10,
        '1-4': 10,
        '2-3': 10,
        '2-4': 15,
        '3-4': 10,
      }
      return M[a < b ? `${a}-${b}` : `${b}-${a}`] ?? 0
    }
    const move = bestImprovingMove([0, 1, 2, 3, 4], {}, 0, mockDist)
    expect(move).not.toBeNull()
    expect(move!.i).toBe(0)
    expect(move!.j).toBe(2)
    expect(move!.deltaH).toBeCloseTo(-5)
  })

  it('rejects a deltaH of exactly -1e-9', () => {
    const unit: DistFn = () => 1
    const penalty = { '0-1': 1 }
    const move = bestImprovingMove([0, 1, 2, 3], penalty, 1e-9, unit)
    expect(move).toBeNull()
  })

  it('Epoch 1 at alpha=0.30 takes +20.845 / -1 / -3.587', () => {
    const trace = simulate(DEFAULT_ALPHA)
    const e1 = trace.epochs[0]
    expect(e1.moves).toHaveLength(1)
    expect(e1.moves[0].deltaG).toBeCloseTo(20.845, 3)
    expect(e1.moves[0].deltaP).toBe(-1)
    expect(e1.moves[0].deltaH).toBeCloseTo(-3.587, 3)
  })
})

describe('utilities and the tie-all rule (task 1.4)', () => {
  it('penalizes all four edges of a 10x10 square in one epoch', () => {
    const coords: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]
    const squareDist: DistFn = (a, b) =>
      Math.hypot(coords[b][0] - coords[a][0], coords[b][1] - coords[a][1])
    const penalty: PenaltyMap = {}
    const utilities = computeUtilities([0, 1, 2, 3], penalty, squareDist)
    expect(utilities).toHaveLength(4)
    for (const u of utilities) expect(u.utility).toBeCloseTo(10)
    const penalized = penalizeMaxUtilities(utilities, penalty)
    expect(penalized).toHaveLength(4)
    expect(Object.keys(penalty)).toHaveLength(4)
  })

  it('a p=2 edge utility is c / 3', () => {
    expect(utility(30, 2)).toBeCloseTo(10)
    expect(utility(30, 0)).toBeCloseTo(30)
    expect(utility(30, 1)).toBeCloseTo(15)
  })

  it('an epoch ending at g === bestG leaves bestTour unchanged', () => {
    const trace = simulate(DEFAULT_ALPHA)
    // Epoch 3 ends at g = bestG = 738.1855, so bestTour must not change from Epoch 2.
    expect(trace.epochs[2].g).toBeCloseTo(trace.epochs[2].bestG, 3)
    expect(trace.epochs[2].bestTour).toEqual(trace.epochs[1].bestTour)
  })
})

describe('epoch loop and polish (task 1.5)', () => {
  it('matches every row of the alpha=0.30 trace to 1e-3', () => {
    const trace = simulate(0.3)
    expect(trace.s0G).toBeCloseTo(814.3957, 3)

    const rows = [
      {
        penalized: ['0-9'],
        lambda: 24.4319,
        g: 835.2407,
        h: 835.2407,
        best: 814.3957,
        onTour: 0,
        total: 1,
      },
      {
        penalized: ['0-2'],
        lambda: 25.0572,
        g: 738.1855,
        h: 738.1855,
        best: 738.1855,
        onTour: 0,
        total: 2,
      },
      {
        penalized: ['0-1'],
        lambda: 22.1456,
        g: 738.1855,
        h: 760.3311,
        best: 738.1855,
        onTour: 1,
        total: 3,
      },
      {
        penalized: ['5-7'],
        lambda: 22.1456,
        g: 748.2106,
        h: 770.3562,
        best: 738.1855,
        onTour: 1,
        total: 4,
      },
      {
        penalized: ['1-7'],
        lambda: 22.4463,
        g: 738.1855,
        h: 783.0781,
        best: 738.1855,
        onTour: 2,
        total: 5,
      },
      {
        penalized: ['3-5'],
        lambda: 22.1456,
        g: 738.1855,
        h: 804.6222,
        best: 738.1855,
        onTour: 3,
        total: 6,
      },
    ]
    expect(trace.epochs).toHaveLength(6)
    trace.epochs.forEach((e, i) => {
      const row = rows[i]
      expect(e.penalizedEdges.map((p) => edgeKey(p[0], p[1]))).toEqual(
        row.penalized,
      )
      expect(e.lambda).toBeCloseTo(row.lambda, 3)
      expect(e.g).toBeCloseTo(row.g, 3)
      expect(e.h).toBeCloseTo(row.h, 3)
      expect(e.bestG).toBeCloseTo(row.best, 3)
      expect(e.onTourCount).toBe(row.onTour)
      expect(e.totalCount).toBe(row.total)
    })

    // The three Epoch 2 moves.
    const m2 = trace.epochs[1].moves
    expect(m2).toHaveLength(3)
    expect(m2[0].deltaG).toBeCloseTo(2.902, 3)
    expect(m2[0].deltaP).toBe(-1)
    expect(m2[0].deltaH).toBeCloseTo(-22.155, 3)
    expect(m2[1].deltaG).toBeCloseTo(-54.368, 3)
    expect(m2[1].deltaP).toBe(0)
    expect(m2[2].deltaG).toBeCloseTo(-45.589, 3)
    expect(m2[2].deltaP).toBe(0)

    // Tours.
    expect(trace.epochs[0].afterMoves[0]).toEqual([
      0, 2, 8, 3, 5, 7, 1, 4, 9, 6,
    ])
    expect(trace.epochs[1].afterMoves[2]).toEqual([
      0, 1, 4, 7, 5, 3, 8, 9, 2, 6,
    ])
    expect(trace.epochs[3].afterMoves[0]).toEqual([
      0, 1, 7, 4, 5, 3, 8, 9, 2, 6,
    ])

    // Polish: 0 moves, cost equals the brute-force optimum.
    expect(trace.polishMoves).toBe(0)
    expect(trace.polishedG).toBeCloseTo(738.1855, 3)
  })

  it('matches every row of the alpha=0.10 trace to 1e-3', () => {
    const trace = simulate(0.1)
    const penalized = trace.epochs.map((e) =>
      e.penalizedEdges.map((p) => edgeKey(p[0], p[1])),
    )
    expect(penalized).toEqual([
      ['0-9'],
      ['1-7'],
      ['5-7'],
      ['3-5'],
      ['2-8'],
      ['4-9'],
    ])
    expect(trace.epochs[0].lambda).toBeCloseTo(8.144, 3)
    // Epochs 1..5 make no move; Epoch 6 takes +14.388 / -2 / -1.900.
    for (let i = 0; i < 5; i++) expect(trace.epochs[i].moves).toHaveLength(0)
    const m6 = trace.epochs[5].moves
    expect(m6).toHaveLength(1)
    expect(m6[0].deltaG).toBeCloseTo(14.388, 3)
    expect(m6[0].deltaP).toBe(-2)
    expect(m6[0].deltaH).toBeCloseTo(-1.9, 3)
    expect(trace.epochs[5].g).toBeCloseTo(828.7835, 3)
    expect(trace.bestG).toBeCloseTo(814.3957, 3)
    expect(trace.polishMoves).toBe(0)
    expect(trace.polishedG).toBeCloseTo(814.3957, 3)
  })

  it('matches every row of the alpha=0.80 trace to 1e-3', () => {
    const trace = simulate(0.8)
    expect(trace.epochs[0].lambda).toBeCloseTo(65.1517, 3)
    expect(trace.epochs[0].moves[0].deltaH).toBeCloseTo(-44.307, 3)
    expect(trace.epochs[1].g).toBeCloseTo(738.1855, 3)
    // Epoch 3 penalizes (0,1) and takes +54.368 / -1 / -4.687 to 792.5537.
    expect(
      trace.epochs[2].penalizedEdges.map((p) => edgeKey(p[0], p[1])),
    ).toEqual(['0-1'])
    expect(trace.epochs[2].moves[0].deltaG).toBeCloseTo(54.368, 3)
    expect(trace.epochs[2].moves[0].deltaP).toBe(-1)
    expect(trace.epochs[2].moves[0].deltaH).toBeCloseTo(-4.687, 3)
    expect(trace.epochs[2].g).toBeCloseTo(792.5537, 3)
    // Epoch 4 penalizes (0,4) and returns to 738.1855.
    expect(
      trace.epochs[3].penalizedEdges.map((p) => edgeKey(p[0], p[1])),
    ).toEqual(['0-4'])
    expect(trace.epochs[3].g).toBeCloseTo(738.1855, 3)
    expect(trace.epochs[4].g).toBeCloseTo(748.2106, 3)
    expect(trace.epochs[5].g).toBeCloseTo(738.1855, 3)
    expect(trace.polishMoves).toBe(0)
    expect(trace.polishedG).toBeCloseTo(738.1855, 3)
  })
})

describe('polish unlock (task 1.6)', () => {
  it('the unpenalized polish applies a move the penalized inner loop blocks', () => {
    const coords: [number, number][] = [
      [0, 0],
      [10, 0],
      [5, 100],
      [15, 0],
    ]
    const mockDist: DistFn = (a, b) =>
      Math.hypot(coords[b][0] - coords[a][0], coords[b][1] - coords[a][1])
    const tour = [0, 1, 2, 3]
    // The only move (0,2) improves true cost (deltaG ~ -5.37) but adds the
    // penalized edge (0,2), so with a large lambda its deltaH stays >= 0.
    const penalty = { '0-2': 1 }
    const before = tourCost(tour, mockDist)
    const { moves } = localSearch(tour, penalty, 10, mockDist)
    expect(moves).toHaveLength(0)
    const polished = polish(tour, mockDist)
    expect(polished.moves).toBe(1)
    expect(tourCost(polished.tour, mockDist)).toBeLessThan(before)
  })
})

describe('buildFrames and the frame rule (task 1.7)', () => {
  it('produces 23 / 19 / 25 frames at 0.30 / 0.10 / 0.80', () => {
    expect(buildFrames(0.3).frames).toHaveLength(23)
    expect(buildFrames(0.1).frames).toHaveLength(19)
    expect(buildFrames(0.8).frames).toHaveLength(25)
  })

  it('stage order never decreases', () => {
    for (const alpha of ALPHAS) {
      const frames = buildFrames(alpha).frames
      for (let i = 1; i < frames.length; i++) {
        expect(frames[i].stage).toBeGreaterThanOrEqual(frames[i - 1].stage)
      }
    }
  })

  it('no-move is emitted only in Stage 4 when Epoch 1 makes zero moves', () => {
    for (const alpha of ALPHAS) {
      const { frames } = buildFrames(alpha)
      const trace = simulate(alpha)
      const noMove = frames.filter((f) => f.kind === 'no-move')
      if (trace.epochs[0].moves.length === 0) {
        expect(noMove).toHaveLength(1)
        expect(noMove[0].stage).toBe(4)
      } else {
        expect(noMove).toHaveLength(0)
      }
      // Zero-move Stage 5 epochs go straight from penalty to close.
      for (let idx = 1; idx < trace.epochs.length; idx++) {
        if (trace.epochs[idx].moves.length === 0) {
          const stage5 = frames.filter(
            (f) => f.stage === 5 && f.epoch === trace.epochs[idx].epoch,
          )
          expect(stage5.map((f) => f.kind)).toEqual(['penalize', 'close'])
        }
      }
    }
  })

  it('best only steps down on close frames (frame chronology)', () => {
    // The future best must not be revealed before the epoch that finds it:
    // in-progress penalty and move frames carry the previous epoch's best, and
    // only a close frame applies that epoch's best update.
    for (const alpha of ALPHAS) {
      const trace = simulate(alpha)
      const frames = buildFrames(alpha).frames
      for (const f of frames) {
        if (f.epoch === 0) {
          expect(f.bestG).toBeCloseTo(trace.s0G, 6)
          expect(f.bestTour).toEqual(S0)
          continue
        }
        const epochIdx = f.epoch - 1 // 0-based index into trace.epochs
        if (f.kind === 'close') {
          expect(f.bestG).toBeCloseTo(trace.epochs[epochIdx].bestG, 6)
          expect(f.bestTour).toEqual(trace.epochs[epochIdx].bestTour)
        } else if (f.stage <= 4) {
          // Stages 2/3/4 are Epoch 1 in progress: best is still s0.
          expect(f.bestG).toBeCloseTo(trace.s0G, 6)
          expect(f.bestTour).toEqual(S0)
        } else {
          // Stage 5 in-progress frames carry the previous epoch's best.
          const prev = trace.epochs[epochIdx - 1]
          expect(f.bestG).toBeCloseTo(prev.bestG, 6)
          expect(f.bestTour).toEqual(prev.bestTour)
        }
      }
    }
  })

  it('Stage 6 polish and summary use the polished tour with lambda = 0 and h = g', () => {
    for (const alpha of ALPHAS) {
      const { frames } = buildFrames(alpha)
      const trace = simulate(alpha)
      for (const kind of ['polish', 'summary'] as const) {
        const f = frames.find((x) => x.stage === 6 && x.kind === kind)!
        expect(f.tour).toEqual(trace.polishedTour)
        expect(f.g).toBeCloseTo(trace.polishedG, 6)
        expect(f.lambda).toBe(0)
        expect(f.h).toBeCloseTo(f.g, 6)
        expect(f.totalCount).toBe(totalPenaltyCount(trace.penalty))
        // The post-run penalty map is retained verbatim, not just its count.
        expect(f.penalty).toEqual(trace.penalty)
      }
    }
  })

  it('Stage 1 and 2 frames are deep-equal across all 15 slider values', () => {
    const reference = buildFrames(ALPHAS[0]).frames.slice(0, 3)
    for (const alpha of ALPHAS.slice(1)) {
      const frames = buildFrames(alpha).frames
      expect(frames.slice(0, 3)).toEqual(reference)
    }
  })

  it('two builds of the same alpha are deep-equal', () => {
    for (const alpha of ALPHAS) {
      const a = buildFrames(alpha)
      const b = buildFrames(alpha)
      expect(a.frames).toEqual(b.frames)
      expect(a.payoff).toEqual(b.payoff)
    }
  })

  it('payoff at 0.30 is the Decision 3 value to 1e-2', () => {
    const { payoff } = buildFrames(0.3)
    expect(payoff.s0G).toBeCloseTo(814.396, 2)
    expect(payoff.bestG).toBeCloseTo(738.186, 2)
    expect(payoff.polishedG).toBeCloseTo(738.186, 2)
    expect(payoff.polishMoves).toBe(0)
    expect(payoff.deltaG).toBeCloseTo(-76.21, 2)
    expect(payoff.pct).toBeCloseTo(-9.36, 2)
  })
})

describe('frame invariants across all 15 slider values (task 1.8)', () => {
  it('h === g + lambda * onTourSum on every frame', () => {
    for (const alpha of ALPHAS) {
      for (const f of buildFrames(alpha).frames) {
        expect(f.h).toBeCloseTo(f.g + f.lambda * f.onTourSum, 9)
      }
    }
  })

  it('bestG never increases', () => {
    for (const alpha of ALPHAS) {
      const frames = buildFrames(alpha).frames
      for (let i = 1; i < frames.length; i++) {
        expect(frames[i].bestG).toBeLessThanOrEqual(frames[i - 1].bestG + 1e-9)
      }
    }
  })

  it('penalties are keyed (min, max) and (0,9) keeps p=1 off tour after Epoch 1 at 0.30', () => {
    const trace = simulate(0.3)
    const e1 = trace.epochs[0]
    for (const key of Object.keys(e1.penalty)) {
      const [a, b] = key.split('-').map(Number)
      expect(a).toBeLessThan(b)
    }
    expect(e1.penalty['0-9']).toBe(1)
    // (0,9) is off the post-move tour and does not count toward h.
    const postTour = e1.afterMoves[0]
    expect(tourEdges(postTour).map((e) => edgeKey(e[0], e[1]))).not.toContain(
      '0-9',
    )
    expect(e1.onTourCount).toBe(0)
    expect(e1.totalCount).toBe(1)
  })

  it('every utility maximum is unique', () => {
    for (const alpha of ALPHAS) {
      for (const e of simulate(alpha).epochs) {
        const max = Math.max(...e.utilities.map((u) => u.utility))
        const winners = e.utilities.filter((u) => u.utility === max)
        expect(winners).toHaveLength(1)
        expect(e.penalizedEdges).toHaveLength(1)
      }
    }
  })

  it('every decision margin is at least 0.01 (invariant 8)', () => {
    for (const alpha of ALPHAS) {
      const trace = simulate(alpha)
      for (const e of trace.epochs) {
        // Replay the inner loop scan by scan, including the terminating scan and
        // zero-move epochs.
        let tour = e.startTour.slice()
        const seen = new Set<string>()
        for (let step = 0; step <= e.moves.length; step++) {
          const all = enumerateMoves(tour, e.penalty).map((m) => ({
            m,
            dh: m.deltaG + e.lambda * m.deltaP,
          }))
          // Every rejected move stays at least 0.01 above the threshold.
          for (const { dh } of all) {
            if (dh >= -1e-9) expect(dh).toBeGreaterThanOrEqual(0.01)
          }
          // The argmin gap between two improving moves stays at least 0.01.
          const improving = all
            .filter((x) => x.dh < -1e-9)
            .sort((a, b) => a.dh - b.dh)
          if (improving.length >= 2) {
            expect(improving[1].dh - improving[0].dh).toBeGreaterThanOrEqual(
              0.01,
            )
          }
          if (step < e.moves.length) {
            const chosen = e.moves[step]
            expect(Math.abs(chosen.deltaH)).toBeGreaterThanOrEqual(0.01)
            const key = `${chosen.i}-${chosen.j}`
            expect(seen.has(key)).toBe(false)
            seen.add(key)
            tour = applyMove(tour, chosen)
          }
        }
      }
    }
  })

  it('Stage 6 frames satisfy invariant 11 across all 15 slider values', () => {
    for (const alpha of ALPHAS) {
      const { frames } = buildFrames(alpha)
      const trace = simulate(alpha)
      const stage6 = frames.filter((f) => f.stage === 6)
      expect(stage6).toHaveLength(2)
      for (const f of stage6) {
        expect(f.lambda).toBe(0)
        expect(f.tour).toEqual(trace.polishedTour)
        expect(f.g).toBeCloseTo(trace.polishedG, 6)
        expect(f.h).toBeCloseTo(f.g, 6)
        expect(f.totalCount).toBe(totalPenaltyCount(trace.penalty))
        expect(f.penalty).toEqual(trace.penalty)
      }
    }
  })
})

describe('display arithmetic helper (task 1.9)', () => {
  function round1(x: number): number {
    return Number(fmtDelta1(x))
  }
  function round2(x: number): number {
    return Number(fmtLambda(x))
  }
  function roundH(x: number): number {
    return Number(fmtDeltaH(x))
  }

  it('shown operands re-add to the shown Delta h within 0.1 for every move and strip row', () => {
    for (const alpha of ALPHAS) {
      const { frames } = buildFrames(alpha)
      for (const f of frames) {
        if (f.move) {
          const shown = roundH(f.move.deltaH)
          const reAdd = round1(f.move.deltaG) + round2(f.lambda) * f.move.deltaP
          expect(Math.abs(reAdd - shown)).toBeLessThanOrEqual(0.1)
        }
        if (f.strip) {
          for (const row of f.strip) {
            const shown = roundH(row.deltaH)
            const reAdd = round1(row.deltaG) + round2(f.lambda) * row.deltaP
            expect(Math.abs(reAdd - shown)).toBeLessThanOrEqual(0.1)
          }
        }
      }
    }
  })

  it('normalizes -0.0 to 0.0 for deltas and percentages', () => {
    expect(fmtDelta1(-0.000001)).toBe('0.0')
    expect(fmtDelta1(0)).toBe('0.0')
    expect(fmtPercent(-0.000001)).toBe('0.0%')
    expect(fmtPercent(0)).toBe('0.0%')
    expect(fmtDelta1(20.845)).toBe('+20.8')
    expect(fmtDelta1(-3.587)).toBe('-3.6')
    expect(fmtLambda(24.4319)).toBe('24.43')
  })

  it('moveArithmetic renders the escape-move line', () => {
    expect(moveArithmetic(20.845, 24.4319, -1, -3.587)).toBe(
      '+20.8 + 24.43 * (-1) = -3.6',
    )
  })

  it('fmtDeltaH preserves the sign of a nonzero move that would vanish at one decimal', () => {
    expect(fmtDeltaH(-0.0228937)).toBe('-0.023')
    expect(fmtDeltaH(-3.587)).toBe('-3.6')
    expect(fmtDeltaH(0)).toBe('0.0')
    // Genuine zero stays 0.0, not -0.0.
    expect(fmtDeltaH(-0.000001)).toBe('0.0')
    // At alpha=0.25 the reachable Epoch 3 escape has a negative Delta h that
    // must read negative, not 0.0.
    const trace = simulate(0.25)
    const escape = trace.epochs[2].moves.find(
      (m) => m.deltaP === -1 && Math.abs(m.deltaH) < 0.1,
    )!
    expect(escape.deltaH).toBeLessThan(0)
    expect(fmtDeltaH(escape.deltaH)).toMatch(/^-0\.\d{3}$/)
    expect(
      moveArithmetic(
        escape.deltaG,
        trace.epochs[2].lambda,
        escape.deltaP,
        escape.deltaH,
      ),
    ).toContain('= -0.')
  })

  it('gls-algo.ts imports neither teeline-wasm nor a solver binding', () => {
    const mod = import.meta.glob<string>('./gls-algo.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    })
    const source = Object.values(mod)[0]
    expect(source).not.toMatch(/teeline-wasm/)
    expect(source).not.toMatch(/from ['"][^'"]*wasm[^'"]*['"]/)
    expect(source).not.toMatch(/import\s*\{/)
  })
})

describe('strip verdicts (supporting tasks 4.2 and 4.5)', () => {
  it('at 0.30 the +20.8 row is selected and +24.8 is rejected', () => {
    const trace = simulate(0.3)
    const rows = stripRows(trace.epochs[0].penalty, trace.epochs[0].lambda)
    const dg = (r: (typeof rows)[number]) => r.deltaG
    const row208 = rows.find((r) => Math.abs(dg(r) - 20.845) < 1e-3)!
    const row248 = rows.find((r) => Math.abs(dg(r) - 24.758) < 1e-3)!
    expect(row208.deltaP).toBe(-1)
    expect(row208.deltaH).toBeCloseTo(-3.587, 3)
    expect(row208.verdict).toBe('selected')
    expect(row248.deltaP).toBe(-1)
    expect(row248.deltaH).toBeCloseTo(0.326, 3)
    expect(row248.verdict).toBe('rejected')
  })

  it('at 0.35 the +24.8 row reads improves-h', () => {
    const trace = simulate(0.35)
    const rows = stripRows(trace.epochs[0].penalty, trace.epochs[0].lambda)
    const row248 = rows.find((r) => Math.abs(r.deltaG - 24.758) < 1e-3)!
    expect(row248.deltaH).toBeLessThan(0)
    expect(row248.verdict).toBe('improves-h')
    expect(STRIP_VERDICT_LABEL[row248.verdict]).toBe('improves h, not best')
  })
})

describe('undo note and Stage 4 strip', () => {
  it('the Epoch 2 undo note is built from computed values at a non-default alpha', () => {
    const frames = buildFrames(0.8).frames
    const noteFrame = frames.find(
      (f) => f.stage === 5 && f.epoch === 2 && f.kind === 'move',
    )!
    expect(noteFrame.note).toBeTruthy()
    // The undo scores -20.8 and the note reports the computed Delta p = 0.
    expect(noteFrame.note).toContain('Undoing Epoch 1 scores -20.8')
    expect(noteFrame.note).toContain('refunds $\\lambda$')
    expect(noteFrame.note).toContain('charges it back')
    expect(noteFrame.note).toContain('Delta p = 0')
    expect(noteFrame.note).toContain('wins')
  })

  it('the undo note is absent when the undo would not lose', () => {
    // At 0.10 Epoch 1 makes no move, so there is no undo comparison at all.
    const frames = buildFrames(0.1).frames
    const stage5 = frames.filter((f) => f.stage === 5)
    for (const f of stage5) expect(f.note).toBeNull()
  })

  it('the s0 strip appears only on the first Stage 4 move frame', () => {
    // Epoch 1 has at most one move on the pinned fixture; the strip must not be
    // attached to any later (nonexistent) move frame.
    for (const alpha of ALPHAS) {
      const frames = buildFrames(alpha).frames
      const stage4Moves = frames.filter(
        (f) => f.stage === 4 && f.kind === 'move',
      )
      for (let k = 0; k < stage4Moves.length; k++) {
        if (k === 0) expect(stage4Moves[k].strip).toBeTruthy()
        else expect(stage4Moves[k].strip).toBeNull()
      }
    }
  })

  it('the selected move is always present in the strip', () => {
    for (const alpha of ALPHAS) {
      const trace = simulate(alpha)
      const e1 = trace.epochs[0]
      if (e1.moves.length === 0) continue
      const rows = stripRows(e1.penalty, e1.lambda)
      const selected = rows.filter((r) => r.verdict === 'selected')
      expect(selected).toHaveLength(1)
      const move = e1.moves[0]
      const key = (e: readonly [number, number]) => edgeKey(e[0], e[1])
      expect(new Set(selected[0].removed.map(key))).toEqual(
        new Set(move.removed.map(key)),
      )
      expect(new Set(selected[0].added.map(key))).toEqual(
        new Set(move.added.map(key)),
      )
    }
  })

  it('stripRows appends the best move when it is not one of the four cheapest', () => {
    const rows = stripRows({ '1-4': 1 }, 200)
    expect(rows).toHaveLength(5)
    const appended = rows[4]
    const key = (e: readonly [number, number]) => edgeKey(e[0], e[1])
    expect(new Set(appended.removed.map(key))).toEqual(new Set(['1-4', '5-7']))
    expect(new Set(appended.added.map(key))).toEqual(new Set(['4-7', '1-5']))
    expect(appended.deltaG).toBeCloseTo(57.535, 3)
    expect(appended.deltaP).toBe(-1)
    expect(appended.deltaH).toBeCloseTo(-142.465, 3)
    expect(appended.verdict).toBe('selected')
  })

  it('the undo note is absent when Epoch 1 made more than one move', () => {
    const escape = e1Move(20.845, -1, -3.587)
    const winner = e1Move(2.902, -1, -22.155)
    const e1 = {
      moves: [escape, escape],
      penalty: {},
      lambda: 0,
      startTour: S0,
      afterMoves: [],
      g: 0,
      h: 0,
      bestG: 0,
      bestTour: [],
      onTourSum: 0,
      onTourCount: 0,
      totalCount: 0,
      utilities: [],
      penalizedEdges: [],
      epoch: 1,
    } as unknown as EpochRecord
    const e2 = {
      moves: [winner],
      penalty: { '0-9': 1, '0-2': 1 },
      lambda: 25.0572,
      startTour: [0, 2, 8, 3, 5, 7, 1, 4, 9, 6],
    } as unknown as EpochRecord
    expect(epoch2UndoNote(e1, e2)).toBe('')
  })
})

function e1Move(deltaG: number, deltaP: number, deltaH: number): MoveInfo {
  return {
    i: 0,
    j: 8,
    removed: [
      [0, 9],
      [2, 6],
    ],
    added: [
      [0, 2],
      [6, 9],
    ],
    deltaG,
    deltaP,
    deltaH,
  }
}
