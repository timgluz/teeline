// GET /api/uploads — list the signed-in user's own uploaded tour solutions.
import type { Env } from '../../lib/env'
import { getUser, listUserSolutionsByUser } from '../../lib/db'
import { getSessionUser } from '../../lib/session'
import { forbidden, json, serverError, unauthorized } from '../../lib/http'

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const session = await getSessionUser(env, request.headers)
  if (!session) return unauthorized()

  try {
    const user = await getUser(env.DB, session.sub)
    if (!user) return unauthorized()
    if (user.banned) return forbidden('Account is banned')
    const rows = await listUserSolutionsByUser(env.DB, user.id)
    return json({
      uploads: rows.map((row) => ({
        id: row.id,
        problemId: row.problem_id,
        tourCost: row.tour_cost,
        description: row.description,
        createdAt: row.created_at,
        hidden: row.hidden_at !== null,
      })),
    })
  } catch (err) {
    console.error('Failed to list user uploads:', err)
    return serverError('Failed to load your uploads')
  }
}
