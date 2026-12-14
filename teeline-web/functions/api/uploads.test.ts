import { beforeEach, describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'

import { makeD1, SCHEMA, type D1Like } from '../lib/test/sqlite-d1'
import {
  createUser,
  createUserSolution,
  hideUserSolution,
  setUserBanned,
} from '../lib/db'
import { createSessionToken } from '../lib/session'
import { onRequestGet as listMyUploads } from './uploads/index'

const NOW = 1_752_000_000_000
const SECRET = 'test-session-secret'
let shim: D1Like

const env = {
  SESSION_SECRET: SECRET,
  ALLOWED_ORIGINS: 'http://localhost:8788',
} as never

function ctx(request: Request): never {
  return { request, env: { ...env, DB: shim }, params: {} } as never
}

async function cookieFor(userId: string): Promise<string> {
  const token = await createSessionToken(SECRET, userId)
  return `__Host-teeline-session=${token}`
}

beforeEach(() => {
  shim = makeD1(new Database(':memory:'))
  shim.exec(SCHEMA)
})

describe('GET /api/uploads', () => {
  it('requires a session and blocks banned accounts', async () => {
    await createUser(shim as never, { id: 'u1', createdAt: NOW })
    expect(
      (
        await listMyUploads(
          ctx(new Request('http://localhost:8788/api/uploads')),
        )
      ).status,
    ).toBe(401)

    const cookie = await cookieFor('u1')
    await setUserBanned(shim as never, 'u1', true)
    expect(
      (
        await listMyUploads(
          ctx(
            new Request('http://localhost:8788/api/uploads', {
              headers: { Cookie: cookie },
            }),
          ),
        )
      ).status,
    ).toBe(403)
  })

  it('returns only the signed-in user uploads newest first, including hidden status', async () => {
    await createUser(shim as never, { id: 'u1', createdAt: NOW })
    await createUser(shim as never, { id: 'u2', createdAt: NOW })
    await createUserSolution(shim as never, {
      id: 'old-hidden',
      problemId: 'berlin52',
      userId: 'u1',
      tour: JSON.stringify([1, 2, 3]),
      tourCost: 7542,
      description: 'kept notes',
      createdAt: NOW,
    })
    await hideUserSolution(shim as never, 'old-hidden', NOW + 5)
    await createUserSolution(shim as never, {
      id: 'new',
      problemId: 'eil51',
      userId: 'u1',
      tour: JSON.stringify([1, 2, 3]),
      tourCost: 430,
      createdAt: NOW + 10,
    })
    await createUserSolution(shim as never, {
      id: 'other-user',
      problemId: 'berlin52',
      userId: 'u2',
      tour: '[]',
      tourCost: 100,
      createdAt: NOW + 20,
    })

    const response = await listMyUploads(
      ctx(
        new Request('http://localhost:8788/api/uploads', {
          headers: { Cookie: await cookieFor('u1') },
        }),
      ),
    )
    expect(response.status).toBe(200)
    const body = (await response.json()) as {
      uploads: Record<string, unknown>[]
    }
    expect(body.uploads).toEqual([
      {
        id: 'new',
        problemId: 'eil51',
        tourCost: 430,
        description: null,
        createdAt: NOW + 10,
        hidden: false,
      },
      {
        id: 'old-hidden',
        problemId: 'berlin52',
        tourCost: 7542,
        description: 'kept notes',
        createdAt: NOW,
        hidden: true,
      },
    ])
    for (const upload of body.uploads) {
      expect(upload).not.toHaveProperty('user_id')
      expect(upload).not.toHaveProperty('tour')
      expect(upload).not.toHaveProperty('userId')
    }
  })
})
