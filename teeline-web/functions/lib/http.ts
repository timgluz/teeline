// Small HTTP helpers shared by the auth Pages Functions.

export function json(
  data: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      // Auth responses (challenges, session cookies, keys) must never be
      // cached by browsers or intermediaries.
      'Cache-Control': 'no-store',
      ...headers,
    },
  })
}

export function badRequest(message: string): Response {
  return json({ error: message }, 400)
}

export function forbidden(message = 'Forbidden'): Response {
  return json({ error: message }, 403)
}

export function unauthorized(): Response {
  return json({ error: 'Unauthorized' }, 401)
}

export function serverError(message: string): Response {
  return json({ error: message }, 500)
}

export type LimitedBodyResult =
  { ok: true; text: string } | { ok: false; tooLarge: true }

/**
 * Read a request body while enforcing a byte cap even when the client omits
 * Content-Length (chunked transfer). Stops reading as soon as the cap is
 * crossed instead of buffering an arbitrarily large payload.
 */
export async function readTextWithLimit(
  request: Request,
  maxBytes: number,
): Promise<LimitedBodyResult> {
  const contentLength = Number(request.headers.get('content-length') ?? 'NaN')
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return { ok: false, tooLarge: true }
  }
  if (!request.body) return { ok: true, text: '' }
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel()
        return { ok: false, tooLarge: true }
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return { ok: true, text: new TextDecoder().decode(merged) }
}
