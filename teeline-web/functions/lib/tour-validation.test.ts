import { describe, expect, it, vi } from 'vitest'

import {
  DEFAULT_TOUR_VALIDATION_URL,
  validateTour,
  type FetchLike,
} from './tour-validation'
import type { Env } from './env'

const env = {
  AUTH_SERVICE_SECRET: 'shared-secret',
} as Env

const input = {
  problemId: 'berlin52',
  expectedCities: 3,
  tour: 'NAME: x\nTOUR_SECTION\n1\n2\n3\n-1\nEOF',
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('validateTour gateway', () => {
  it('posts to the internal route with the shared secret and parses a valid result', async () => {
    const fetchImpl = vi.fn<FetchLike>(async (url, init) => {
      expect(url).toBe(
        `${DEFAULT_TOUR_VALIDATION_URL}/internal/tour-validation`,
      )
      expect(init?.method).toBe('POST')
      expect((init?.headers as Record<string, string>)['X-Auth-Secret']).toBe(
        'shared-secret',
      )
      expect(JSON.parse(String(init?.body))).toEqual({
        problem_id: 'berlin52',
        expected_cities: 3,
        tour: input.tour,
      })
      return jsonResponse({
        tour_cost: 123.5,
        dimension: 3,
        tour: [1, 2, 3],
      })
    })

    const result = await validateTour(input, env, fetchImpl)
    expect(result).toEqual({
      kind: 'ok',
      result: { tourCost: 123.5, dimension: 3, tour: [1, 2, 3] },
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('uses TOUR_VALIDATION_URL when configured', async () => {
    const fetchImpl = vi.fn<FetchLike>(async (url) => {
      expect(url).toBe('http://localhost:8080/internal/tour-validation')
      return jsonResponse({ tour_cost: 10, dimension: 3, tour: [1, 2, 3] })
    })
    const result = await validateTour(
      input,
      { ...env, TOUR_VALIDATION_URL: 'http://localhost:8080/' },
      fetchImpl,
    )
    expect(result.kind).toBe('ok')
  })

  it('returns the API validation error message on 400', async () => {
    const fetchImpl: FetchLike = async () =>
      jsonResponse({ error: 'tour has invalid or duplicate city IDs' }, 400)
    const result = await validateTour(input, env, fetchImpl)
    expect(result).toEqual({
      kind: 'invalid',
      message: 'tour has invalid or duplicate city IDs',
    })
  })

  it('maps server errors, malformed responses and dimension mismatches to unavailable', async () => {
    for (const fetchImpl of [
      (async () => jsonResponse({ error: 'nope' }, 503)) as FetchLike,
      (async () => new Response('not json', { status: 200 })) as FetchLike,
      (async () =>
        jsonResponse({
          tour_cost: 10,
          dimension: 4,
          tour: [1, 2, 3],
        })) as FetchLike,
      (async () =>
        jsonResponse({
          tour_cost: 10,
          dimension: 3,
          tour: [1, 2, 2],
        })) as FetchLike,
      (async () =>
        jsonResponse({
          tour_cost: -1,
          dimension: 3,
          tour: [1, 2, 3],
        })) as FetchLike,
    ]) {
      const result = await validateTour(input, env, fetchImpl)
      expect(result.kind).toBe('unavailable')
    }
  })

  it('times out an unresponsive validation service', async () => {
    const fetchImpl: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new Error('aborted')),
        )
      })
    const result = await validateTour(input, env, fetchImpl, 5)
    expect(result.kind).toBe('unavailable')
  })

  it('fails closed without a shared secret', async () => {
    const fetchImpl = vi.fn<FetchLike>()
    const result = await validateTour(input, {} as Env, fetchImpl)
    expect(result.kind).toBe('unavailable')
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
