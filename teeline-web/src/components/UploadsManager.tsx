// Signed-in uploads manager: list every uploaded tour in one place and delete
// any of them without visiting each problem page.

import { useEffect, useState } from 'preact/hooks'
import {
  loginWithPasskey,
  me,
  registerPasskey,
  type User,
} from '../auth/webauthn'
import {
  deleteUserSolution,
  fetchMyUploads,
  type MyUpload,
} from '../lib/user-solutions'

type AuthView = 'loading' | 'anonymous' | 'signedin'
type ListState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; uploads: MyUpload[] }

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function formatDate(ms: number): string {
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return 'n/a'
  return date.toISOString().slice(0, 10)
}

export default function UploadsManager() {
  const [view, setView] = useState<AuthView>('loading')
  const [user, setUser] = useState<User | null>(null)
  const [list, setList] = useState<ListState>({ kind: 'loading' })
  const [authError, setAuthError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const loadUploads = async () => {
    try {
      const uploads = await fetchMyUploads()
      setList({ kind: 'ready', uploads })
    } catch (err) {
      setList({ kind: 'error', message: messageOf(err) })
    }
  }

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const current = await me()
        if (cancelled) return
        if (!current) {
          setView('anonymous')
          return
        }
        setUser(current)
        setView('signedin')
        try {
          const uploads = await fetchMyUploads()
          if (!cancelled) setList({ kind: 'ready', uploads })
        } catch (err) {
          if (!cancelled) setList({ kind: 'error', message: messageOf(err) })
        }
      } catch (err) {
        if (cancelled) return
        setView('anonymous')
        setAuthError(messageOf(err))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const signIn = async (register: boolean) => {
    setBusy(true)
    setAuthError(null)
    try {
      const next = register ? await registerPasskey() : await loginWithPasskey()
      setUser(next)
      setView('signedin')
      setList({ kind: 'loading' })
      await loadUploads()
    } catch (err) {
      setAuthError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  const onDelete = async (upload: MyUpload) => {
    if (upload.hidden || deletingId !== null) return
    if (
      !window.confirm(
        `Delete your upload for ${upload.problemId}? This cannot be undone.`,
      )
    ) {
      return
    }
    setDeletingId(upload.id)
    setActionError(null)
    setStatus(null)
    try {
      await deleteUserSolution(upload.id)
      setStatus('Upload deleted.')
      await loadUploads()
    } catch (err) {
      setActionError(messageOf(err))
    } finally {
      setDeletingId(null)
    }
  }

  const btnBase = 'btn min-h-11 disabled:cursor-not-allowed disabled:opacity-50'

  if (view === 'loading') {
    return <p class="text-text-dim">Loading uploads…</p>
  }

  if (view === 'anonymous') {
    return (
      <section class="my-6 max-w-2xl" aria-label="Your uploads">
        {authError && (
          <p
            class="mb-4 rounded-md border border-negative/40 bg-negative/10 px-4 py-2 text-sm text-negative"
            role="alert"
          >
            {authError}
          </p>
        )}
        <div class="rounded-md border border-border bg-surface p-6">
          <h2 class="mb-1 font-display text-xl font-semibold text-text">
            Sign in with a passkey
          </h2>
          <p class="mb-4 text-sm text-text-dim">
            Sign in to see and manage all of your uploaded tour solutions.
          </p>
          <div class="flex flex-wrap gap-3">
            <button
              type="button"
              class={`${btnBase} btn--primary`}
              onClick={() => void signIn(true)}
              disabled={busy}
            >
              {busy ? 'Working…' : 'Create a passkey'}
            </button>
            <button
              type="button"
              class={`${btnBase} btn--secondary`}
              onClick={() => void signIn(false)}
              disabled={busy}
            >
              Sign in with passkey
            </button>
          </div>
        </div>
      </section>
    )
  }

  const uploads = list.kind === 'ready' ? list.uploads : []

  return (
    <section class="my-6" aria-label="Your uploads">
      {actionError && (
        <p
          class="mb-4 rounded-md border border-negative/40 bg-negative/10 px-4 py-2 text-sm text-negative"
          role="alert"
        >
          {actionError}
        </p>
      )}
      {status && (
        <p class="mb-4 text-sm text-positive" role="status" aria-live="polite">
          {status}
        </p>
      )}

      {list.kind === 'loading' && (
        <p class="text-sm text-text-dim" aria-busy="true">
          Loading your uploads…
        </p>
      )}

      {list.kind === 'error' && (
        <div role="alert">
          <p class="text-sm text-negative">
            Your uploads could not be loaded ({list.message}).
          </p>
          <button
            type="button"
            class="btn btn--secondary mt-2 min-h-11"
            onClick={() => void loadUploads()}
          >
            Retry
          </button>
        </div>
      )}

      {list.kind === 'ready' && uploads.length === 0 && (
        <p class="text-sm text-text-dim">
          You have not uploaded any tour solutions yet.{' '}
          <a href="/problems/" class="text-accent no-underline hover:underline">
            Browse problems
          </a>
        </p>
      )}

      {list.kind === 'ready' && uploads.length > 0 && (
        <div class="table-scroll mt-4 rounded-md border border-border bg-surface">
          <table class="w-full border-collapse text-sm">
            <caption class="sr-only">
              Your uploaded tour solutions, newest first
            </caption>
            <thead>
              <tr class="border-b border-border">
                <th
                  scope="col"
                  class="px-3 py-2 text-left font-semibold text-text-dim"
                >
                  Problem
                </th>
                <th
                  scope="col"
                  class="px-3 py-2 text-right font-semibold text-text-dim"
                >
                  Tour cost
                </th>
                <th
                  scope="col"
                  class="px-3 py-2 text-left font-semibold text-text-dim"
                >
                  Solver notes
                </th>
                <th
                  scope="col"
                  class="px-3 py-2 text-left font-semibold text-text-dim"
                >
                  Uploaded
                </th>
                <th
                  scope="col"
                  class="px-3 py-2 text-left font-semibold text-text-dim"
                >
                  Status
                </th>
                <th
                  scope="col"
                  class="px-3 py-2 text-right font-semibold text-text-dim"
                >
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {uploads.map((upload) => (
                <tr
                  key={upload.id}
                  class="border-b border-border last:border-b-0"
                  data-upload-id={upload.id}
                >
                  <td class="px-3 py-2">
                    <a
                      href={`/problems/${encodeURIComponent(upload.problemId)}/`}
                      class="font-mono text-accent no-underline hover:underline"
                    >
                      {upload.problemId}
                    </a>
                  </td>
                  <td class="px-3 py-2 text-right font-mono">
                    {upload.tourCost.toFixed(2)}
                  </td>
                  <td class="max-w-md whitespace-pre-wrap break-words px-3 py-2 text-text-dim">
                    {upload.description ?? 'n/a'}
                  </td>
                  <td class="whitespace-nowrap px-3 py-2 font-mono text-xs text-text-dim">
                    {formatDate(upload.createdAt)}
                  </td>
                  <td class="whitespace-nowrap px-3 py-2 text-xs">
                    {upload.hidden ? (
                      <span class="text-text-dim">Hidden</span>
                    ) : (
                      <span class="text-positive">Published</span>
                    )}
                  </td>
                  <td class="px-3 py-2 text-right">
                    {upload.hidden ? (
                      <span class="text-xs text-text-dim">
                        Managed by moderator
                      </span>
                    ) : (
                      <button
                        type="button"
                        class="btn btn--quiet min-h-11 px-2 py-1 text-xs text-negative disabled:opacity-50"
                        onClick={() => void onDelete(upload)}
                        disabled={deletingId !== null || busy}
                        aria-label={`Delete upload for ${upload.problemId}`}
                      >
                        {deletingId === upload.id ? 'Deleting…' : 'Delete'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {user && (
        <p class="mt-4 text-xs text-text-dim">
          Signed in as{' '}
          <a href="/profile/" class="text-accent no-underline hover:underline">
            {user.displayName?.trim() || 'Unnamed'}
          </a>
          . Manage API keys on the{' '}
          <a href="/api-key/" class="text-accent no-underline hover:underline">
            API keys
          </a>{' '}
          page.
        </p>
      )}
    </section>
  )
}
