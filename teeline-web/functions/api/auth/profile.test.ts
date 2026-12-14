import { beforeEach, describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'

import { makeD1, SCHEMA, type D1Like } from '../../lib/test/sqlite-d1'
import { createUser, getUser, setUserBanned } from '../../lib/db'
import { createSessionToken } from '../../lib/session'
import { onRequestPatch as updateProfile } from './profile'

let shim: D1Like
const env = {
  SESSION_SECRET: 'test-session-secret',
  ALLOWED_ORIGINS: 'http://localhost:8788',
} as never
const NOW = 1_752_000_000_000

function ctx(request: Request): never {
  return { request, env: { ...env, DB: shim }, params: {} } as never
}

function req(init: RequestInit = {}): Request {
  const { headers, ...rest } = init
  return new Request('http://localhost:8788/api/auth/profile', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:8788',
      'CF-Connecting-IP': '1.2.3.4',
      ...(headers as Record<string, string>),
    },
    ...rest,
  })
}

async function cookieFor(userId: string): Promise<string> {
  const token = await createSessionToken(env.SESSION_SECRET as string, userId)
  return `__Host-teeline-session=${token}`
}

beforeEach(() => {
  shim = makeD1(new Database(':memory:'))
  shim.exec(SCHEMA)
})

describe('PATCH /api/auth/profile', () => {
  it('updates the signed-in display name and returns it', async () => {
    await createUser(shim as never, { id: 'u1', createdAt: NOW })
    const response = await updateProfile(
      ctx(
        req({
          headers: { Cookie: await cookieFor('u1') },
          body: JSON.stringify({ displayName: '  Ada   Lovelace  ' }),
        }),
      ),
    )
    expect(response.status).toBe(200)
    const body = (await response.json()) as {
      user: { id: string; displayName: string }
    }
    expect(body.user).toMatchObject({ id: 'u1', displayName: 'Ada Lovelace' })
    expect((await getUser(shim as never, 'u1'))?.display_name).toBe(
      'Ada Lovelace',
    )
  })

  it('requires a session, rejects cross-origin requests and blocks banned accounts', async () => {
    await createUser(shim as never, { id: 'u1', createdAt: NOW })
    const noSession = await updateProfile(
      ctx(req({ body: JSON.stringify({ displayName: 'Ada' }) })),
    )
    expect(noSession.status).toBe(401)

    const cookie = await cookieFor('u1')
    const crossOrigin = await updateProfile(
      ctx(
        req({
          headers: { Cookie: cookie, Origin: 'https://evil.example' },
          body: JSON.stringify({ displayName: 'Ada' }),
        }),
      ),
    )
    expect(crossOrigin.status).toBe(403)

    await setUserBanned(shim as never, 'u1', true)
    const banned = await updateProfile(
      ctx(
        req({
          headers: { Cookie: cookie },
          body: JSON.stringify({ displayName: 'Ada' }),
        }),
      ),
    )
    expect(banned.status).toBe(403)
  })

  it('validates display name text and length', async () => {
    await createUser(shim as never, { id: 'u1', createdAt: NOW })
    const cookie = await cookieFor('u1')
    for (const displayName of [
      '',
      '   ',
      42,
      'bad\nname',
      'bad\u0000name',
      'bad\u202Ename',
      'bad\u200Bname',
      'x'.repeat(65),
    ]) {
      const response = await updateProfile(
        ctx(
          req({
            headers: { Cookie: cookie },
            body: JSON.stringify({ displayName }),
          }),
        ),
      )
      expect(response.status, JSON.stringify(displayName)).toBe(400)
    }
    const malformed = await updateProfile(
      ctx(req({ headers: { Cookie: cookie }, body: '{not json' })),
    )
    expect(malformed.status).toBe(400)
    expect((await getUser(shim as never, 'u1'))?.display_name).toBeNull()
  })

  it('rejects an oversized profile request body', async () => {
    await createUser(shim as never, { id: 'u1', createdAt: NOW })
    const response = await updateProfile(
      ctx(
        req({
          headers: { Cookie: await cookieFor('u1') },
          body: JSON.stringify({ displayName: 'x'.repeat(5000) }),
        }),
      ),
    )
    expect(response.status).toBe(413)
  })

  it('accepts 64 Unicode code points including emoji', async () => {
    await createUser(shim as never, { id: 'u1', createdAt: NOW })
    const name = '😀'.repeat(64)
    const response = await updateProfile(
      ctx(
        req({
          headers: { Cookie: await cookieFor('u1') },
          body: JSON.stringify({ displayName: name }),
        }),
      ),
    )
    expect(response.status).toBe(200)
    expect((await getUser(shim as never, 'u1'))?.display_name).toBe(name)
  })
})
