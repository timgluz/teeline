// teeline-web/src/explainers/lk.test.ts
import { describe, it, expect } from 'vitest'
import {
  CITIES,
  euclidDist,
  buildDistMatrix,
  tourDist,
  DIST,
  INIT_TOUR,
  doubleBridge,
  lcgRand,
  computeILSFrames,
} from './lk'

describe('euclidDist', () => {
  it('returns 5 for 3-4-5 triangle', () => {
    expect(euclidDist([0, 0], [3, 4])).toBeCloseTo(5)
  })
  it('returns 0 for same point', () => {
    expect(euclidDist([10, 20], [10, 20])).toBe(0)
  })
})

describe('buildDistMatrix', () => {
  const cities: [number, number][] = [
    [0, 0],
    [3, 4],
    [6, 8],
  ]
  const m = buildDistMatrix(cities)
  it('is symmetric', () => {
    expect(m[0][1]).toBeCloseTo(m[1][0])
    expect(m[1][2]).toBeCloseTo(m[2][1])
  })
  it('has zero diagonal', () => {
    expect(m[0][0]).toBe(0)
    expect(m[1][1]).toBe(0)
  })
  it('first edge matches euclidDist', () => {
    expect(m[0][1]).toBeCloseTo(euclidDist(cities[0], cities[1]))
  })
})

describe('tourDist', () => {
  it('sums edges correctly for 3-city tour', () => {
    const cities: [number, number][] = [
      [0, 0],
      [3, 0],
      [3, 4],
    ]
    const dist = buildDistMatrix(cities)
    // tour [0,1,2]: 0→1=3, 1→2=4, 2→0=5 → total 12
    expect(tourDist([0, 1, 2], dist)).toBeCloseTo(12)
  })
})

describe('nnTour', () => {
  it('visits all cities', () => {
    const sorted = [...INIT_TOUR].sort((a, b) => a - b)
    expect(sorted).toEqual([...Array(CITIES.length).keys()])
  })
  it('has no duplicates', () => {
    expect(new Set(INIT_TOUR).size).toBe(CITIES.length)
  })
  it('starts from city 0', () => {
    expect(INIT_TOUR[0]).toBe(0)
  })
  it('has correct length', () => {
    expect(INIT_TOUR.length).toBe(CITIES.length)
  })
})

describe('DIST', () => {
  it('is square matrix of size 15', () => {
    expect(DIST.length).toBe(15)
    expect(DIST[0].length).toBe(15)
  })
})

describe('doubleBridge', () => {
  const tour = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]

  it('output has same length as input', () => {
    const rand = lcgRand(42)
    const { result } = doubleBridge(tour, rand)
    expect(result.length).toBe(tour.length)
  })

  it('output contains same cities (just reordered)', () => {
    const rand2 = lcgRand(99)
    const { result } = doubleBridge(tour, rand2)
    expect([...result].sort((a, b) => a - b)).toEqual(tour)
  })

  it('p1 < p2 < p3 and all within bounds', () => {
    const rand3 = lcgRand(7)
    const n = tour.length
    const { p1, p2, p3 } = doubleBridge(tour, rand3)
    expect(p1).toBeGreaterThanOrEqual(1)
    expect(p2).toBeGreaterThan(p1)
    expect(p3).toBeGreaterThan(p2)
    expect(p3).toBeLessThan(n)
  })
})

describe('lcgRand', () => {
  it('returns values in [0,1)', () => {
    const r = lcgRand(1)
    for (let i = 0; i < 20; i++) {
      const v = r()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })

  it('same seed produces same sequence', () => {
    const r1 = lcgRand(42)
    const r2 = lcgRand(42)
    for (let i = 0; i < 5; i++) {
      expect(r1()).toBe(r2())
    }
  })
})

describe('computeILSFrames', () => {
  const rand = lcgRand(2026)
  const frames = computeILSFrames(INIT_TOUR, DIST, 30, 5, rand)

  it('last frame has overlay starting with "Done"', () => {
    expect(frames[frames.length - 1].overlay).toMatch(/^Done/)
  })

  it('has at least one bridge_cut frame (highlight === "bridge")', () => {
    expect(frames.some((f) => f.highlight === 'bridge')).toBe(true)
  })

  it('bestDist is non-increasing across frames', () => {
    let prev = frames[0].bestDist
    for (const f of frames) {
      expect(f.bestDist).toBeLessThanOrEqual(prev + 1e-9)
      prev = f.bestDist
    }
  })

  it('final bestDist is no worse than initial tour distance', () => {
    const initD = frames[0].currentDist
    expect(frames[frames.length - 1].bestDist).toBeLessThanOrEqual(initD + 1e-9)
  })

  it('all tour arrays have length 15', () => {
    expect(frames.every((f) => f.tour.length === 15)).toBe(true)
  })

  it('the first pass ends at 1047.44', () => {
    const firstBest = frames.find((f) => f.highlight === 'best')
    expect(firstBest?.bestDist).toBeCloseTo(1047.44, 2)
  })

  it('the run ends with best 1002.88 after 6 epochs and exactly one improving kick', () => {
    expect(frames[frames.length - 1].bestDist).toBeCloseTo(1002.88, 2)
    // Exactly one kick improves the best (the first kick); the run then stops
    // after five plateau epochs, i.e. six epochs in total.
    const improvingKicks = new Set(
      frames
        .filter((f) => f.highlight === 'best' && f.restarts > 0)
        .map((f) => f.restarts),
    )
    expect(improvingKicks.size).toBe(1)
    expect([...improvingKicks][0]).toBe(1)
    expect(frames[frames.length - 1].restarts).toBe(6)
  })

  it('every move frame lowers the current distance', () => {
    let prev = Infinity
    for (const f of frames) {
      if (f.highlight === 'swap') {
        expect(f.currentDist).toBeLessThan(prev)
      }
      prev = f.currentDist
    }
  })

  it('the final frame tour equals the best tour at the best distance', () => {
    const last = frames[frames.length - 1]
    expect(last.tour).toEqual(last.bestTour)
    expect(tourDist(last.tour, DIST)).toBeCloseTo(last.bestDist, 2)
  })
})
