// DELETE /api/solutions/:id — remove an upload owned by the session user.
import type { Env } from '../../lib/env'
import { deleteUserSolution } from '../../lib/db'
import { badRequest, json, serverError } from '../../lib/http'
import { requireSession } from '../../lib/auth'
import { rateLimit } from '../../lib/ratelimit'

const DELETE_RATE_LIMIT = 30

export const onRequestDelete: PagesFunction<Env> = async ({
  request,
  env,
  params,
}) => {
  const auth = await requireSession(request, env)
  if (auth instanceof Response) return auth
  const limited = await rateLimit(
    request,
    env,
    'solutions-delete',
    DELETE_RATE_LIMIT,
  )
  if (limited) return limited

  const id = params.id
  if (typeof id !== 'string' || !id.trim()) {
    return badRequest('Solution id required')
  }

  try {
    const deleted = await deleteUserSolution(env.DB, id, auth.userId)
    if (!deleted) return json({ error: 'Solution not found' }, 404)
    const clientIp = request.headers.get('CF-Connecting-IP') ?? null
    console.log(
      '[audit] user_solution_deleted',
      JSON.stringify({
        solutionId: id,
        userId: auth.userId,
        ip: clientIp,
        at: Date.now(),
      }),
    )
    return new Response(null, {
      status: 204,
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    console.error('Failed to delete user solution:', err)
    return serverError('Failed to delete user solution')
  }
}
