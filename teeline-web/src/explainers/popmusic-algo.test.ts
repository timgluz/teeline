import { describe, it, expect } from 'vitest'
import {
  CITIES,
  N_CITIES,
  R,
  SEED_TOUR,
  MAX_PASSES,
  buildFrames,
  hasSeamCrossing,
  heldKarpPath,
  makeEdge,
  optimizeWindow,
  passWindows,
  simulate,
  tourCrossings,
  tourLength,
  windowLayout,
  type Frame,
  type Pt,
  type WindowEval,
} from './popmusic-algo'

function sorted(tour: number[]): number[] {
  return [...tour].sort((a, b) => a - b)
}

const IDENTITY_16 = Array.from({ length: 16 }, (_, i) => i)

function positions(start: number, len: number, n: number): number[] {
  const out: number[] = []
  for (let k = 0; k < len; k++) out.push((start + k) % n)
  return out
}

// A packed (m + 2)^2 matrix for a window, with the solver's local indexing:
// interior 0..m-1, start m, end m+1.
function windowMatrix(coords: Pt[], cities: number[]): number[] {
  const m = cities.length - 2
  const stride = m + 2
  const matrix = new Array<number>(stride * stride)
  const localCity = (local: number): number => {
    if (local < m) return cities[local + 1]
    if (local === m) return cities[0]
    return cities[cities.length - 1]
  }
  for (let a = 0; a < stride; a++) {
    const ca = localCity(a)
    for (let b = 0; b < stride; b++) {
      const cb = localCity(b)
      matrix[a * stride + b] =
        ca === cb
          ? 0
          : Math.hypot(coords[cb].x - coords[ca].x, coords[cb].y - coords[ca].y)
    }
  }
  return matrix
}

function pathCost(matrix: number[], m: number, order: number[]): number {
  const stride = m + 2
  const d = (a: number, b: number) => matrix[a * stride + b]
  if (order.length === 0) return d(m, m + 1)
  let total = d(m, order[0])
  for (let i = 0; i < order.length - 1; i++) total += d(order[i], order[i + 1])
  return total + d(order[order.length - 1], m + 1)
}

function permutations(arr: number[]): number[][] {
  if (arr.length <= 1) return [arr]
  const out: number[][] = []
  for (let i = 0; i < arr.length; i++) {
    const rest = arr.slice(0, i).concat(arr.slice(i + 1))
    for (const p of permutations(rest)) out.push([arr[i], ...p])
  }
  return out
}

function bruteForce(matrix: number[], m: number): number {
  let best = Infinity
  for (const order of permutations(Array.from({ length: m }, (_, i) => i))) {
    const cost = pathCost(matrix, m, order)
    if (cost < best) best = cost
  }
  return best
}

// The mirror-symmetric window from design.md Decision 8.
const MIRROR_COORDS: Pt[] = [
  { x: 0, y: 0 }, // 0: u (start)
  { x: 10, y: 5 }, // 1
  { x: 10, y: -5 }, // 2
  { x: 30, y: -5 }, // 3
  { x: 30, y: 5 }, // 4
  { x: 40, y: 0 }, // 5: v (end)
]

describe('pinned fixture', () => {
  it('the seed is a permutation of 16 cities', () => {
    expect(N_CITIES).toBe(16)
    expect(CITIES).toHaveLength(16)
    expect(SEED_TOUR).toHaveLength(16)
    expect(sorted(SEED_TOUR)).toEqual(IDENTITY_16)
  })

  it('the seed length is 900.132 to three decimals', () => {
    expect(tourLength(SEED_TOUR)).toBeCloseTo(900.132, 3)
  })

  it('the seed has exactly the two pinned crossings', () => {
    const keys = tourCrossings(SEED_TOUR)
      .map(([a, b]) => [makeEdge(...a).join('-'), makeEdge(...b).join('-')])
      .map((pair) => pair.sort().join(' x '))
      .sort()
    expect(keys).toEqual(['1-3 x 2-4', '10-12 x 11-13'])
  })
})

