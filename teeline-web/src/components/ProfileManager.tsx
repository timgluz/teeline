// Passkey profile island: sign in, view the chosen nickname, and change the
// display name shown on uploaded tours.

import { useEffect, useState } from 'preact/hooks'
import { apiFetch } from '../auth/api'
import {
  loginWithPasskey,
  logout,
  me,
  notifyAuthChanged,
  registerPasskey,
  type User,
} from '../auth/webauthn'

type View = 'loading' | 'anonymous' | 'signedin'

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export default function ProfileManager() {
  const [view, setView] = useState<View>('loading')
  const [user, setUser] = useState<User | null>(null)
  const [displayName, setDisplayName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)

  const load = async () => {
    try {
      const current = await me()
      if (!current) {
        setView('anonymous')
        return
      }
      setUser(current)
      setDisplayName(current.displayName ?? '')
      setView('signedin')
    } catch (err) {
      setError(messageOf(err))
      setView('anonymous')
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    setStatus(null)
    try {
      await fn()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  const onRegister = () =>
    run(async () => {
      const next = await registerPasskey()
      setUser(next)
      setDisplayName(next.displayName ?? '')
      setView('signedin')
    })

  const onLogin = () =>
    run(async () => {
      const next = await loginWithPasskey()
      setUser(next)
      setDisplayName(next.displayName ?? '')
      setView('signedin')
    })

  const onLogout = () =>
    run(async () => {
      await logout()
      setUser(null)
      setDisplayName('')
      setView('anonymous')
    })

  const onSave = (event: Event) => {
    event.preventDefault()
    if (!user || busy) return
    const trimmed = displayName.trim()
    if (!trimmed) {
      setError('Display name is required')
      setStatus(null)
      return
    }
    if (Array.from(trimmed).length > 64) {
      setError('Display name must be at most 64 characters')
      setStatus(null)
      return
    }
    void run(async () => {
      const response = await apiFetch<{ user: User }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ displayName: trimmed }),
      })
      setUser(response.user)
      setDisplayName(response.user.displayName ?? '')
      notifyAuthChanged()
      setStatus('Display name updated.')
    })
  }

  const btnBase = 'btn min-h-11 disabled:cursor-not-allowed disabled:opacity-50'

  if (view === 'loading') {
    return <p class="text-text-dim">Loading profile…</p>
  }

  return (
    <section class="my-6 max-w-2xl" aria-label="Profile">
      {error && (
        <p
          class="mb-4 rounded-md border border-negative/40 bg-negative/10 px-4 py-2 text-sm text-negative"
          role="alert"
        >
          {error}
        </p>
      )}

      {view === 'anonymous' && (
        <div class="rounded-md border border-border bg-surface p-6">
          <h2 class="mb-1 font-display text-xl font-semibold text-text">
            Sign in with a passkey
          </h2>
          <p class="mb-4 text-sm text-text-dim">
            Sign in to change the display name shown beside your uploaded tours.
          </p>
          <div class="flex flex-wrap gap-3">
            <button
              type="button"
              class={`${btnBase} btn--primary`}
              onClick={onRegister}
              disabled={busy}
            >
              {busy ? 'Working…' : 'Create a passkey'}
            </button>
            <button
              type="button"
              class={`${btnBase} btn--secondary`}
              onClick={onLogin}
              disabled={busy}
            >
              Sign in with passkey
            </button>
          </div>
        </div>
      )}

      {view === 'signedin' && user && (
        <div class="rounded-md border border-border bg-surface p-6">
          <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display text-xl font-semibold text-text">
                Display name
              </h2>
              <p class="text-sm text-text-dim">
                Shown on your uploaded tours as{' '}
                <span class="font-mono text-accent">
                  {user.displayName ?? displayName}
                </span>
              </p>
            </div>
            <button
              type="button"
              class={`${btnBase} btn--secondary px-3 py-1 text-sm text-text-dim`}
              onClick={onLogout}
              disabled={busy}
            >
              Sign out
            </button>
          </div>

          <form onSubmit={onSave} class="space-y-4">
            <label class="block text-sm">
              <span class="font-semibold text-text">Display name</span>
              <input
                type="text"
                class="mt-2 block w-full rounded-md border border-border bg-canvas px-3 py-2 text-sm text-text"
                value={displayName}
                aria-label="Display name"
                onInput={(event) =>
                  setDisplayName(
                    (event.currentTarget as HTMLInputElement).value,
                  )
                }
                disabled={busy}
              />
              <span class="mt-1 block text-xs text-text-dim">
                Up to 64 characters. New accounts get a random nickname you can
                replace with your own.
              </span>
            </label>
            {status && (
              <p class="text-sm text-positive" role="status" aria-live="polite">
                {status}
              </p>
            )}
            <div class="flex flex-wrap gap-3">
              <button
                type="submit"
                class={`${btnBase} btn--primary`}
                disabled={busy || !displayName.trim()}
              >
                {busy ? 'Saving…' : 'Save display name'}
              </button>
              <a href="/api-key/" class={`${btnBase} btn--secondary`}>
                Manage API keys
              </a>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}
