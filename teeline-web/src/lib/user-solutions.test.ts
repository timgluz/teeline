import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ProblemShard } from './benchmark'
import {
  compareWithPublished,
  deleteUserSolution,
  fetchMyUploads,
  fetchUserSolutions,
  gapFromOptimum,
  isOptimalTour,
  parseMyUploads,
  parseUserSolutions,
  uploadUserSolution,
} from './user-solutions'

function shardWith(costs: (number | null)[]): ProblemShard {
  return {
    dataset: 'berlin52',
    cities: 52,
    optimalCost: 7542,
    layout: 'real',
    leaderboard: costs.map((cost, index) => ({
      solver: `s${index}`,
      config: 'default',
      runs: cost === null ? 0 : 5,
      timeouts: 0,
      errors: 0,
      gapPct: cost === null ? null : { median: cost, best: cost, worst: cost },
      tourCost:
        cost === null ? null : { median: cost, best: cost, worst: cost },
      wallS: null,
      peakRssKb: null,
      optimalCost: 7542,
    })),
  }
}

const validEntry = {
  id: 's1',
  uploader: 'Ada',
  description: 'NN seed',
  tourCost: 7542,
  createdAt: 1_752_000_000_000,
  mine: false,
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('parseUserSolutions', () => {
  it('parses a valid response and treats empty descriptions as absent', () => {
    expect(
      parseUserSolutions({
        solutions: [
          validEntry,
          { ...validEntry, id: 's2', description: '', mine: true },
          { ...validEntry, id: 's3', description: null },
        ],
      }),
    ).toEqual([
      validEntry,
      { ...validEntry, id: 's2', description: null, mine: true },
      { ...validEntry, id: 's3', description: null },
    ])
  })

  it('rejects malformed responses and entries', () => {
    for (const raw of [
      null,
      {},
      { solutions: 'nope' },
      { solutions: [{ ...validEntry, id: '' }] },
      { solutions: [{ ...validEntry, uploader: 3 }] },
      { solutions: [{ ...validEntry, description: 3 }] },
      { solutions: [{ ...validEntry, tourCost: Number.NaN }] },
      { solutions: [{ ...validEntry, tourCost: 0 }] },
      { solutions: [{ ...validEntry, createdAt: 'now' }] },
      { solutions: [{ ...validEntry, mine: 'yes' }] },
    ]) {
      expect(() => parseUserSolutions(raw)).toThrow()
    }
  })
})

describe('parseMyUploads', () => {
  it('parses own uploads and rejects malformed payloads', () => {
    expect(
      parseMyUploads({
        uploads: [
          {
            id: 'u1',
            problemId: 'berlin52',
            tourCost: 7542,
            description: 'notes',
            createdAt: 123,
            hidden: false,
          },
          {
            id: 'u2',
            problemId: 'eil51',
            tourCost: 430,
            description: null,
            createdAt: 124,
            hidden: true,
          },
        ],
      }),
    ).toEqual([
      {
        id: 'u1',
        problemId: 'berlin52',
        tourCost: 7542,
        description: 'notes',
        createdAt: 123,
        hidden: false,
      },
      {
        id: 'u2',
        problemId: 'eil51',
        tourCost: 430,
        description: null,
        createdAt: 124,
        hidden: true,
      },
    ])
    for (const raw of [
      null,
      {},
      { uploads: 'nope' },
      {
        uploads: [
          {
            id: '',
            problemId: 'x',
            tourCost: 1,
            description: null,
            createdAt: 1,
            hidden: false,
          },
        ],
      },
      {
        uploads: [
          {
            id: 'u1',
            problemId: 'x',
            tourCost: 0,
            description: null,
            createdAt: 1,
            hidden: false,
          },
        ],
      },
      {
        uploads: [
          {
            id: 'u1',
            problemId: 'x',
            tourCost: 1,
            description: 3,
            createdAt: 1,
            hidden: false,
          },
        ],
      },
      {
        uploads: [
          {
            id: 'u1',
            problemId: 'x',
            tourCost: 1,
            description: null,
            createdAt: 1,
            hidden: 'no',
          },
        ],
      },
    ]) {
      expect(() => parseMyUploads(raw)).toThrow()
    }
  })
})

describe('API calls', () => {
  it('fetches own uploads through /api/uploads', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        expect(url).toBe('/api/uploads')
        return new Response(
          JSON.stringify({
            uploads: [
              {
                id: 'u1',
                problemId: 'berlin52',
                tourCost: 7542,
                description: null,
                createdAt: 1,
                hidden: false,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }),
    )
    await expect(fetchMyUploads()).resolves.toHaveLength(1)
  })

  it('fetches and encodes the problem id', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toBe('/api/solutions?problemId=berlin52')
      return {
        ok: true,
        status: 200,
        json: async () => ({ solutions: [validEntry] }),
      }
    })
    await expect(fetchUserSolutions('berlin52', fetchMock)).resolves.toEqual([
      validEntry,
    ])
  })

  it('surfaces API error messages on failed list requests', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 500,
      json: async () => ({ error: 'Failed to load user solutions' }),
    }))
    await expect(fetchUserSolutions('berlin52', fetchMock)).rejects.toThrow(
      'Failed to load user solutions',
    )
  })

  it('uploads through apiFetch with camelCase fields and omits blank descriptions', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init })
        return new Response(
          JSON.stringify({ id: 's1', tourCost: 7542, createdAt: 123 }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        )
      }),
    )
    const created = await uploadUserSolution({
      problemId: 'berlin52',
      fileName: 'berlin52.tour',
      tour: 'TOUR_SECTION\n1\n-1',
      description: '   ',
    })
    expect(created).toEqual({ id: 's1', tourCost: 7542, createdAt: 123 })
    expect(calls[0].url).toBe('/api/solutions')
    expect(calls[0].init?.method).toBe('POST')
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({
      problemId: 'berlin52',
      fileName: 'berlin52.tour',
      tour: 'TOUR_SECTION\n1\n-1',
    })

    await uploadUserSolution({
      problemId: 'berlin52',
      fileName: 'berlin52.tour',
      tour: 'TOUR_SECTION\n1\n-1',
      description: 'NN seed',
    })
    expect(JSON.parse(String(calls[1].init?.body)).description).toBe('NN seed')
  })

  it('deletes through apiFetch and accepts 204', async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(null, { status: 204 }),
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(deleteUserSolution('s/1')).resolves.toBeUndefined()
    expect(fetchMock.mock.calls[0][0]).toBe('/api/solutions/s%2F1')
    expect(fetchMock.mock.calls[0][1]?.method).toBe('DELETE')
  })
})

