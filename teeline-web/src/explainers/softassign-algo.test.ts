import { describe, it, expect } from 'vitest'
import {
  CITIES,
  N,
  INPUT_ORDER,
  TAU_STEPS,
  SINKHORN_SWEEPS,
  TIE_EPS,
  OPTIMAL_TOUR,
  OPTIMUM,
  SNAPSHOT_STEPS,
  TIED_COVER_COUNT,
  COST_MATRIX,
  CMAX,
  TAU_0,
  TAU_MIN,
  SCHEDULE,
  dist,
  tourCost,
  costOfSucc,
  succOfRoute,
  routeOfSucc,
  permutationMatrix,
  geometricSchedule,
  sinkhornTrace,
  scoresFrom,
  roundCover,
  cyclesOf,
  cheapestMergeCandidates,
  patchingTrace,
  buildFrames,
  frameCallout,
  outcomeNote,
  fmtCell,
  fmtTau,
  fmtCost,
  fmtDelta,
  fmtDelta2,
  fmtPct,
  fmtEdge,
  mergeArithmetic,
  coverArithmetic,
  type TieBreakMode,
} from './softassign-algo'

function isPermutation(succ: number[]): boolean {
  if (succ.length !== N) return false
  const seen = new Set<number>()
  for (const s of succ) {
    if (s < 0 || s >= N || seen.has(s)) return false
    seen.add(s)
  }
  return true
}

function isDerangement(succ: number[]): boolean {
  return succ.every((s, i) => s !== i)
}

const coldM = () =>
  sinkhornTrace(COST_MATRIX, SCHEDULE, SINKHORN_SWEEPS).steps[
    SNAPSHOT_STEPS.cold
  ].M

const coverFor = (mode: TieBreakMode) => roundCover(coldM(), mode)

describe('pinned fixture and schedule (task 1.1, invariants 1-2)', () => {
  it('has 8 pinned cities and the schedule constants', () => {
    expect(CITIES).toHaveLength(8)
    expect(N).toBe(8)
    expect(TAU_STEPS).toBe(20)
    expect(SINKHORN_SWEEPS).toBe(16)
    expect(TIE_EPS).toBe(1e-9)
    expect(TIED_COVER_COUNT).toBe(4)
  })

  it('cmax is 220.9072 at (4,6), with tau_0 and tau_min', () => {
    expect(dist(4, 6)).toBeCloseTo(220.9072, 4)
    expect(CMAX).toBeCloseTo(220.9072, 4)
    expect(TAU_0).toBeCloseTo(110.4536, 4)
    expect(TAU_MIN).toBeCloseTo(0.022091, 4)
  })

  it('the 20 schedule values match Decision 3 to 1e-4', () => {
    const expected = [
      110.4536, 70.55, 45.0624, 28.7827, 18.3844, 11.7427, 7.5004, 4.7907, 3.06,
      1.9545, 1.2484, 0.7974, 0.5093, 0.3253, 0.2078, 0.1327, 0.0848, 0.0541,
      0.0346, 0.0221,
    ]
    expect(SCHEDULE).toHaveLength(20)
    expect(geometricSchedule()).toHaveLength(20)
    SCHEDULE.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 4))
  })

  it('the input tour cost is 857.1015 to 1e-3', () => {
    expect(tourCost(INPUT_ORDER)).toBeCloseTo(857.1015, 3)
  })

  it('P for INPUT_ORDER is 0/1 with one 1 per row and column and zero diagonal', () => {
    const P = permutationMatrix(succOfRoute(INPUT_ORDER))
    for (let i = 0; i < N; i++) {
      const rowOnes = P[i].filter((x) => x === 1).length
      const rowZeros = P[i].filter((x) => x === 0).length
      expect(rowOnes).toBe(1)
      expect(rowZeros).toBe(N - 1)
      expect(P[i][i]).toBe(0)
    }
    for (let j = 0; j < N; j++) {
      let col = 0
      for (let i = 0; i < N; i++) col += P[i][j]
      expect(col).toBe(1)
    }
  })
})

