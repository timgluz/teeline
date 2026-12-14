// Data-layer tests against real SQLite (better-sqlite3) behind a minimal
// D1-compatible shim. D1 *is* SQLite, so the SQL in db.ts runs unchanged
// (numbered ?NNN params are normalized to anonymous ? — same bind order).
//
// Why not miniflare's standalone D1 emulation: the miniflare library build
// shipped with wrangler 4.119 fails to start D1 wrapped bindings
// (cloudflare-internal:d1-api; workers-sdk#4077 / #10114). Note `wrangler
// pages dev`'s local D1 *does* work — this only affects the library path.
// better-sqlite3 is deterministic, fast and CI-friendly; the real D1 path is
// exercised by the deploy-time migrations and the Phase 3 verify e2e.
import { beforeEach, describe, expect, it } from 'vitest'
import {
  addCredential,
  consumeChallenge,
  createApiKey,
  createUser,
  createUserSolution,
  deleteUser,
  deleteUserSolution,
  findActiveKeyByHash,
  getChallenge,
  getCredentialById,
  getUser,
  hashSecret,
  hideUserSolution,
  insertChallenge,
  listApiKeysByUser,
  listCredentialsByUser,
  listPublicUserSolutions,
  listUserSolutionsByUser,
  revokeKey,
  setUserBanned,
  timingSafeEqual,
  touchKeyLastUsed,
  updateCredentialCounter,
  updateUserDisplayName,
} from './db'

import { makeD1, SCHEMA, type D1Like } from './test/sqlite-d1'
import Database from 'better-sqlite3'

let db: D1Like

beforeEach(() => {
  // Fresh in-memory DB per test. Migrations are applied once per DB — they
  // are NOT idempotent (0003 is a plain ALTER TABLE ADD COLUMN).
  db = makeD1(new Database(':memory:'))
  db.exec(SCHEMA)
})

const NOW = 1_752_000_000_000

describe('users', () => {
  it('creates and reads a user', async () => {
    await createUser(db as never, {
      id: 'u1',
      displayName: 'Tim',
      createdAt: NOW,
    })
    const u = await getUser(db as never, 'u1')
    expect(u).toMatchObject({ id: 'u1', display_name: 'Tim', created_at: NOW })
  })

  it('returns null for a missing user', async () => {
    expect(await getUser(db as never, 'nope')).toBeNull()
  })

  it('deleteUser wipes user, credentials, keys and solutions atomically', async () => {
    await createUser(db as never, { id: 'u1', createdAt: NOW })
    await addCredential(db as never, {
      id: 'c1',
      userId: 'u1',
      publicKey: 'pk',
      counter: 0,
      createdAt: NOW,
    })
    await createApiKey(db as never, {
      id: 'k1',
      userId: 'u1',
      secretHash: await hashSecret('ak_x'),
      createdAt: NOW,
    })
    await createUserSolution(db as never, {
      id: 's1',
      problemId: 'berlin52',
      userId: 'u1',
      tour: JSON.stringify([1, 2, 3]),
      tourCost: 10,
      createdAt: NOW,
    })
    await deleteUser(db as never, 'u1')
    expect(await getUser(db as never, 'u1')).toBeNull()
    expect(await getCredentialById(db as never, 'c1')).toBeNull()
    expect(await listApiKeysByUser(db as never, 'u1')).toEqual([])
    expect(await listPublicUserSolutions(db as never, 'berlin52')).toEqual([])
  })

  it('updates a user display name and reports missing accounts', async () => {
    await createUser(db as never, { id: 'u1', createdAt: NOW })
    expect(await updateUserDisplayName(db as never, 'u1', 'Brisk Badger')).toBe(
      true,
    )
    expect((await getUser(db as never, 'u1'))?.display_name).toBe(
      'Brisk Badger',
    )
    expect(await updateUserDisplayName(db as never, 'ghost', 'Nobody')).toBe(
      false,
    )
  })

  it('new users default to not banned; setUserBanned flips the flag', async () => {
    await createUser(db as never, { id: 'u1', createdAt: NOW })
    expect((await getUser(db as never, 'u1'))?.banned).toBe(0)
    expect(await setUserBanned(db as never, 'u1', true)).toBe(true)
    expect((await getUser(db as never, 'u1'))?.banned).toBe(1)
    expect(await setUserBanned(db as never, 'u1', false)).toBe(true)
    expect((await getUser(db as never, 'u1'))?.banned).toBe(0)
    // unknown user → no-op
    expect(await setUserBanned(db as never, 'ghost', true)).toBe(false)
  })
})

