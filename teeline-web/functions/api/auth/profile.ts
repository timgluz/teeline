// PATCH /api/auth/profile — update the signed-in account's display name.
import type { Env } from '../../lib/env'
import { getUser, updateUserDisplayName } from '../../lib/db'
import { requireSession } from '../../lib/auth'
import { badRequest, json, serverError } from '../../lib/http'
import { rateLimit } from '../../lib/ratelimit'
import { effectiveDisplayName } from '../../lib/nicknames'

const MAX_DISPLAY_NAME_CODE_POINTS = 64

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
  if (/[\u0000-\u001F\u007F-\u009F]/.test(trimmed)) {
    return {
      ok: false,
      error: 'Display name must be a single line without control characters',
    }
  }
  if (Array.from(trimmed).length > MAX_DISPLAY_NAME_CODE_POINTS) {
    return {
      ok: false,
      error: `Display name must be at most ${MAX_DISPLAY_NAME_CODE_POINTS} characters`,
    }
  }
  return { ok: true, displayName: trimmed.replace(/\s+/g, ' ') }
}

export const onRequestPatch: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireSession(request, env)
  if (auth instanceof Response) return auth
  const limited = await rateLimit(request, env, 'profile-update', 30)
  if (limited) return limited

  let parsed: unknown
  try {
    parsed = await request.json()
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