describe('Sinkhorn trace (task 1.2, invariants 3-4 and 14)', () => {
  const trace = sinkhornTrace(COST_MATRIX, SCHEDULE, SINKHORN_SWEEPS)

  it('every recorded M is finite, non-negative, with an exact zero diagonal', () => {
    const records = [trace.rowPass, trace.colPass, ...trace.steps]
    for (const rec of records) {
      expect(rec.M).toHaveLength(N)
      for (let i = 0; i < N; i++) {
        expect(rec.M[i][i]).toBe(0)
        for (let j = 0; j < N; j++) {
          const v = rec.M[i][j]
          expect(Number.isFinite(v)).toBe(true)
          expect(v).toBeGreaterThanOrEqual(0)
        }
      }
    }
  })

  it('matches the snapshot table max and sum ranges to 1e-4', () => {
    const maxOf = (M: number[][]) => {
      let m = 0
      for (const row of M) for (const v of row) m = Math.max(m, v)
      return m
    }
    const rowSums = (M: number[][]) =>
      M.map((r) => r.reduce((a, b) => a + b, 0))
    const colSums = (M: number[][]) =>
      Array.from({ length: N }, (_, j) => M.reduce((a, r) => a + r[j], 0))

    expect(maxOf(trace.rowPass.M)).toBeCloseTo(0.2726, 4)
    for (const s of rowSums(trace.rowPass.M)) expect(s).toBeCloseTo(1, 4)
    const rpCols = colSums(trace.rowPass.M)
    expect(Math.min(...rpCols)).toBeCloseTo(0.81, 2)
    expect(Math.max(...rpCols)).toBeCloseTo(1.2087, 4)

    expect(maxOf(trace.colPass.M)).toBeCloseTo(0.2569, 4)
    for (const s of colSums(trace.colPass.M)) expect(s).toBeCloseTo(1, 4)
    const cpRows = rowSums(trace.colPass.M)
    expect(Math.min(...cpRows)).toBeCloseTo(0.9521, 4)
    expect(Math.max(...cpRows)).toBeCloseTo(1.0371, 4)

    // Sweep 16 / Hot: max 0.2580, both sums within 1e-12 of 1.
    expect(maxOf(trace.steps[SNAPSHOT_STEPS.hot].M)).toBeCloseTo(0.258, 4)
    for (const s of rowSums(trace.steps[SNAPSHOT_STEPS.hot].M)) {
      expect(Math.abs(s - 1)).toBeLessThan(1e-9)
    }
    for (const s of colSums(trace.steps[SNAPSHOT_STEPS.hot].M)) {
      expect(Math.abs(s - 1)).toBeLessThan(1e-9)
    }

    // Warm: max 0.7445.
    expect(maxOf(trace.steps[SNAPSHOT_STEPS.warm].M)).toBeCloseTo(0.7445, 4)
    // Cold: max 1.0000.
    expect(maxOf(trace.steps[SNAPSHOT_STEPS.cold].M)).toBeCloseTo(1, 4)
  })

  it('Cold sums are within 1e-9 of 1 and blocks read 0.5 within 1e-12', () => {
    const M = trace.steps[SNAPSHOT_STEPS.cold].M
    for (let i = 0; i < N; i++) {
      const row = M[i].reduce((a, b) => a + b, 0)
      const col = M.reduce((a, r) => a + r[i], 0)
      expect(Math.abs(row - 1)).toBeLessThan(1e-9)
      expect(Math.abs(col - 1)).toBeLessThan(1e-9)
    }
    // C1 = {0,1,2}, C2 = {3,4,5} entries read 0.5; C3 = {6,7} reads 1.
    for (const block of [
      [0, 1, 2],
      [3, 4, 5],
    ]) {
      for (const i of block) {
        for (const j of block) {
          if (i === j) continue
          expect(Math.abs(M[i][j] - 0.5)).toBeLessThan(1e-12)
        }
      }
    }
    expect(Math.abs(M[6][7] - 1)).toBeLessThan(1e-12)
    expect(Math.abs(M[7][6] - 1)).toBeLessThan(1e-12)
    // Symmetric within 1e-12.
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        expect(Math.abs(M[i][j] - M[j][i])).toBeLessThan(1e-12)
      }
    }
    // Cross-cluster entries below 1e-200.
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const sameCluster =
          (i < 3 && j < 3) ||
          (i >= 3 && i < 6 && j >= 3 && j < 6) ||
          (i >= 6 && j >= 6)
        if (i !== j && !sameCluster) {
          expect(M[i][j]).toBeLessThan(1e-200)
        }
      }
    }
  })

  it('pre-update matrix equals exp(-C / tau_0) off the diagonal (invariant 14)', () => {
    const tau = TAU_0
    const W = Array.from({ length: N }, () => new Array<number>(N).fill(0))
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        if (i !== j) W[i][j] = Math.exp(-COST_MATRIX[i][j] / tau)
      }
    }
    const P = permutationMatrix(succOfRoute(INPUT_ORDER))
    // Entries 0.1353 to 0.5842; row sums 1.8587 to 2.7025.
    const off = []
    const rowSums = []
    for (let i = 0; i < N; i++) {
      let row = 0
      for (let j = 0; j < N; j++) {
        if (i !== j) {
          off.push(W[i][j])
          row += W[i][j]
        }
      }
      rowSums.push(row)
    }
    expect(Math.min(...off)).toBeCloseTo(0.1353, 4)
    expect(Math.max(...off)).toBeCloseTo(0.5842, 4)
    expect(Math.min(...rowSums)).toBeCloseTo(1.8587, 4)
    expect(Math.max(...rowSums)).toBeCloseTo(2.7025, 4)
    // The display rounds the raw maximum directly to three decimals (2.702),
    // not through the 4-d.p. value (which would double-round to 2.703).
    expect(Math.max(...rowSums).toFixed(3)).toBe('2.702')
    // W[0][1] = 0.5700 where P[0][1] = 1.
    expect(W[0][1]).toBeCloseTo(0.57, 4)
    expect(P[0][1]).toBe(1)
    // Row-pass matrix is W row-normalized to 1e-12.
    const rowPass = trace.rowPass.M
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        if (i === j) continue
        expect(Math.abs(rowPass[i][j] - W[i][j] / rowSums[i])).toBeLessThan(
          1e-12,
        )
      }
    }
  })

  it('sinkhornTrace signature takes no tour and frames 2-9 are tour-independent', () => {
    // The trace only accepts a cost matrix and a schedule (no tour parameter).
    const source = import.meta.glob<string>('./softassign-algo.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    })
    const text = Object.values(source)[0]
    expect(text).toMatch(/sinkhornTrace\s*\([^)]*schedule[^)]*sweeps/)
    expect(text).not.toMatch(/sinkhornTrace\s*\([^)]*tour/)

    const defaultBuild = buildFrames('scan')
    const altBuild = buildFrames('scan', {
      inputTour: [0, 2, 4, 6, 1, 3, 5, 7],
    })
    expect(altBuild.frames.slice(1, 9)).toEqual(defaultBuild.frames.slice(1, 9))
  })
})

