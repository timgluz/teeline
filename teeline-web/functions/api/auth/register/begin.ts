// POST /api/auth/register/begin — start a WebAuthn registration ceremony.
// Creates a challenge row (TTL, single-use) and returns the options the
// browser passes to navigator.credentials.create(). Registration is open:
// the first passkey on this origin becomes an account.
import { generateRegistrationOptions } from '@simplewebauthn/server'
import type { Env } from '../../../lib/env'
import { insertChallenge } from '../../../lib/db'
import {
  CHALLENGE_TTL_MS,
  RP_NAME,
  isClientOriginAllowed,
  rpIdFor,
} from '../../../lib/webauthn'
import { rateLimit } from '../../../lib/ratelimit'
import { forbidden, json, serverError } from '../../../lib/http'
import { nicknameForId } from '../../../lib/nicknames'

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!isClientOriginAllowed(request, env)) return forbidden() // CSRF: client origin must be on the allowlist
  const limited = await rateLimit(request, env, 'register-begin', 10)
  if (limited) return limited
  if (!env.SESSION_SECRET) return serverError('Auth service not configured')

  const rpID = rpIdFor(new URL(request.url).hostname)
  const userHandle = crypto.randomUUID()
  const nonce = crypto.randomUUID()

  // Optional friendly name; defaults to the same nickname registration will
  // persist, derived from the random user handle. A null/primitive body is
  // valid JSON but not an object — guard before property access.
  let displayName = nicknameForId(userHandle)
  try {
    const body = (await request.json()) as { displayName?: unknown } | null
    if (
      typeof body === 'object' &&
      body !== null &&
      typeof body.displayName === 'string' &&
      body.displayName.trim()
    ) {
      // Truncate by code points, not UTF-16 units (avoid splitting surrogates).
      displayName = Array.from(body.displayName.trim()).slice(0, 64).join('')
    }
  } catch (err) {
    // Body is optional; log parse failures for observability.
    console.warn('register/begin: optional body parse failed:', err)
  }

  let options
  try {
    options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID,
      userName: userHandle, // stable unique id; the authenticator shows displayName
      userDisplayName: displayName,
      userID: new Uint8Array(new TextEncoder().encode(userHandle)),
      attestationType: 'none',
      authenticatorSelection: {
        residentKey: 'required',
        userVerification: 'preferred',
      },
      timeout: CHALLENGE_TTL_MS,
    })

    await insertChallenge(env.DB, {
      id: nonce,
      type: 'register',
      challenge: options.challenge,
      userHandle,
      expiresAt: Date.now() + CHALLENGE_TTL_MS,
    })
  } catch (err) {
    console.error('Failed to start registration:', err)
    return serverError('Failed to start registration — please try again')
  }

  return json({ options, nonce }, 201)
}
