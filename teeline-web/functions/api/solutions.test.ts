import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Database from 'better-sqlite3'

import { makeD1, SCHEMA, type D1Like } from '../lib/test/sqlite-d1'
import {
  createUser,
  createUserSolution,
  hideUserSolution,
  listPublicUserSolutions,
  setUserBanned,
} from '../lib/db'
import { createSessionToken } from '../lib/session'
import { nicknameForId } from '../lib/nicknames'
import { onRequestGet, onRequestPost } from './solutions/index'
import { onRequestDelete } from './solutions/[id]'

const NOW = 1_752_000_000_000
const COOKIE_NAME = '__Host-teeline-session'
const ORIGIN = 'http://localhost:8788'
const SECRET = 'test-session-secret'
const VALIDATION_SECRET = 'validation-shared-secret'

let shim: D1Like

function baseEnv(overrides: Record<string, unknown> = {}) {
  return {
    DB: shim,
    SESSION_SECRET: SECRET,
    AUTH_SERVICE_SECRET: VALIDATION_SECRET,
    ALLOWED_ORIGINS: ORIGIN,
    TOUR_VALIDATION_URL: 'http://validation.test',
    ...overrides,
  } as never
}

function ctx(
  request: Request,
  envOverrides: Record<string, unknown> = {},
): never {
  return { request, env: baseEnv(envOverrides), params: {} } as never
}

function req(path: string, init: RequestInit = {}): Request {
  const { headers, ...rest } = init
  return new Request(`http://localhost:8788${path}`, {
    method: 'GET',
    headers: {
      Origin: ORIGIN,
      'CF-Connecting-IP': '1.2.3.4',
      ...(headers as Record<string, string>),
    },
    ...rest,
  })
}

async function cookieFor(userId: string): Promise<string> {
  const token = await createSessionToken(SECRET, userId)
  return `${COOKIE_NAME}=${token}`
}

function postUpload(
  body: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): Request {
  return req('/api/solutions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify({
      problemId: 'berlin52',
      fileName: 'berlin52.tour',
      tour: 'NAME: test\nTOUR_SECTION\n1\n2\n-1\nEOF',
      ...body,
    }),
  })
}

function validTourJson(cities = 52) {
  return {
    tour_cost: 7542,
    dimension: cities,
    tour: Array.from({ length: cities }, (_, index) => index + 1),
  }
}