describe('rounding (task 1.3, invariants 5-7)', () => {
  const M = coldM()

  it('C2 block equals 0.5 * P(3->4->5) + 0.5 * P(3->5->4) within 1e-12', () => {
    const P1 = permutationMatrix([1, 2, 0, 4, 5, 3, 7, 6])
    const P2 = permutationMatrix([1, 2, 0, 5, 3, 4, 7, 6])
    for (const [i, j] of [
      [3, 4],
      [3, 5],
      [4, 3],
      [4, 5],
      [5, 3],
      [5, 4],
    ]) {
      const expected = 0.5 * P1[i][j] + 0.5 * P2[i][j]
      expect(Math.abs(M[i][j] - expected)).toBeLessThan(1e-12)
    }
  })

  it('roundCover returns the two pinned covers as derangements with 3 cycles', () => {
    const scan = roundCover(M, 'scan')
    const other = roundCover(M, 'other')
    expect(scan).toEqual([1, 2, 0, 4, 5, 3, 7, 6])
    expect(other).toEqual([1, 2, 0, 5, 3, 4, 7, 6])
    for (const succ of [scan, other]) {
      expect(isPermutation(succ)).toBe(true)
      expect(isDerangement(succ)).toBe(true)
      const cycles = cyclesOf(succ)
      expect(cycles).toHaveLength(3)
      expect(cycles.map((c) => c.length).sort()).toEqual([2, 3, 3])
      expect(costOfSucc(succ)).toBeCloseTo(589.9375, 4)
    }
  })

  it('a sub-TIE_EPS perturbation leaves the scan-order cover unchanged', () => {
    const perturbA = M.map((r) => r.slice())
    perturbA[3][5] += 1e-13
    const perturbB = M.map((r) => r.slice())
    perturbB[3][4] += 1e-13
    expect(roundCover(perturbA, 'scan')).toEqual([1, 2, 0, 4, 5, 3, 7, 6])
    expect(roundCover(perturbB, 'scan')).toEqual([1, 2, 0, 4, 5, 3, 7, 6])
  })

  it('an all-zero row still forbids the diagonal', () => {
    const zero = Array.from({ length: N }, () => new Array<number>(N).fill(0))
    const succ = roundCover(zero, 'scan')
    expect(isPermutation(succ)).toBe(true)
    expect(isDerangement(succ)).toBe(true)
  })
})