describe('gapFromOptimum', () => {
  it('computes the gap and returns null without a published optimum', () => {
    expect(gapFromOptimum(7542, 7542)).toBe(0)
    expect(gapFromOptimum(8000, 7542)).toBeCloseTo(
      ((8000 - 7542) / 7542) * 100,
      8,
    )
    expect(gapFromOptimum(8000, null)).toBeNull()
  })
})

describe('isOptimalTour', () => {
  it('detects an uploaded tour matching the published optimum', () => {
    expect(isOptimalTour(7542, 7542)).toBe(true)
    expect(isOptimalTour(7542 * (1 + 5e-7), 7542)).toBe(true)
    expect(isOptimalTour(7543, 7542)).toBe(false)
    expect(isOptimalTour(7542, null)).toBe(false)
  })
})

describe('compareWithPublished', () => {
  it('counts beats and ties and reports the difference from the best median', () => {
    const result = compareWithPublished(
      7705,
      shardWith([7542, 7705, 7741, null]),
    )
    expect(result).toEqual({
      available: true,
      beats: 1,
      ties: 1,
      beatsOrTies: 2,
      total: 3,
      bestTourCost: 7542,
      differencePct: expect.closeTo(2.1612, 3),
    })

    const better = compareWithPublished(7600, shardWith([7542, 7705, 7741]))
    expect(better).toMatchObject({
      available: true,
      beats: 2,
      ties: 0,
      beatsOrTies: 2,
      total: 3,
      bestTourCost: 7542,
    })
    expect(better.available && better.differencePct).toBeCloseTo(
      ((7600 - 7542) / 7542) * 100,
      6,
    )
  })

  it('treats costs within the relative 1e-6 tolerance as ties', () => {
    const cost = 7542
    const tied = compareWithPublished(
      cost * (1 + 5e-7),
      shardWith([cost, 8000]),
    )
    expect(tied).toMatchObject({
      available: true,
      beats: 1,
      ties: 1,
      beatsOrTies: 2,
    })
    const notTied = compareWithPublished(
      cost * (1 + 1e-4),
      shardWith([cost, 8000]),
    )
    expect(notTied).toMatchObject({ beats: 1, ties: 0 })
  })

  it('is unavailable for missing shards or shards with no ranked tour rows', () => {
    expect(compareWithPublished(7542, null)).toEqual({ available: false })
    expect(compareWithPublished(7542, shardWith([]))).toEqual({
      available: false,
    })
    expect(compareWithPublished(7542, shardWith([null]))).toEqual({
      available: false,
    })
    expect(compareWithPublished(7542, shardWith([0]))).toEqual({
      available: false,
    })
  })
})