describe('credentials', () => {
  it('adds, lists and looks up by id (login path)', async () => {
    await createUser(db as never, { id: 'u1', createdAt: NOW })
    await addCredential(db as never, {
      id: 'c1',
      userId: 'u1',
      publicKey: 'pk1',
      counter: 1,
      transports: ['internal'],
      createdAt: NOW,
    })
    await addCredential(db as never, {
      id: 'c2',
      userId: 'u1',
      publicKey: 'pk2',
      counter: 2,
      createdAt: NOW,
    })

    const byUser = await listCredentialsByUser(db as never, 'u1')
    expect(byUser.map((c) => c.id)).toEqual(['c1', 'c2'])
    expect(byUser[0].transports).toBe(JSON.stringify(['internal']))

    const found = await getCredentialById(db as never, 'c2')
    expect(found?.user_id).toBe('u1')
    expect(await getCredentialById(db as never, 'ghost')).toBeNull()
  })

  it('updates the counter atomically', async () => {
    await createUser(db as never, { id: 'u1', createdAt: NOW })
    await addCredential(db as never, {
      id: 'c1',
      userId: 'u1',
      publicKey: 'pk',
      counter: 0,
      createdAt: NOW,
    })
    await updateCredentialCounter(db as never, 'c1', 7)
    expect((await getCredentialById(db as never, 'c1'))?.counter).toBe(7)
  })
})

describe('api keys', () => {
  it('creates, lists metadata and finds by hash', async () => {
    await createUser(db as never, { id: 'u1', createdAt: NOW })
    const secret = 'ak_abc123'
    await createApiKey(db as never, {
      id: 'k1',
      userId: 'u1',
      name: 'laptop',
      secretHash: await hashSecret(secret),
      createdAt: NOW,
    })

    const keys = await listApiKeysByUser(db as never, 'u1')
    expect(keys).toHaveLength(1)
    expect(keys[0]).toMatchObject({ id: 'k1', name: 'laptop', revoked: 0 })
    // secret_hash is present (needed for verify) but callers must never expose it
    expect(keys[0].secret_hash).toBe(await hashSecret(secret))

    const found = await findActiveKeyByHash(
      db as never,
      await hashSecret(secret),
    )
    expect(found?.user_id).toBe('u1')
    expect(
      await findActiveKeyByHash(db as never, await hashSecret('ak_wrong')),
    ).toBeNull()
  })

  it('revoke hides the key from verify immediately, scoped to owner', async () => {
    await createUser(db as never, { id: 'u1', createdAt: NOW })
    await createUser(db as never, { id: 'u2', createdAt: NOW })
    const secret = 'ak_xyz'
    await createApiKey(db as never, {
      id: 'k1',
      userId: 'u1',
      secretHash: await hashSecret(secret),
      createdAt: NOW,
    })

    // non-owner cannot revoke
    expect(await revokeKey(db as never, 'k1', 'u2')).toBe(false)
    expect(
      await findActiveKeyByHash(db as never, await hashSecret(secret)),
    ).not.toBeNull()

    // owner revokes → verify path immediately returns nothing
    expect(await revokeKey(db as never, 'k1', 'u1')).toBe(true)
    expect(
      await findActiveKeyByHash(db as never, await hashSecret(secret)),
    ).toBeNull()
  })

  it('touchKeyLastUsed records usage', async () => {
    await createUser(db as never, { id: 'u1', createdAt: NOW })
    await createApiKey(db as never, {
      id: 'k1',
      userId: 'u1',
      secretHash: 'h',
      createdAt: NOW,
    })
    await touchKeyLastUsed(db as never, 'k1', 123)
    expect((await listApiKeysByUser(db as never, 'u1'))[0].last_used_at).toBe(
      123,
    )
  })
})