describe('assignment brute force and optimum (task 1.4, invariants 8 and 11)', () => {
  it('the port matches brute force on the snapped -M and 4 derangements score 5', () => {
    const M = coldM()
    const S = M.map((row) => row.map((x) => Math.round(x / TIE_EPS) * TIE_EPS))
    const cost = S.map((row) => row.map((x) => -x))
    for (let i = 0; i < N; i++) cost[i][i] = 1e9

    const port = roundCover(M, 'scan')
    const portCost = port.reduce((acc, j, i) => acc + cost[i][j], 0)

    let minCost = Infinity
    let score5 = 0
    const permute = (arr: number[], l: number): void => {
      if (l === arr.length) {
        const c = arr.reduce((acc, col, i) => acc + cost[i][col], 0)
        if (c < minCost) minCost = c
        const derangement = arr.every((col, i) => col !== i)
        if (derangement) {
          const score = arr.reduce((acc, col, i) => acc + S[i][col], 0)
          if (Math.abs(score - 5) < 1e-9) score5++
        }
        return
      }
      for (let i = l; i < arr.length; i++) {
        ;[arr[l], arr[i]] = [arr[i], arr[l]]
        permute(arr, l + 1)
        ;[arr[l], arr[i]] = [arr[i], arr[l]]
      }
    }
    permute([0, 1, 2, 3, 4, 5, 6, 7], 0)

    expect(portCost).toBeCloseTo(minCost, 9)
    expect(score5).toBe(TIED_COVER_COUNT)
  })

  it('OPTIMUM and OPTIMAL_TOUR match an exhaustive 7!/2 tour search', () => {
    let best = Infinity
    const rest = [1, 2, 3, 4, 5, 6, 7]
    const permute = (arr: number[], l: number): void => {
      if (l === arr.length) {
        const tour = [0, ...arr]
        // Avoid counting a tour and its reverse twice.
        if (tour[1] > tour[tour.length - 1]) return
        const c = tourCost(tour)
        if (c < best) best = c
        return
      }
      for (let i = l; i < arr.length; i++) {
        ;[arr[l], arr[i]] = [arr[i], arr[l]]
        permute(arr, l + 1)
        ;[arr[l], arr[i]] = [arr[i], arr[l]]
      }
    }
    permute(rest, 0)

    expect(best).toBeCloseTo(OPTIMUM, 9)
    expect(tourCost(OPTIMAL_TOUR)).toBeCloseTo(OPTIMUM, 9)
    // The cover cost is strictly below the optimum.
    expect(costOfSucc(coverFor('scan'))).toBeLessThan(OPTIMUM)
  })
})

