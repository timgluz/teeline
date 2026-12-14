// PATCH /api/auth/profile — update the signed-in account's display name.
import type { Env } from '../../lib/env'
import { getUser, updateUserDisplayName } from '../../lib/db'
import { requireSession } from '../../lib/auth'
import {
  badRequest,
  json,
  readTextWithLimit,
  serverError,
} from '../../lib/http'
import { rateLimit } from '../../lib/ratelimit'
import { createModerator, type AiRunner } from '../../lib/moderation'
import { effectiveDisplayName } from '../../lib/nicknames'

const MAX_DISPLAY_NAME_CODE_POINTS = 64
const MAX_PROFILE_BODY_BYTES = 4096

function normalizeDisplayName(
  value: unknown,
): { ok: true; displayName: string } | { ok: false; error: string } {
  if (typeof value !== 'string') {
    return { ok: false, error: 'Display name must be plain text' }
  }
  const trimmed = value.trim()
  if (!trimmed) {
    return { ok: false, error: 'Display name is required' }
  }
  if (
    /[\u0000-\u001F\u007F-\u009F\u200B-\u200D\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/.test(
      trimmed,
    )
  ) {
    return {
      ok: false,
      error:
        'Display name must be a single line without control or invisible characters',
    }
  }
  if (Array.from(trimmed).length > MAX_DISPLAY_NAME_CODE_POINTS) {
    return {
      ok: false,
      error: `Display name must be at most ${MAX_DISPLAY_NAME_CODE_POINTS} characters`,
    }
  }
  if (/<\s*\/?\s*[a-zA-Z!]/.test(trimmed)) {
    return {
      ok: false,
      error: 'Display name cannot contain HTML or script markup',
    }
  }
  return { ok: true, displayName: trimmed.replace(/\s+/g, ' ') }
}

export const onRequestPatch: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireSession(request, env)
  if (auth instanceof Response) return auth
  const limited = await rateLimit(request, env, 'profile-update', 30)
  if (limited) return limited

  const rawBody = await readTextWithLimit(request, MAX_PROFILE_BODY_BYTES)
  if (!rawBody.ok) {
    return json({ error: 'Request body is too large' }, 413)
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(rawBody.text)
  } catch {
    return badRequest('Request body must be valid JSON')
  }
  const body =
    typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  if (!body) return badRequest('Request body must be an object')

  const normalized = normalizeDisplayName(body.displayName)
  if (!normalized.ok) return badRequest(normalized.error)

  const moderator = createModerator(
    env.AI ? { AI: env.AI as unknown as AiRunner } : {},
  )
  const moderation = await moderator.moderate({
    kind: 'display_name',
    text: normalized.displayName,
  })
  if (moderation.outcome === 'rejected') {
    return badRequest('Display name looks like spam. Choose a different name.')
  }
  if (moderation.outcome === 'unavailable') {
    return json(
      {
        error:
          'Display name moderation is unavailable. Try again later or keep your current name.',
      },
      503,
    )
  }

  try {
    const updated = await updateUserDisplayName(
      env.DB,
      auth.userId,
      normalized.displayName,
    )
    if (!updated) return badRequest('Account not found')
    const user = await getUser(env.DB, auth.userId)
    if (!user) return badRequest('Account not found')
    return json({
      user: {
        id: user.id,
        displayName: effectiveDisplayName(user),
        createdAt: user.created_at,
      },
    })
  } catch (err) {
    console.error('Failed to update profile:', err)
    return serverError('Failed to update display name — please try again')
  }
}