describe('challenges', () => {
  it('insert, read and single-use consume', async () => {
    await insertChallenge(db as never, {
      id: 'ch1',
      type: 'register',
      challenge: 'abc',
      userHandle: 'uh',
      expiresAt: NOW + 300_000,
    })
    const c = await getChallenge(db as never, 'ch1')
    expect(c).toMatchObject({
      id: 'ch1',
      type: 'register',
      challenge: 'abc',
      user_handle: 'uh',
    })

    expect(await consumeChallenge(db as never, 'ch1')).toBe(true)
    expect(await consumeChallenge(db as never, 'ch1')).toBe(false) // replay fails
    expect(await getChallenge(db as never, 'ch1')).toBeNull()
  })

  it('login challenge stores a user_id', async () => {
    await insertChallenge(db as never, {
      id: 'ch2',
      type: 'login',
      challenge: 'def',
      userId: 'u1',
      expiresAt: NOW + 300_000,
    })
    expect((await getChallenge(db as never, 'ch2'))?.user_id).toBe('u1')
  })
})

describe('user solutions', () => {
  it('lists by cost, then created time, then id', async () => {
    await createUser(db as never, {
      id: 'u1',
      displayName: 'Ada',
      createdAt: NOW,
    })
    await createUser(db as never, {
      id: 'u2',
      displayName: null,
      createdAt: NOW,
    })
    await createUserSolution(db as never, {
      id: 's-b',
      problemId: 'berlin52',
      userId: 'u1',
      tour: 'tour-1',
      tourCost: 20,
      description: 'second',
      createdAt: NOW,
    })
    await createUserSolution(db as never, {
      id: 's-a',
      problemId: 'berlin52',
      userId: 'u2',
      tour: 'tour-2',
      tourCost: 10,
      createdAt: NOW,
    })
    await createUserSolution(db as never, {
      id: 's-c',
      problemId: 'berlin52',
      userId: 'u1',
      tour: 'tour-3',
      tourCost: 10,
      description: 'tie later',
      createdAt: NOW + 1,
    })
    await createUserSolution(db as never, {
      id: 's-d',
      problemId: 'berlin52',
      userId: 'u2',
      tour: 'tour-4',
      tourCost: 10,
      createdAt: NOW + 1,
    })
    await createUserSolution(db as never, {
      id: 's-other',
      problemId: 'eil51',
      userId: 'u1',
      tour: 'tour-5',
      tourCost: 1,
      createdAt: NOW,
    })

    const rows = await listPublicUserSolutions(db as never, 'berlin52')
    expect(rows.map((r) => r.id)).toEqual(['s-a', 's-c', 's-d', 's-b'])
    expect(rows[0]).toMatchObject({
      id: 's-a',
      user_id: 'u2',
      display_name: null,
      description: null,
      tour_cost: 10,
      created_at: NOW,
    })
    expect(rows[1]).toMatchObject({ description: 'tie later' })
  })

  it('omits hidden uploads and uploads from banned accounts', async () => {
    await createUser(db as never, { id: 'u1', createdAt: NOW })
    await createUser(db as never, { id: 'u2', createdAt: NOW })
    await createUserSolution(db as never, {
      id: 'visible',
      problemId: 'berlin52',
      userId: 'u1',
      tour: 'tour-6',
      tourCost: 10,
      createdAt: NOW,
    })
    await createUserSolution(db as never, {
      id: 'hidden',
      problemId: 'berlin52',
      userId: 'u1',
      tour: 'tour-7',
      tourCost: 5,
      createdAt: NOW,
    })
    await createUserSolution(db as never, {
      id: 'banned',
      problemId: 'berlin52',
      userId: 'u2',
      tour: 'tour-8',
      tourCost: 1,
      createdAt: NOW,
    })
    expect(await hideUserSolution(db as never, 'hidden', NOW + 1)).toBe(true)
    expect(await hideUserSolution(db as never, 'hidden', NOW + 2)).toBe(false)
    await setUserBanned(db as never, 'u2', true)

    const rows = await listPublicUserSolutions(db as never, 'berlin52')
    expect(rows.map((r) => r.id)).toEqual(['visible'])
  })

  it('lists only the owner uploads newest first including hidden rows', async () => {
    await createUser(db as never, { id: 'u1', createdAt: NOW })
    await createUser(db as never, { id: 'u2', createdAt: NOW })
    await createUserSolution(db as never, {
      id: 'old',
      problemId: 'berlin52',
      userId: 'u1',
      tour: 'tour-9',
      tourCost: 10,
      description: 'old',
      createdAt: NOW,
    })
    await createUserSolution(db as never, {
      id: 'new',
      problemId: 'eil51',
      userId: 'u1',
      tour: 'tour-10',
      tourCost: 20,
      description: null,
      createdAt: NOW + 1,
    })
    await createUserSolution(db as never, {
      id: 'other',
      problemId: 'berlin52',
      userId: 'u2',
      tour: 'tour-11',
      tourCost: 5,
      createdAt: NOW + 2,
    })
    await hideUserSolution(db as never, 'old', NOW + 3)

    const rows = await listUserSolutionsByUser(db as never, 'u1')
    expect(rows.map((row) => row.id)).toEqual(['new', 'old'])
    expect(rows[0]).toMatchObject({
      problem_id: 'eil51',
      tour_cost: 20,
      description: null,
      hidden_at: null,
    })
    expect(rows[1].hidden_at).toBe(NOW + 3)
    expect(rows[1]).not.toHaveProperty('user_id')
    expect(rows[1]).not.toHaveProperty('tour')
  })

  it('deletes only the owner upload', async () => {
    await createUser(db as never, { id: 'u1', createdAt: NOW })
    await createUser(db as never, { id: 'u2', createdAt: NOW })
    await createUserSolution(db as never, {
      id: 's1',
      problemId: 'berlin52',
      userId: 'u1',
      tour: 'tour-12',
      tourCost: 10,
      createdAt: NOW,
    })

    expect(await deleteUserSolution(db as never, 's1', 'u2')).toBe(false)
    expect(await deleteUserSolution(db as never, 'missing', 'u1')).toBe(false)
    await hideUserSolution(db as never, 's1', NOW + 1)
    expect(await deleteUserSolution(db as never, 's1', 'u1')).toBe(false)
    await db
      .prepare('UPDATE user_solutions SET hidden_at = NULL WHERE id = ?1')
      .bind('s1')
      .run()
    expect(
      (await listPublicUserSolutions(db as never, 'berlin52')).map((r) => r.id),
    ).toEqual(['s1'])
    expect(await deleteUserSolution(db as never, 's1', 'u1')).toBe(true)
    expect(await listPublicUserSolutions(db as never, 'berlin52')).toEqual([])
  })
})