describe('patching (task 1.5, invariants 9-10)', () => {
  it('scan trace matches Decision 3', () => {
    const steps = patchingTrace(coverFor('scan'))
    expect(steps).toHaveLength(2)
    expect(steps[0].candidates).toHaveLength(21)
    expect(steps[1].candidates).toHaveLength(12)

    const m1 = steps[0]
    expect(m1.applied.a).toBe(1)
    expect(m1.applied.b).toBe(5)
    expect(m1.applied.delta).toBeCloseTo(102.759, 3)
    expect(m1.applied.removed.map((e) => `${e.from}->${e.to}`)).toEqual([
      '1->2',
      '5->3',
    ])
    expect(m1.applied.added.map((e) => `${e.from}->${e.to}`)).toEqual([
      '1->3',
      '5->2',
    ])
    expect(m1.costAfter).toBeCloseTo(692.6965, 3)
    expect(m1.cyclesAfter).toHaveLength(2)

    const top1 = m1.candidates
      .slice()
      .sort((a, b) => a.delta - b.delta)
      .slice(0, 4)
    expect(top1[0].delta).toBeCloseTo(102.759, 3)
    expect(top1[1].delta).toBeCloseTo(104.5708, 3)
    expect(top1[2].delta).toBeCloseTo(108.177, 3)
    expect(top1[3].delta).toBeCloseTo(124.9365, 3)
    // Winner margin >= 1.
    expect(top1[1].delta - top1[0].delta).toBeGreaterThanOrEqual(1)

    const m2 = steps[1]
    expect(m2.applied.a).toBe(5)
    expect(m2.applied.b).toBe(6)
    expect(m2.applied.delta).toBeCloseTo(-56.534, 3)
    expect(m2.costAfter).toBeCloseTo(636.1625, 3)
    expect(cyclesOf(m2.succAfter)).toHaveLength(1)
    expect(routeOfSucc(m2.succAfter)).toEqual([0, 1, 3, 4, 5, 7, 6, 2])

    const top2 = m2.candidates
      .slice()
      .sort((a, b) => a.delta - b.delta)
      .slice(0, 4)
    expect(top2[0].delta).toBeCloseTo(-56.534, 3)
    expect(top2[1].delta).toBeCloseTo(62.765, 3)
    expect(top2[2].delta).toBeCloseTo(114.6007, 3)
    expect(top2[3].delta).toBeCloseTo(133.2261, 3)
    expect(top2[1].delta - top2[0].delta).toBeGreaterThanOrEqual(1)
  })

  it('other trace matches Decision 3', () => {
    const steps = patchingTrace(coverFor('other'))
    expect(steps).toHaveLength(2)
    expect(steps[0].candidates).toHaveLength(21)
    expect(steps[1].candidates).toHaveLength(15)

    const m1 = steps[0]
    expect(m1.applied.a).toBe(1)
    expect(m1.applied.b).toBe(6)
    expect(m1.applied.delta).toBeCloseTo(104.5708, 3)
    expect(m1.costAfter).toBeCloseTo(694.5084, 3)

    const top1 = m1.candidates
      .slice()
      .sort((a, b) => a.delta - b.delta)
      .slice(0, 4)
    expect(top1[0].delta).toBeCloseTo(104.5708, 3)
    expect(top1[1].delta).toBeCloseTo(108.177, 3)
    expect(top1[2].delta).toBeCloseTo(125.9745, 3)
    expect(top1[3].delta).toBeCloseTo(131.3094, 3)
    expect(top1[1].delta - top1[0].delta).toBeGreaterThanOrEqual(1)

    const m2 = steps[1]
    expect(m2.applied.a).toBe(1)
    expect(m2.applied.b).toBe(5)
    expect(m2.applied.delta).toBeCloseTo(-6.7736, 3)
    expect(m2.costAfter).toBeCloseTo(687.7348, 3)
    expect(routeOfSucc(m2.succAfter)).toEqual([0, 1, 4, 3, 5, 7, 6, 2])

    const top2 = m2.candidates
      .slice()
      .sort((a, b) => a.delta - b.delta)
      .slice(0, 4)
    expect(top2[0].delta).toBeCloseTo(-6.7736, 3)
    expect(top2[1].delta).toBeCloseTo(10.5251, 3)
    expect(top2[2].delta).toBeCloseTo(37.6368, 3)
    expect(top2[3].delta).toBeCloseTo(108.177, 3)
    expect(top2[1].delta - top2[0].delta).toBeGreaterThanOrEqual(1)
  })

  it('final tours and payoffs match invariant 10', () => {
    const scan = buildFrames('scan')
    expect(scan.payoff.finalTour).toEqual([0, 1, 3, 4, 5, 7, 6, 2])
    expect(scan.payoff.finalCost).toBeCloseTo(636.1625, 3)
    expect(scan.payoff.gapAbs).toBeCloseTo(0, 3)

    const other = buildFrames('other')
    expect(other.payoff.finalTour).toEqual([0, 1, 4, 3, 5, 7, 6, 2])
    expect(other.payoff.finalCost).toBeCloseTo(687.7348, 3)
    expect(other.payoff.gapAbs).toBeCloseTo(51.5723, 3)
    expect(other.payoff.gapPct).toBeCloseTo(8.11, 2)
  })

  it('a uniform matrix breaks the merge tie on the lowest-id pair', () => {
    // Mirror the solver's patching_breaks_ties_on_the_lowest_ids test.
    const C = Array.from({ length: 4 }, () => new Array<number>(4).fill(1))
    for (let i = 0; i < 4; i++) C[i][i] = 0
    const succ = [1, 0, 3, 2]
    const cands = cheapestMergeCandidates(succ, C)
    // All deltas equal; the first candidate in scan order is the lowest-id pair.
    expect(cands[0].a).toBe(0)
    expect(cands[0].b).toBe(2)
    expect(cands[0].delta).toBeCloseTo(0, 6)
  })
})