describe('window layout', () => {
  it('lays out ceil(n/R) starts per offset at (offset + kR) mod n', () => {
    expect(passWindows('both').map((w) => w.start)).toEqual([
      0, 6, 12, 3, 9, 15,
    ])
    expect(passWindows('offset0').map((w) => w.start)).toEqual([0, 6, 12])
  })

  it('W12 and W15 wrap across the 15 -> 0 seam and overlap W0', () => {
    const w0 = positions(0, R, N_CITIES)
    const w12 = positions(12, R, N_CITIES)
    const w15 = positions(15, R, N_CITIES)
    expect(w12).toEqual([12, 13, 14, 15, 0, 1])
    expect(w15).toEqual([15, 0, 1, 2, 3, 4])
    const overlap = (a: number[], b: number[]) => a.filter((x) => b.includes(x))
    expect(overlap(w12, w0).length).toBeGreaterThan(0)
    expect(overlap(w15, w0).length).toBeGreaterThan(0)
    expect(windowLayout(SEED_TOUR, 12, 1, 0).cities).toEqual([
      11, 13, 14, 15, 0, 1,
    ])
  })

  it('pins the first and last city and keeps the four interior cities', () => {
    const w0 = windowLayout(SEED_TOUR, 0, 1, 0)
    expect(w0.u).toBe(0)
    expect(w0.v).toBe(5)
    expect(w0.interior).toEqual([1, 3, 2, 4])
  })
})

describe('held-karp path DP', () => {
  it('matches brute force over every interior permutation on fixture windows', () => {
    for (const { offset, start } of passWindows('both')) {
      const cities = windowLayout(SEED_TOUR, start, 1, offset).cities
      const matrix = windowMatrix(CITIES, cities)
      const m = cities.length - 2
      const res = heldKarpPath(matrix, m)!
      expect(res.cost).toBeCloseTo(bruteForce(matrix, m), 9)
      expect(pathCost(matrix, m, res.order)).toBeCloseTo(res.cost, 9)
    }
  })

  it('returns the mirror order [1,0,3,2] at a bit-identical cost', () => {
    const cities = [0, 1, 2, 3, 4, 5] // u, interior (1,2,3,4), v
    const matrix = windowMatrix(MIRROR_COORDS, cities)
    const m = 4
    const res = heldKarpPath(matrix, m)!
    expect(res.order).toEqual([1, 0, 3, 2])
    const d = (a: number, b: number) => matrix[a * (m + 2) + b]
    let current = d(m, 0)
    for (let i = 1; i < m; i++) current += d(i - 1, i)
    current += d(m - 1, m + 1)
    expect(res.cost).toBe(current)
  })
})

describe('optimizeWindow verdicts', () => {
  it('splices W0 with a strict improvement', () => {
    const tour = [...SEED_TOUR]
    const result = optimizeWindow(tour, 0, 0, 1)
    expect(result.verdict).toBe('splice')
    expect(result.candidate).toBeLessThan(result.current - result.eps)
    expect(result.delta).toBeCloseTo(-81.645, 3)
    expect(result.interiorAfter).toEqual([1, 2, 3, 4])
    expect(result.u).toBe(0)
    expect(result.v).toBe(5)
    expect(tour[0]).toBe(0)
    expect(tour[5]).toBe(5)
    expect(sorted(tour)).toEqual(IDENTITY_16)
  })

  it('leaves W6 unchanged (identity order)', () => {
    const tour = [...SEED_TOUR]
    optimizeWindow(tour, 0, 0, 1) // apply W0 first, matching the scan
    const result = optimizeWindow(tour, 6, 0, 1)
    expect(result.verdict).toBe('unchanged')
    expect(result.identity).toBe(true)
    expect(result.order).toEqual([0, 1, 2, 3])
    expect(result.delta).toBeCloseTo(0, 6)
  })

  it('rejects the mirror window as within eps', () => {
    const tour = [0, 1, 2, 3, 4, 5]
    const result = optimizeWindow(tour, 0, 0, 1, 6, MIRROR_COORDS)
    expect(result.verdict).toBe('within-eps')
    expect(result.identity).toBe(false)
    expect(result.changed).toBe(false)
    expect(result.candidate).toBe(result.current)
  })

  it('treats non-finite distances as an unchanged window', () => {
    const coords = CITIES.map(() => ({ x: Number.NaN, y: Number.NaN }))
    const tour = [...SEED_TOUR]
    const result = optimizeWindow(tour, 0, 0, 1, R, coords)
    expect(result.verdict).toBe('unchanged')
    expect(result.changed).toBe(false)
    expect(tour).toEqual(SEED_TOUR)
  })

  it('splices W9 across the seam, keeping both endpoints and the permutation', () => {
    const tour = [...SEED_TOUR]
    optimizeWindow(tour, 0, 0, 1) // apply W0 first, matching the scan
    const result = optimizeWindow(tour, 9, 3, 1)
    expect(result.verdict).toBe('splice')
    expect(result.u).toBe(9)
    expect(result.v).toBe(14)
    expect(result.interior).toEqual([10, 12, 11, 13])
    expect(result.interiorAfter).toEqual([10, 11, 12, 13])
    expect(tour[9]).toBe(9)
    expect(tour[14]).toBe(14)
    expect(sorted(tour)).toEqual(IDENTITY_16)
  })

  it('a splice changes the tour length by exactly candidate - current', () => {
    const tour = [...SEED_TOUR]
    const before = tourLength(tour)
    const result = optimizeWindow(tour, 0, 0, 1)
    const after = tourLength(tour)
    expect(after - before).toBeCloseTo(result.candidate - result.current, 9)
  })
})