function validationFetch(
  respond: (url: string, init?: RequestInit) => Promise<Response> = async () =>
    new Response(JSON.stringify(validTourJson()), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
) {
  const fn = vi.fn(respond)
  vi.stubGlobal('fetch', fn)
  return fn
}

function aiStub(probability = 0.05) {
  const run = vi.fn(async () => ({
    model: 'clef',
    answers: { spam: { type: 'noul', noul: probability } },
  }))
  return { AI: { run }, run }
}

async function seedUser(id = 'u1', displayName: string | null = 'Ada') {
  await createUser(shim as never, {
    id,
    displayName: displayName ?? undefined,
    createdAt: NOW,
  })
}

beforeEach(() => {
  shim = makeD1(new Database(':memory:'))
  shim.exec(SCHEMA)
  vi.stubGlobal('fetch', vi.fn())
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('GET /api/solutions', () => {
  it('lists uploads publicly sorted by cost with generated nicknames and no account ids', async () => {
    await seedUser('u1', 'Ada')
    await seedUser('u2', null)
    await seedUser('u3', 'Banned')
    await createUserSolution(shim as never, {
      id: 's-high',
      problemId: 'berlin52',
      userId: 'u1',
      tour: JSON.stringify([1, 2, 3, 1]),
      tourCost: 20,
      description: 'NN seed',
      createdAt: NOW,
    })
    await createUserSolution(shim as never, {
      id: 's-low',
      problemId: 'berlin52',
      userId: 'u2',
      tour: JSON.stringify([1, 2, 3, 2]),
      tourCost: 10,
      createdAt: NOW + 1,
    })
    await createUserSolution(shim as never, {
      id: 's-hidden',
      problemId: 'berlin52',
      userId: 'u1',
      tour: JSON.stringify([1, 2, 3, 3]),
      tourCost: 1,
      createdAt: NOW,
    })
    await createUserSolution(shim as never, {
      id: 's-banned',
      problemId: 'berlin52',
      userId: 'u3',
      tour: JSON.stringify([1, 2, 3, 4]),
      tourCost: 2,
      createdAt: NOW,
    })
    await hideUserSolution(shim as never, 's-hidden', NOW + 2)
    await setUserBanned(shim as never, 'u3', true)

    const response = await onRequestGet(
      ctx(req('/api/solutions?problemId=berlin52')),
    )
    expect(response.status).toBe(200)
    const body = (await response.json()) as {
      solutions: Record<string, unknown>[]
    }
    expect(body.solutions.map((s) => s.id)).toEqual(['s-low', 's-high'])
    expect(body.solutions[0]).toMatchObject({
      uploader: nicknameForId('u2'),
      description: null,
      tourCost: 10,
      mine: false,
    })
    expect(body.solutions[1]).toMatchObject({
      uploader: 'Ada',
      description: 'NN seed',
      mine: false,
    })
    for (const solution of body.solutions) {
      expect(solution).not.toHaveProperty('user_id')
      expect(solution).not.toHaveProperty('userId')
    }
  })

  it('marks the signed-in viewer uploads as mine without exposing ids', async () => {
    await seedUser('u1', 'Ada')
    await seedUser('u2', 'Grace')
    await createUserSolution(shim as never, {
      id: 's1',
      problemId: 'berlin52',
      userId: 'u1',
      tour: '[]',
      tourCost: 10,
      createdAt: NOW,
    })
    const response = await onRequestGet(
      ctx(
        req('/api/solutions?problemId=berlin52', {
          headers: { Cookie: await cookieFor('u1') },
        }),
      ),
    )
    const body = (await response.json()) as {
      solutions: { mine: boolean }[]
    }
    expect(body.solutions[0].mine).toBe(true)
  })

  it('validates problemId and returns 404 for unknown problems', async () => {
    expect((await onRequestGet(ctx(req('/api/solutions')))).status).toBe(400)
    expect(
      (await onRequestGet(ctx(req('/api/solutions?problemId=missing')))).status,
    ).toBe(404)
  })
})

describe('POST /api/solutions', () => {
  it('requires a session, blocks banned users and rejects cross-origin posts', async () => {
    const fetchMock = validationFetch()
    const noSession = await onRequestPost(ctx(postUpload()))
    expect(noSession.status).toBe(401)

    await seedUser('u1')
    const cookie = await cookieFor('u1')
    const crossOrigin = await onRequestPost(
      ctx(postUpload({}, { Cookie: cookie, Origin: 'https://evil.example' })),
    )
    expect(crossOrigin.status).toBe(403)

    await setUserBanned(shim as never, 'u1', true)
    const banned = await onRequestPost(ctx(postUpload({}, { Cookie: cookie })))
    expect(banned.status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(await listPublicUserSolutions(shim as never, 'berlin52')).toEqual([])
  })

  it('uploads a valid tour without a description and skips moderation', async () => {
    await seedUser('u1', 'Ada')
    const cookie = await cookieFor('u1')
    const fetchMock = validationFetch()
    const ai = aiStub()

    const response = await onRequestPost(
      ctx(postUpload({}, { Cookie: cookie }), { AI: ai.AI }),
    )
    expect(response.status).toBe(201)
    const created = (await response.json()) as {
      id: string
      tourCost: number
      createdAt: number
    }
    expect(created).toMatchObject({ tourCost: 7542 })
    expect(created.id).toBeTruthy()
    expect(ai.run).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('http://validation.test/internal/tour-validation')
    expect((init?.headers as Record<string, string>)['X-Auth-Secret']).toBe(
      VALIDATION_SECRET,
    )
    expect(JSON.parse(String(init?.body))).toMatchObject({
      problem_id: 'berlin52',
      expected_cities: 52,
    })

    const rows = await listPublicUserSolutions(shim as never, 'berlin52')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      id: created.id,
      user_id: 'u1',
      display_name: 'Ada',
      description: null,
      tour_cost: 7542,
    })
    const row = await shim
      .prepare('SELECT tour FROM user_solutions WHERE id = ?1')
      .bind(created.id)
      .first<{ tour: string }>()
    expect(JSON.parse(row!.tour)).toHaveLength(52)
  })

  it('stores a benign description after Clef allows it', async () => {
    await seedUser('u1')
    const cookie = await cookieFor('u1')
    validationFetch()
    const ai = aiStub(0.1)

    const response = await onRequestPost(
      ctx(
        postUpload(
          { description: '  NN seed, 52 cities  ' },
          { Cookie: cookie },
        ),
        { AI: ai.AI },
      ),
    )
    expect(response.status).toBe(201)
    expect(ai.run).toHaveBeenCalledTimes(1)
    const rows = await listPublicUserSolutions(shim as never, 'berlin52')
    expect(rows[0].description).toBe('NN seed, 52 cities')
  })

  it('rejects a duplicate tour upload from the same user for the same problem', async () => {
    await seedUser('u1')
    const cookie = await cookieFor('u1')
    validationFetch()

    const first = await onRequestPost(ctx(postUpload({}, { Cookie: cookie })))
    expect(first.status).toBe(201)
    const second = await onRequestPost(ctx(postUpload({}, { Cookie: cookie })))
    expect(second.status).toBe(409)
    expect(((await second.json()) as { error: string }).error).toContain(
      'already uploaded',
    )
    expect(
      await listPublicUserSolutions(shim as never, 'berlin52'),
    ).toHaveLength(1)
  })

  it('rejects spam descriptions without storing a row', async () => {
    await seedUser('u1')
    const cookie = await cookieFor('u1')
    validationFetch()
    const ai = aiStub(0.5)

    const response = await onRequestPost(
      ctx(
        postUpload({ description: 'buy cheap links now' }, { Cookie: cookie }),
        { AI: ai.AI },
      ),
    )
    expect(response.status).toBe(400)
    const body = (await response.json()) as { error: string }
    expect(body.error).toContain('spam')
    expect(await listPublicUserSolutions(shim as never, 'berlin52')).toEqual([])
  })

  it('fails closed when moderation is unavailable for a description but allows description-free uploads', async () => {
    await seedUser('u1')
    const cookie = await cookieFor('u1')
    validationFetch()

    const described = await onRequestPost(
      ctx(
        postUpload({ description: 'valid solver notes' }, { Cookie: cookie }),
        {},
      ),
    )
    expect(described.status).toBe(503)
    expect(await listPublicUserSolutions(shim as never, 'berlin52')).toEqual([])

    const thrownAi = {
      AI: {
        run: vi.fn(async () => {
          throw new Error('AI down')
        }),
      },
    }
    const thrown = await onRequestPost(
      ctx(
        postUpload({ description: 'valid solver notes' }, { Cookie: cookie }),
        thrownAi,
      ),
    )
    expect(thrown.status).toBe(503)

    const withoutDescription = await onRequestPost(
      ctx(postUpload({}, { Cookie: cookie }), {}),
    )
    expect(withoutDescription.status).toBe(201)
    expect(
      await listPublicUserSolutions(shim as never, 'berlin52'),
    ).toHaveLength(1)
  })

  it('validates description length, control characters and type before calling services', async () => {
    await seedUser('u1')
    const cookie = await cookieFor('u1')
    const fetchMock = validationFetch()
    const ai = aiStub()

    for (const description of [
      'x'.repeat(501),
      '😀'.repeat(501),
      'bad\u0000text',
      'bad\u0007bell',
      'bad\u202Etext',
      'bad\u200Btext',
    ]) {
      const response = await onRequestPost(
        ctx(postUpload({ description }, { Cookie: cookie }), { AI: ai.AI }),
      )
      expect(response.status).toBe(400, JSON.stringify(description))
    }
    const notText = await onRequestPost(
      ctx(postUpload({ description: 42 }, { Cookie: cookie }), { AI: ai.AI }),
    )
    expect(notText.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(ai.run).not.toHaveBeenCalled()
    expect(await listPublicUserSolutions(shim as never, 'berlin52')).toEqual([])
  })

  it('rejects wrong extensions, empty tours, bad JSON, unknown problems and oversized bodies', async () => {
    await seedUser('u1')
    const cookie = await cookieFor('u1')
    const fetchMock = validationFetch()

    expect(
      (
        await onRequestPost(
          ctx(postUpload({ fileName: 'berlin52.txt' }, { Cookie: cookie })),
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await onRequestPost(
          ctx(postUpload({ tour: '   ' }, { Cookie: cookie })),
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await onRequestPost(
          ctx(
            req('/api/solutions', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Cookie: cookie },
              body: '{not json',
            }),
          ),
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await onRequestPost(
          ctx(postUpload({ problemId: 'missing' }, { Cookie: cookie })),
        )
      ).status,
    ).toBe(404)
    expect(
      (
        await onRequestPost(
          ctx(
            postUpload(
              {},
              {
                Cookie: cookie,
                'Content-Length': String(2 * 1024 * 1024 + 1),
              },
            ),
          ),
        )
      ).status,
    ).toBe(413)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('maps validation errors to 400 and validation outages to 503 without storing', async () => {
    await seedUser('u1')
    const cookie = await cookieFor('u1')

    validationFetch(
      async () =>
        new Response(
          JSON.stringify({ error: 'tour contains duplicate city IDs' }),
          {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
    )
    const invalid = await onRequestPost(ctx(postUpload({}, { Cookie: cookie })))
    expect(invalid.status).toBe(400)
    expect(((await invalid.json()) as { error: string }).error).toContain(
      'duplicate',
    )

    validationFetch(async () => new Response('down', { status: 503 }))
    const unavailable = await onRequestPost(
      ctx(postUpload({}, { Cookie: cookie })),
    )
    expect(unavailable.status).toBe(503)
    expect(await listPublicUserSolutions(shim as never, 'berlin52')).toEqual([])
  })

  it('rejects requests after the per-user upload rate limit without storing', async () => {
    await seedUser('u1')
    const cookie = await cookieFor('u1')
    const fetchMock = validationFetch()
    const now = Date.now()
    const windowStart = Math.floor(now / 60_000) * 60_000
    await shim
      .prepare(
        'INSERT INTO rate_limits (key, count, window_start) VALUES (?1, ?2, ?3)',
      )
      .bind(`solutions-upload-user:u1:${windowStart}`, 20, windowStart)
      .run()

    const response = await onRequestPost(
      ctx(postUpload({}, { Cookie: cookie })),
    )
    expect(response.status).toBe(429)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(await listPublicUserSolutions(shim as never, 'berlin52')).toEqual([])
  })

  it('rejects requests after the upload rate limit without storing', async () => {
    await seedUser('u1')
    const cookie = await cookieFor('u1')
    const fetchMock = validationFetch()
    const now = Date.now()
    const windowStart = Math.floor(now / 60_000) * 60_000
    await shim
      .prepare(
        'INSERT INTO rate_limits (key, count, window_start) VALUES (?1, ?2, ?3)',
      )
      .bind(`solutions-upload:1.2.3.4:${windowStart}`, 10, windowStart)
      .run()

    const response = await onRequestPost(
      ctx(postUpload({}, { Cookie: cookie })),
    )
    expect(response.status).toBe(429)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(await listPublicUserSolutions(shim as never, 'berlin52')).toEqual([])
  })
})

describe('DELETE /api/solutions/:id', () => {
  function deleteCtx(
    request: Request,
    id: string,
    envOverrides: Record<string, unknown> = {},
  ): never {
    return {
      request,
      env: baseEnv(envOverrides),
      params: { id },
    } as never
  }

  it('does not allow owners to delete operator-hidden uploads', async () => {
    await seedUser('u1')
    await createUserSolution(shim as never, {
      id: 's-hidden',
      problemId: 'berlin52',
      userId: 'u1',
      tour: '[]',
      tourCost: 10,
      createdAt: NOW,
    })
    await hideUserSolution(shim as never, 's-hidden', NOW + 1)
    const response = await onRequestDelete(
      deleteCtx(
        req('/api/solutions/s-hidden', {
          method: 'DELETE',
          headers: { Cookie: await cookieFor('u1') },
        }),
        's-hidden',
      ),
    )
    expect(response.status).toBe(404)
    const row = await shim
      .prepare('SELECT hidden_at FROM user_solutions WHERE id = ?1')
      .bind('s-hidden')
      .first<{ hidden_at: number | null }>()
    expect(row?.hidden_at).toBe(NOW + 1)
  })

  it('lets the owner delete and rejects non-owners and unknown ids', async () => {
    await seedUser('u1')
    await seedUser('u2')
    await createUserSolution(shim as never, {
      id: 's1',
      problemId: 'berlin52',
      userId: 'u1',
      tour: '[]',
      tourCost: 10,
      createdAt: NOW,
    })
    const cookie1 = await cookieFor('u1')
    const cookie2 = await cookieFor('u2')

    const noSession = await onRequestDelete(
      deleteCtx(req('/api/solutions/s1', { method: 'DELETE' }), 's1'),
    )
    expect(noSession.status).toBe(401)

    const nonOwner = await onRequestDelete(
      deleteCtx(
        req('/api/solutions/s1', {
          method: 'DELETE',
          headers: { Cookie: cookie2 },
        }),
        's1',
      ),
    )
    expect(nonOwner.status).toBe(404)
    expect(
      await listPublicUserSolutions(shim as never, 'berlin52'),
    ).toHaveLength(1)

    const unknown = await onRequestDelete(
      deleteCtx(
        req('/api/solutions/missing', {
          method: 'DELETE',
          headers: { Cookie: cookie1 },
        }),
        'missing',
      ),
    )
    expect(unknown.status).toBe(404)

    const owner = await onRequestDelete(
      deleteCtx(
        req('/api/solutions/s1', {
          method: 'DELETE',
          headers: { Cookie: cookie1 },
        }),
        's1',
      ),
    )
    expect(owner.status).toBe(204)
    expect(await listPublicUserSolutions(shim as never, 'berlin52')).toEqual([])
  })

  it('rejects banned accounts and rate-limited deletes', async () => {
    await seedUser('u1')
    await createUserSolution(shim as never, {
      id: 's1',
      problemId: 'berlin52',
      userId: 'u1',
      tour: '[]',
      tourCost: 10,
      createdAt: NOW,
    })
    const cookie = await cookieFor('u1')

    await setUserBanned(shim as never, 'u1', true)
    const banned = await onRequestDelete(
      deleteCtx(
        req('/api/solutions/s1', {
          method: 'DELETE',
          headers: { Cookie: cookie },
        }),
        's1',
      ),
    )
    expect(banned.status).toBe(403)
    await setUserBanned(shim as never, 'u1', false)

    const now = Date.now()
    const windowStart = Math.floor(now / 60_000) * 60_000
    await shim
      .prepare(
        'INSERT INTO rate_limits (key, count, window_start) VALUES (?1, ?2, ?3)',
      )
      .bind(`solutions-delete:1.2.3.4:${windowStart}`, 30, windowStart)
      .run()
    const limited = await onRequestDelete(
      deleteCtx(
        req('/api/solutions/s1', {
          method: 'DELETE',
          headers: { Cookie: cookie },
        }),
        's1',
      ),
    )
    expect(limited.status).toBe(429)
    expect(
      await listPublicUserSolutions(shim as never, 'berlin52'),
    ).toHaveLength(1)
  })
})