describe('buildFrames (task 1.6)', () => {
  it('produces 14 frames per mode with non-decreasing stage order', () => {
    for (const mode of ['scan', 'other'] as const) {
      const { frames } = buildFrames(mode)
      expect(frames).toHaveLength(14)
      for (let i = 1; i < frames.length; i++) {
        expect(frames[i].stage).toBeGreaterThanOrEqual(frames[i - 1].stage)
      }
    }
  })

  it('frames 1 to 7 are deep-equal across modes', () => {
    const scan = buildFrames('scan').frames
    const other = buildFrames('other').frames
    expect(scan.slice(0, 7)).toEqual(other.slice(0, 7))
  })

  it('the row-pass frame uses the new u with the old v', () => {
    const trace = sinkhornTrace(COST_MATRIX, SCHEDULE, SINKHORN_SWEEPS)
    const frame = buildFrames('scan').frames[1]
    const expected = scoresFrom(trace.rowPass.u, new Array(N).fill(0), TAU_0)
    expect(frame.matrix!.values).toEqual(expected)
  })

  it('marks the cooling-curve history, current, and not-yet-run correctly', () => {
    const frames = buildFrames('scan').frames
    for (const f of frames.slice(1, 7)) {
      expect(f.curve).not.toBeNull()
      expect(f.curve!.schedule).toHaveLength(20)
      expect(f.curve!.current).toBeGreaterThanOrEqual(0)
      expect(f.curve!.current).toBeLessThan(20)
    }
    expect(frames[5].curve!.current).toBe(4) // Warm = step 5.
    expect(frames[6].curve!.current).toBe(19) // Cold = step 20.
  })

  it('frame 8 has no cover and candidate/applied frames carry the right state', () => {
    const { frames } = buildFrames('scan')
    expect(frames[7].kind).toBe('tie')
    expect(frames[7].succ).toBeNull()
    expect(frames[7].cycles).toBeNull()

    // Frame 10 (before merge 1): pre-merge cover, cost, 3 cycles, 0 merges.
    expect(frames[9].kind).toBe('merge-candidates')
    expect(frames[9].label).toBe('before merge 1')
    expect(frames[9].cycles).toHaveLength(3)
    expect(frames[9].cost).toBeCloseTo(589.9375, 3)
    expect(frames[9].merges).toBe(0)

    // Frame 11 (after merge 1): post-merge, 2 cycles, 1 merge.
    expect(frames[10].kind).toBe('merge-applied')
    expect(frames[10].label).toBe('after merge 1')
    expect(frames[10].cycles).toHaveLength(2)
    expect(frames[10].cost).toBeCloseTo(692.6965, 3)
    expect(frames[10].merges).toBe(1)
    expect(frames[10].applied).not.toBeNull()

    // Frame 12 (before merge 2): already merged, 2 cycles, 1 merge.
    expect(frames[11].kind).toBe('merge-candidates')
    expect(frames[11].label).toBe('before merge 2')
    expect(frames[11].merges).toBe(1)
    expect(frames[11].costLabel).toBe('merged')

    // Frame 13 (after merge 2): one tour, 2 merges.
    expect(frames[12].kind).toBe('merge-applied')
    expect(frames[12].label).toBe('after merge 2')
    expect(frames[12].cycles).toHaveLength(1)
    expect(frames[12].merges).toBe(2)
    expect(frames[12].costLabel).toBe('tour')
  })

  it('only frame 14 carries the payoff and two builds are deep-equal', () => {
    for (const mode of ['scan', 'other'] as const) {
      const { frames } = buildFrames(mode)
      frames.forEach((f, i) => {
        if (i === 13) expect(f.payoff).not.toBeNull()
        else expect(f.payoff).toBeNull()
      })
      const a = buildFrames(mode)
      const b = buildFrames(mode)
      expect(a.frames).toEqual(b.frames)
      expect(a.payoff).toEqual(b.payoff)
    }
  })
})