describe('pass loop and scan modes', () => {
  it('satisfies the four fixture invariants (default mode)', () => {
    const both = simulate('both')
    const frames = both.frames

    // 1. W0 (offset 0) splices strictly.
    const w0 = frames.find(
      (f) =>
        f.kind === 'window' && f.window?.start === 0 && f.window.pass === 1,
    )!.window!
    expect(w0.verdict).toBe('splice')
    expect(w0.candidate).toBeLessThan(w0.current - w0.eps)

    // 2. After the offset-0 scan the crossing is present, and W6/W12 are identity.
    const seam = frames.find((f) => f.kind === 'seam-summary')!
    expect(seam.seamPresent).toBe(true)
    const w6 = frames.find(
      (f) =>
        f.kind === 'window' && f.window?.start === 6 && f.window.pass === 1,
    )!.window!
    const w12 = frames.find(
      (f) =>
        f.kind === 'window' && f.window?.start === 12 && f.window.pass === 1,
    )!.window!
    expect(w6.identity).toBe(true)
    expect(w12.identity).toBe(true)

    // 3. W9 strictly improves and removes the crossing.
    const w9 = frames.find(
      (f) =>
        f.kind === 'window' && f.window?.start === 9 && f.window.pass === 1,
    )!.window!
    expect(w9.verdict).toBe('splice')
    expect(w9.candidate).toBeLessThan(w9.current - w9.eps)
    const afterW9 = frames.find(
      (f) =>
        f.kind === 'window' && f.window?.start === 9 && f.window.pass === 1,
    )!
    expect(afterW9.seamPresent).toBe(false)

    // 4. The next pass makes zero splices and stops at pass 2, before MAX_PASSES.
    expect(both.stopPass).toBe(2)
    expect(both.stopPass).toBeLessThan(MAX_PASSES)
    expect(both.splices).toBe(2)
    const pass2Splices = frames
      .filter((f) => f.kind === 'window' && f.pass === 2)
      .filter((f) => f.window!.verdict === 'splice').length
    expect(pass2Splices).toBe(0)
  })

  it('reproduces every default-run table value', () => {
    const frames = buildFrames('both')
    const win = (start: number, pass: number): WindowEval =>
      frames.find(
        (f) =>
          f.kind === 'window' &&
          f.window?.start === start &&
          f.window.pass === pass,
      )!.window!

    const w0 = win(0, 1)
    expect(w0.current).toBeCloseTo(308.622, 3)
    expect(w0.candidate).toBeCloseTo(226.977, 3)
    expect(w0.delta).toBeCloseTo(-81.645, 3)

    const w6 = win(6, 1)
    expect(w6.current).toBeCloseTo(284.901, 3)
    expect(w6.candidate).toBeCloseTo(284.901, 3)

    const w12 = win(12, 1)
    expect(w12.current).toBeCloseTo(270.201, 3)
    expect(w12.candidate).toBeCloseTo(270.201, 3)

    const w3 = win(3, 1)
    expect(w3.current).toBeCloseTo(228.155, 3)
    expect(w3.candidate).toBeCloseTo(228.155, 3)

    const w9 = win(9, 1)
    expect(w9.current).toBeCloseTo(298.783, 3)
    expect(w9.candidate).toBeCloseTo(220.843, 3)
    expect(w9.delta).toBeCloseTo(-77.939, 3)

    const w15 = win(15, 1)
    expect(w15.current).toBeCloseTo(236.238, 3)
    expect(w15.candidate).toBeCloseTo(236.238, 3)

    expect(frames[frames.length - 1].total).toBeCloseTo(740.548, 3)
  })

  it('every non-splice window returns the identity order', () => {
    for (const mode of ['both', 'offset0'] as const) {
      for (const f of buildFrames(mode)) {
        if (f.kind !== 'window' || !f.window) continue
        if (f.window.verdict === 'splice') continue
        expect(f.window.identity).toBe(true)
      }
    }
  })

  it('the default run ends at the identity ring with no crossings', () => {
    const final = simulate('both').finalTour
    expect(final).toEqual(IDENTITY_16)
    expect(tourCrossings(final)).toEqual([])
  })

  it('the stop frame restates the counterfactual for its mode', () => {
    const both = buildFrames('both')
    const bothStop = both[both.length - 1]
    expect(bothStop.kind).toBe('stop')
    expect(bothStop.copy).toContain('Without the R/2 scan')
    expect(bothStop.copy).toContain('818.487')

    const o0 = buildFrames('offset0')
    const o0Stop = o0[o0.length - 1]
    expect(o0Stop.kind).toBe('stop')
    expect(o0Stop.copy).toContain('With the R/2 scan')
    expect(o0Stop.copy).toContain('740.548')
  })

  it('the stop frame slots show every window of the final pass', () => {
    for (const mode of ['both', 'offset0'] as const) {
      const frames = buildFrames(mode)
      const stop = frames[frames.length - 1]
      expect(stop.slots).toHaveLength(passWindows(mode).length)
      expect(stop.slots.every((s) => s.eval !== null)).toBe(true)
      expect(stop.slots.every((s) => s.eval!.pass === stop.pass)).toBe(true)
    }
  })

  it('the Offset 0 only run ends at 818.487 with the crossing present', () => {
    const o0 = simulate('offset0')
    expect(o0.finalLength).toBeCloseTo(818.487, 3)
    expect(hasSeamCrossing(o0.finalTour)).toBe(true)
    expect(o0.stopPass).toBe(2)
    expect(o0.splices).toBe(1)
    // The gap to the default final length is exactly the W9 delta.
    const both = simulate('both')
    expect(o0.finalLength - both.finalLength).toBeCloseTo(77.939, 3)
  })
})

