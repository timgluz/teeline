// Public user-solution listing and upload endpoint.
//
// GET  /api/solutions?problemId=<id>  public list with optional `mine` flag
// POST /api/solutions                 session-protected turn upload + description
import type { Env } from '../../lib/env'
import {
  createUserSolution,
  getUser,
  listPublicUserSolutions,
} from '../../lib/db'
import { getSessionUser } from '../../lib/session'
import { requireSession } from '../../lib/auth'
import {
  badRequest,
  json,
  readTextWithLimit,
  serverError,
} from '../../lib/http'
import { rateLimit } from '../../lib/ratelimit'
import { validateTour } from '../../lib/tour-validation'
import { createModerator, type AiRunner } from '../../lib/moderation'
import { effectiveDisplayName } from '../../lib/nicknames'
import problems from '../../lib/problems.json'

const MAX_BODY_BYTES = 2 * 1024 * 1024
const MAX_DESCRIPTION_CODE_POINTS = 500
const UPLOAD_RATE_LIMIT = 10
const UPLOAD_USER_RATE_LIMIT = 20

interface ProblemMeta {
  id: string
  cities: number
}

const PROBLEMS = new Map<string, ProblemMeta>(
  (problems as ProblemMeta[]).map((problem) => [problem.id, problem]),
)

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function hasDisallowedControlChars(text: string): boolean {
  return /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200D\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/.test(
    text,
  )
}

function isUniqueConstraintViolation(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err)
  return message.includes('UNIQUE constraint failed')
}

function normalizeDescription(
  value: unknown,
): { ok: true; description: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null) {
    return { ok: true, description: null }
  }
  if (typeof value !== 'string') {
    return { ok: false, error: 'Description must be plain text' }
  }
  const trimmed = value.trim()
  if (!trimmed) return { ok: true, description: null }
  if (hasDisallowedControlChars(trimmed)) {
    return {
      ok: false,
      error: 'Description contains disallowed control characters',
    }
  }
  if (Array.from(trimmed).length > MAX_DESCRIPTION_CODE_POINTS) {
    return {
      ok: false,
      error: `Description must be at most ${MAX_DESCRIPTION_CODE_POINTS} characters`,
    }
  }
  return { ok: true, description: trimmed.replace(/\r\n?/g, '\n') }
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url)
  const problemId = url.searchParams.get('problemId')
  if (!problemId) return badRequest('problemId is required')
  if (!PROBLEMS.has(problemId)) return json({ error: 'Problem not found' }, 404)

  let viewerId: string | null = null
  try {
    const session = await getSessionUser(env, request.headers)
    if (session) {
      const viewer = await getUser(env.DB, session.sub)
      if (viewer && !viewer.banned) viewerId = viewer.id
    }
  } catch (err) {
    // A broken optional session must not hide the public list.
    console.error('solutions: optional session lookup failed:', err)
  }

  try {
    const rows = await listPublicUserSolutions(env.DB, problemId)
    return json({
      solutions: rows.map((row) => ({
        id: row.id,
        uploader: effectiveDisplayName({
          id: row.user_id,
          display_name: row.display_name,
        }),
        description: row.description,
        tourCost: row.tour_cost,
        createdAt: row.created_at,
        mine: viewerId !== null && row.user_id === viewerId,
      })),
    })
  } catch (err) {
    console.error('Failed to list user solutions:', err)
    return serverError('Failed to load user solutions')
  }
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireSession(request, env)
  if (auth instanceof Response) return auth

  const limited = await rateLimit(
    request,
    env,
    'solutions-upload',
    UPLOAD_RATE_LIMIT,
  )
  if (limited) return limited
  const userLimited = await rateLimit(
    request,
    env,
    'solutions-upload-user',
    UPLOAD_USER_RATE_LIMIT,
    60_000,
    auth.userId,
  )
  if (userLimited) return userLimited

  const rawBodyResult = await readTextWithLimit(request, MAX_BODY_BYTES)
  if (!rawBodyResult.ok) {
    return json({ error: 'Request body is too large' }, 413)
  }
  const rawBody = rawBodyResult.text

  let parsedBody: unknown
  try {
    parsedBody = JSON.parse(rawBody)
  } catch {
    return badRequest('Request body must be valid JSON')
  }
  const body = asRecord(parsedBody)
  if (!body) return badRequest('Request body must be an object')

  const problemId = body.problemId
  if (typeof problemId !== 'string' || !problemId.trim()) {
    return badRequest('problemId is required')
  }
  const problem = PROBLEMS.get(problemId)
  if (!problem) return json({ error: 'Problem not found' }, 404)

  const fileName = body.fileName
  if (
    typeof fileName !== 'string' ||
    !fileName.trim().toLowerCase().endsWith('.tour')
  ) {
    return badRequest('Tour file must end in .tour')
  }
  const tour = body.tour
  if (typeof tour !== 'string' || !tour.trim()) {
    return badRequest('Tour file is empty')
  }

  const descriptionResult = normalizeDescription(body.description)
  if (!descriptionResult.ok) return badRequest(descriptionResult.error)
  const description = descriptionResult.description

  const moderator = createModerator(
    env.AI ? { AI: env.AI as unknown as AiRunner } : {},
  )

  const [validation, moderation] = await Promise.all([
    validateTour({ problemId, expectedCities: problem.cities, tour }, env),
    description
      ? moderator.moderate({
          kind: 'solver_description',
          text: description,
          context: { problemId },
        })
      : Promise.resolve(null),
  ])

  if (validation.kind === 'invalid') {
    return badRequest(validation.message)
  }
  if (validation.kind === 'unavailable') {
    return json({ error: validation.message }, 503)
  }
  if (moderation) {
    if (moderation.outcome === 'rejected') {
      return badRequest(
        'Description looks like spam. Revise it or leave it blank.',
      )
    }
    if (moderation.outcome === 'unavailable') {
      return json(
        {
          error:
            'Description moderation is unavailable. Try again or leave the description blank.',
        },
        503,
      )
    }
  }

  const id = crypto.randomUUID()
  const now = Date.now()
  try {
    await createUserSolution(env.DB, {
      id,
      problemId,
      userId: auth.userId,
      tour: JSON.stringify(validation.result.tour),
      tourCost: validation.result.tourCost,
      description,
      createdAt: now,
    })
    const clientIp = request.headers.get('CF-Connecting-IP') ?? null
    console.log(
      '[audit] user_solution_created',
      JSON.stringify({
        solutionId: id,
        problemId,
        userId: auth.userId,
        ip: clientIp,
        at: now,
      }),
    )
    return json(
      {
        id,
        tourCost: validation.result.tourCost,
        createdAt: now,
      },
      201,
    )
  } catch (err) {
    if (isUniqueConstraintViolation(err)) {
      return json(
        { error: 'You already uploaded this tour for this problem.' },
        409,
      )
    }
    console.error('Failed to save user solution:', err)
    return serverError('Failed to save user solution')
  }
}