describe('formatters and arithmetic (task 1.8, invariant 12)', () => {
  it('fmtCell, fmtCost, fmtEdge, fmtDelta, fmtPct', () => {
    expect(fmtCell(0.258)).toBe('0.258')
    expect(fmtCell(1)).toBe('1.000')
    expect(fmtCost(636.1625)).toBe('636.2')
    expect(fmtEdge(71.694)).toBe('71.69')
    expect(fmtDelta(0)).toBe('0.0')
    expect(fmtDelta(-0.000001)).toBe('-0.000001')
    expect(fmtDelta(51.5723)).toBe('+51.6')
    expect(fmtDelta2(-56.534)).toBe('-56.53')
    expect(fmtPct(0)).toBe('0.0%')
    expect(fmtPct(8.11)).toBe('+8.1%')
  })

  it('fmtTau renders schedule endpoints and snapshots', () => {
    expect(fmtTau(110.4536)).toBe('110.45')
    expect(fmtTau(18.3844)).toBe('18.38')
    expect(fmtTau(0.022091)).toBe('0.0221')
    expect(fmtTau(0.7974)).toBe('0.797')
  })

  it('the five arithmetic lines render exactly the Decision 3 strings', () => {
    // Cover line.
    expect(coverArithmetic(193.1538, 194.8332, 201.9505, 589.9375)).toBe(
      '193.15 + 194.83 + 201.95 = 589.94',
    )

    // Scan merge 1.
    expect(mergeArithmetic(86.02, 152.21, 71.69, 63.78, 102.759)).toBe(
      '86.02 + 152.21 - 71.69 - 63.78 = +102.76',
    )
    // Scan merge 2.
    expect(mergeArithmetic(106.45, 90.2, 152.21, 100.98, -56.534)).toBe(
      '106.45 + 90.20 - 152.21 - 100.98 = -56.53',
    )
    // Other merge 1.
    expect(mergeArithmetic(187.04, 90.2, 71.69, 100.98, 104.5708)).toBe(
      '187.04 + 90.20 - 71.69 - 100.98 = +104.57',
    )
    // Other merge 2.
    expect(mergeArithmetic(142.23, 106.45, 187.04, 68.41, -6.7736)).toBe(
      '142.23 + 106.45 - 187.04 - 68.41 = -6.77',
    )
  })

  it('only the cover and scan merge 2 carry the rounded-operand note', () => {
    const scan = buildFrames('scan')
    const other = buildFrames('other')
    // Cover note present (built from the frame's coverArith).
    expect(scan.frames[8].coverArith!.note).toBe(true)

    // Scan merge 2 note present; scan merge 1 note absent.
    expect(scan.frames[9].preview!.note).toBe(false)
    expect(scan.frames[12].preview!.note).toBe(true)
    // Other merge 1 and 2 notes absent.
    expect(other.frames[9].preview!.note).toBe(false)
    expect(other.frames[12].preview!.note).toBe(false)
  })

  it('nonzero deltas keep their sign and -0.0 never appears', () => {
    // Exact zero normalizes to 0.0 / 0.0% (never -0.0).
    expect(fmtDelta(0)).toBe('0.0')
    expect(fmtDelta2(0)).toBe('0.00')
    expect(fmtPct(0)).toBe('0.0%')
    // A nonzero value keeps its sign even when it would vanish at the
    // requested precision.
    expect(fmtDelta(-0.000001)).toBe('-0.000001')
    expect(fmtDelta2(-0.000001)).toBe('-0.000001')
    expect(fmtPct(-0.000001)).toBe('-0.000001%')
    expect(fmtDelta(51.5723)).toBe('+51.6')
    expect(fmtDelta2(-56.534)).toBe('-56.53')
    expect(fmtDelta(104.5708)).toBe('+104.6')
    expect(fmtPct(8.11)).toBe('+8.1%')
    // Below the six-decimal cutoff a nonzero value falls back to scientific
    // notation so its sign is never lost.
    expect(fmtDelta(1e-7)).toBe('+1.0e-7')
    expect(fmtDelta(-1e-7)).toBe('-1.0e-7')
    expect(fmtDelta2(1e-7)).toBe('+1.0e-7')
    expect(fmtDelta2(-1e-7)).toBe('-1.0e-7')
    expect(fmtPct(1e-7)).toBe('+1.0e-7%')
    expect(fmtPct(-1e-7)).toBe('-1.0e-7%')
  })
})