describe('frame sequence', () => {
  it('the default mode has 16 frames in the right stage order', () => {
    const frames = buildFrames('both')
    expect(frames).toHaveLength(16)
    expect(frames.map((f) => f.stage)).toEqual([
      1, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 5, 5, 5, 5, 5,
    ])
    expect(frames.map((f) => f.kind)).toEqual([
      'seed',
      'pin',
      'window',
      'window',
      'window',
      'seam-summary',
      'window',
      'window',
      'window',
      'window',
      'window',
      'window',
      'window',
      'window',
      'window',
      'stop',
    ])
  })

  it('the Offset 0 only mode has 11 frames with a disabled stage 4', () => {
    const frames = buildFrames('offset0')
    expect(frames).toHaveLength(11)
    expect(frames.map((f) => f.stage)).toEqual([
      1, 2, 3, 3, 3, 3, 4, 5, 5, 5, 5,
    ])
    expect(frames.find((f) => f.kind === 'half-shift-disabled')).toBeTruthy()
  })

  it('stages 1 and 2 are identical in both modes', () => {
    expect(buildFrames('both')[0]).toEqual(buildFrames('offset0')[0])
    expect(buildFrames('both')[1]).toEqual(buildFrames('offset0')[1])
  })

  it('the offset-0 scan frames match across modes apart from the slot list', () => {
    const both = buildFrames('both')
    const o0 = buildFrames('offset0')
    const withoutSlots = (f: Frame): Frame => ({ ...f, slots: [] })
    for (let i = 2; i <= 5; i++) {
      expect(withoutSlots(o0[i])).toEqual(withoutSlots(both[i]))
    }
    expect(both[2].slots).toHaveLength(6)
    expect(o0[2].slots).toHaveLength(3)
  })

  it('the running total is the seed length plus the accepted deltas', () => {
    for (const mode of ['both', 'offset0'] as const) {
      let acc = tourLength(SEED_TOUR)
      for (const f of buildFrames(mode)) {
        if (f.kind === 'window' && f.window?.verdict === 'splice') {
          acc += f.window.delta
        }
        expect(f.total).toBeCloseTo(acc, 9)
      }
    }
  })

  it('the total changes only on splice frames', () => {
    for (const mode of ['both', 'offset0'] as const) {
      const frames = buildFrames(mode)
      let prev = frames[0].total
      for (let i = 1; i < frames.length; i++) {
        const f = frames[i]
        if (Math.abs(f.total - prev) > 1e-6) {
          expect(f.kind).toBe('window')
          expect(f.window!.verdict).toBe('splice')
        }
        prev = f.total
      }
    }
  })

  it('two builds of the same mode are deep-equal', () => {
    expect(buildFrames('both')).toEqual(buildFrames('both'))
    expect(buildFrames('offset0')).toEqual(buildFrames('offset0'))
  })
})
