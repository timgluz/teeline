import { useEffect, useState } from 'preact/hooks'
import { apiFetch } from '../auth/api'
import {
  loginWithPasskey,
  logout,
  me,
  registerPasskey,
  type User,
} from '../auth/webauthn'

interface ApiKeyMeta {
  id: string
  name: string | null
  createdAt: number
  lastUsedAt: number | null
  revoked: boolean
}

interface FreshSecret {
  id: string
  secret: string
  name: string | null
}

type View = 'loading' | 'anonymous' | 'signedin'

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function formatDate(ms: number | null): string {
  if (!ms) return 'Never'
  return new Date(ms).toLocaleString()
}

/**
 * The interactive core of /api-key/: passkey sign-in (open registration),
 * API-key minting with the show-once secret, and key management.
 *
 * Show-once: the freshly minted secret lives only in component state — it is
 * deliberately NOT persisted to sessionStorage/localStorage, so refreshing
 * the page destroys it (the reminder tells the user to save it first).
 */
export default function ApiKeyManager() {
  const [view, setView] = useState<View>('loading')
  const [user, setUser] = useState<User | null>(null)
  const [keys, setKeys] = useState<ApiKeyMeta[]>([])
  const [fresh, setFresh] = useState<FreshSecret | null>(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refreshKeys = async () => {
    const { keys } = await apiFetch<{ keys: ApiKeyMeta[] }>('/api/auth/keys')
    setKeys(keys)
  }

  const load = async () => {
    try {
      const u = await me()
      if (!u) {
        setView('anonymous')
        return
      }
      setUser(u)
      setView('signedin')
      try {
        await refreshKeys()
      } catch (err) {
        // Keys list is non-critical; the user is still authenticated.
        setError(messageOf(err))
      }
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
      const u = await registerPasskey()
      setUser(u)
      await refreshKeys()
      setView('signedin')
    })

  const onLogin = () =>
    run(async () => {
      const u = await loginWithPasskey()
      setUser(u)
      await refreshKeys()
      setView('signedin')
    })

  const onGenerate = () =>
    run(async () => {
      const key = await apiFetch<FreshSecret>('/api/auth/keys', {
        method: 'POST',
        body: '{}',
      })
      setFresh(key)
      setCopied(false)
      try {
        await refreshKeys()
      } catch {
        // Key was created and shown; the list refresh is non-critical.
      }
    })

  const onRevoke = (id: string) =>
    run(async () => {
      if (!window.confirm('Revoke this API key? This cannot be undone.')) return
      await apiFetch(`/api/auth/keys/${id}`, { method: 'DELETE' })
      await refreshKeys()
    })

  const onLogout = () =>
    run(async () => {
      await logout()
      setFresh(null)
      setUser(null)
      setKeys([])
      setView('anonymous')
    })

  const onCopySecret = async () => {
    try {
      await navigator.clipboard.writeText(fresh?.secret ?? '')
      setCopied(true)
    } catch {
      setError(
        'Could not copy automatically. Select and copy the key manually.',
      )
    }
  }

  if (view === 'loading') {
    return <p class="text-text-dim">Loading</p>
  }

  const btnBase = 'btn disabled:cursor-not-allowed disabled:opacity-50'

  return (
    <section class="my-6 max-w-2xl">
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
            No account or password needed. First time here?{' '}
            <strong class="text-text">Create a passkey</strong>. Your browser or
            password manager stores it. Later visits are a single tap.
          </p>
          <div class="flex flex-wrap gap-3">
            <button
              class={`${btnBase} btn--primary`}
              onClick={onRegister}
              disabled={busy}
            >
              {busy ? 'Working…' : 'Create a passkey'}
            </button>
            <button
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
                API keys
              </h2>
              <p class="text-sm text-text-dim">
                Signed in as{' '}
                <a
                  href="/profile/"
                  class="font-mono text-accent no-underline hover:underline"
                >
                  {user.displayName ?? 'Unnamed'}
                </a>
              </p>
            </div>
            <button
              class={`${btnBase} btn--secondary px-3 py-1 text-sm text-text-dim`}
              onClick={onLogout}
              disabled={busy}
            >
              Sign out
            </button>
          </div>

          {fresh && (
            <div
              class="mb-5 rounded-md border border-positive/50 bg-positive/10 p-4"
              role="status"
            >
              <p class="mb-2 text-sm font-semibold text-positive">
                Your new API key, shown once
              </p>
              <code
                class="block break-all rounded bg-surface-2 px-3 py-2 font-mono text-sm text-text"
                data-testid="fresh-secret"
              >
                {fresh.secret}
              </code>
              <p class="mt-2 text-sm text-text">
                <strong>Copy it into your password manager now.</strong> It
                won't be shown again. After you refresh or leave this page it's
                gone for good.
              </p>
              <div class="mt-3 flex flex-wrap gap-2">
                <button
                  class={`${btnBase} btn--primary px-4 py-1 text-sm`}
                  onClick={onCopySecret}
                >
                  {copied ? 'Copied!' : 'Copy to clipboard'}
                </button>
                {copied && (
                  <span class="sr-only" role="status">
                    API key copied to clipboard
                  </span>
                )}
                <button
                  class={`${btnBase} btn--secondary px-4 py-1 text-sm`}
                  onClick={() => setFresh(null)}
                >
                  I've saved it
                </button>
              </div>
            </div>
          )}

          <button
            class={`${btnBase} btn--primary mb-5`}
            onClick={onGenerate}
            disabled={busy}
          >
            {busy ? 'Working…' : 'Generate API key'}
          </button>

          {keys.length === 0 ? (
            <p class="text-sm text-text-dim">
              No keys yet. Generate one above.
            </p>
          ) : (
            <table class="w-full border-collapse text-sm">
              <thead>
                <tr class="text-left text-text-dim">
                  <th class="border-b border-border py-2 pr-3 font-semibold">
                    Name
                  </th>
                  <th class="border-b border-border py-2 pr-3 font-semibold">
                    Created
                  </th>
                  <th class="border-b border-border py-2 pr-3 font-semibold">
                    Last used
                  </th>
                  <th class="border-b border-border py-2 text-right font-semibold">
                    Revoke
                  </th>
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k.id} class={k.revoked ? 'opacity-50' : ''}>
                    <td class="border-b border-border py-2 pr-3 font-mono text-text">
                      {k.name ?? k.id.slice(0, 10)}
                    </td>
                    <td class="border-b border-border py-2 pr-3 text-text-dim">
                      {formatDate(k.createdAt)}
                    </td>
                    <td class="border-b border-border py-2 pr-3 text-text-dim">
                      {formatDate(k.lastUsedAt)}
                    </td>
                    <td class="border-b border-border py-2 text-right">
                      {k.revoked ? (
                        <span class="text-xs text-text-dim">revoked</span>
                      ) : (
                        <button
                          class="btn btn--quiet min-h-11 px-2 py-1 text-xs text-negative"
                          onClick={() => onRevoke(k.id)}
                          disabled={busy}
                          aria-label={`Revoke key ${k.name ?? k.id.slice(0, 10)}`}
                        >
                          Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  )
}