describe('source cleanliness (task 1.7, invariant 13)', () => {
  it('imports neither teeline-wasm nor a solver binding and performs no enumeration', () => {
    const mod = import.meta.glob<string>('./softassign-algo.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    })
    const source = Object.values(mod)[0]
    expect(source).not.toMatch(/teeline-wasm/)
    expect(source).not.toMatch(/from ['"][^'"]*wasm[^'"]*['"]/)
    expect(source).not.toMatch(/import\s*\{/)
    expect(source).not.toMatch(/permute|bruteForce|40320|8!|5040|7!/)
  })
})

describe('signed areas (supporting the final-frame outcome note)', () => {
  it('C1 and scan C2 turn the same way; other C2 turns the opposite way', () => {
    const scan = buildFrames('scan')
    const other = buildFrames('other')
    expect(scan.frames[13].signedAreas!.c1).toBeCloseTo(1756, 0)
    expect(scan.frames[13].signedAreas!.c2).toBeCloseTo(1818, 0)
    expect(other.frames[13].signedAreas!.c1).toBeCloseTo(1756, 0)
    expect(other.frames[13].signedAreas!.c2).toBeCloseTo(-1818, 0)
  })

  it('treats two negative signed areas as the same turn', () => {
    const note = outcomeNote({ c1: -100, c2: -200 })
    expect(note).toContain('turn the same way')
    expect(note).not.toContain('turns the other way')
    // Opposite signs are still detected as a direction flip.
    expect(outcomeNote({ c1: -100, c2: 200 })).toContain('turns the other way')
  })
})

describe('tie difference and detour derivation (build-review)', () => {
  const coldM = () =>
    sinkhornTrace(COST_MATRIX, SCHEDULE, SINKHORN_SWEEPS).steps[
      SNAPSHOT_STEPS.cold
    ].M

  it('frame 8 carries the computed tie difference, not a hardcoded bound', () => {
    const { frames } = buildFrames('scan')
    const tie = frames[7]
    expect(tie.tieDiff).toBeCloseTo(Math.abs(coldM()[3][4] - coldM()[3][5]), 12)
    expect(tie.tieDiff).toBeLessThan(1e-12)
    const copy = frameCallout(tie, buildFrames('scan').payoff)
    expect(copy).not.toContain('1e-12')
    expect(copy).toContain('differ by')
    expect(copy).toContain('assignment score sums the selected')
    expect(copy).toContain('Both 3-city blocks')
    expect(copy).toContain('two directions')
    expect(copy).toContain('holds $C_1$ fixed and flips only $C_2$')
    expect(copy).toContain('maximum assignment score $5.000$')
  })

  it('cycle identities survive merges (C3 keeps its id after merge 1)', () => {
    const scan = buildFrames('scan')
    // Frame 11 (after merge 1): [[0,1,3,4,5,2], [6,7]] -> origins [[1,2],[3]].
    expect(scan.frames[10].cycleOrigins).toEqual([[1, 2], [3]])
    // Frame 9 (cover): [[0,1,2],[3,4,5],[6,7]] -> [[1],[2],[3]].
    expect(scan.frames[8].cycleOrigins).toEqual([[1], [2], [3]])

    const other = buildFrames('other')
    // Other mode merge 1: [[0,1,7,6,2], [3,5,4]] -> origins [[1,3],[2]].
    expect(other.frames[10].cycleOrigins).toEqual([[1, 3], [2]])
  })

  it('derives the locked detour only when the C2 direction is reversed', () => {
    const scan = buildFrames('scan')
    const other = buildFrames('other')
    expect(scan.payoff.detour).toBeNull()
    expect(other.payoff.detour).toEqual([1, 4, 3, 5])
  })
})