describe('crypto helpers', () => {
  it('hashSecret is deterministic SHA-256 hex', async () => {
    const h = await hashSecret('ak_secret')
    expect(h).toMatch(/^[0-9a-f]{64}$/)
    expect(await hashSecret('ak_secret')).toBe(h)
    expect(await hashSecret('ak_secret2')).not.toBe(h)
  })

  it('timingSafeEqual compares in constant time', () => {
    expect(timingSafeEqual('abc', 'abc')).toBe(true)
    expect(timingSafeEqual('abc', 'abd')).toBe(false)
    expect(timingSafeEqual('abc', 'abcd')).toBe(false) // length mismatch short-circuits
    expect(timingSafeEqual('', '')).toBe(true)
  })
})

describe('d1 shim', () => {
  it('first(col) returns a single column value like real D1', async () => {
    await createUser(db as never, {
      id: 'u1',
      displayName: 'Tim',
      createdAt: NOW,
    })
    const name = await db
      .prepare('SELECT id, display_name FROM users WHERE id = ?1')
      .bind('u1')
      .first<{ display_name: string }>('display_name')
    expect(name).toBe('Tim')
    const missing = await db
      .prepare('SELECT id, display_name FROM users WHERE id = ?1')
      .bind('nope')
      .first('display_name')
    expect(missing).toBeNull()
  })
})
