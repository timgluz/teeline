// Signed-in tour uploads for a problem page, kept deliberately separate from
// the official Published results island and its R2 shard data.

import { Fragment } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'

import {
  loginWithPasskey,
  logout,
  me,
  registerPasskey,
  type User,
} from '../auth/webauthn'
import {
  DASH,
  formatGapPct,
  formatTour,
  type ProblemShard,
} from '../lib/benchmark'
import { loadProblemBenchmarks } from '../lib/problem-benchmarks'
import {
  compareWithPublished,
  deleteUserSolution,
  fetchUserSolutions,
  gapFromOptimum,
  isOptimalTour,
  uploadUserSolution,
  type PublishedComparison,
  type UserSolution,
} from '../lib/user-solutions'

export interface UserSolutionsProps {
  id: string
  optimalCost: number | null
  dev: boolean
}

const MAX_FILE_BYTES = 1024 * 1024
const MAX_REQUEST_BYTES = 2 * 1024 * 1024
const MAX_DESCRIPTION_CODE_POINTS = 500

type ListState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; solutions: UserSolution[] }

type AuthState =
  { kind: 'loading' } | { kind: 'anonymous' } | { kind: 'signedin'; user: User }

type OfficialState =
  { kind: 'loading' } | { kind: 'ready'; shard: ProblemShard | null }

interface SelectedTour {
  name: string
  text: string
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function formatUploadedDate(ms: number): string {
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return DASH
  return date.toISOString().slice(0, 10)
}

function comparisonText(
  comparison: PublishedComparison,
  optimal: boolean,
): string {
  if (!comparison.available) return 'Comparison unavailable'
  let best: string
  if (Math.abs(comparison.differencePct) <= 1e-6) {
    best = 'matches best published median'
  } else if (comparison.differencePct < 0) {
    best = `${Math.abs(comparison.differencePct).toFixed(2)}% below best published median`
  } else {
    best = `${comparison.differencePct.toFixed(2)}% above best published median`
  }
  const counts = `${comparison.beatsOrTies} of ${comparison.total} published configs; ${best}`
  return optimal
    ? `Optimal solution; beats or ties ${counts}`
    : `Beats or ties ${counts}`
}

function comparisonLabel(
  official: OfficialState,
  comparison: PublishedComparison | null,
  optimal: boolean,
): string {
  if (official.kind === 'loading') return 'Checking published results…'
  if (!comparison?.available) return 'Comparison unavailable'
  return comparisonText(comparison, optimal)
}

export default function UserSolutions({
  id,
  optimalCost,
  dev,
}: UserSolutionsProps) {
  const [list, setList] = useState<ListState>({ kind: 'loading' })
  const [auth, setAuth] = useState<AuthState>({ kind: 'loading' })
  const [official, setOfficial] = useState<OfficialState>({ kind: 'loading' })
  const [authError, setAuthError] = useState<string | null>(null)
  const [selected, setSelected] = useState<SelectedTour | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [description, setDescription] = useState('')
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [tableError, setTableError] = useState<string | null>(null)
  const [tableStatus, setTableStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>(
    {},
  )
  const fileInputRef = useRef<HTMLInputElement>(null)
  const fileTokenRef = useRef(0)

  const loadSolutions = async () => {
    try {
      const solutions = await fetchUserSolutions(id)
      setList({ kind: 'ready', solutions })
    } catch (err) {
      setList({ kind: 'error', message: messageOf(err) })
    }
  }

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const solutions = await fetchUserSolutions(id)
        if (!cancelled) setList({ kind: 'ready', solutions })
      } catch (err) {
        if (!cancelled) setList({ kind: 'error', message: messageOf(err) })
      }
    })()
    void (async () => {
      try {
        const user = await me()
        if (cancelled) return
        setAuth(user ? { kind: 'signedin', user } : { kind: 'anonymous' })
      } catch (err) {
        if (cancelled) return
        setAuth({ kind: 'anonymous' })
        setAuthError(messageOf(err))
      }
    })()
    void (async () => {
      try {
        const { result, index } = await loadProblemBenchmarks(id, dev)
        if (cancelled) return
        if (result.kind === 'ok') {
          const listed =
            index === null
              ? null
              : index.problems.some((problem) => problem.id === id)
          setOfficial({
            kind: 'ready',
            shard: listed === false ? null : result.shard,
          })
        } else {
          setOfficial({ kind: 'ready', shard: null })
        }
      } catch {
        if (!cancelled) setOfficial({ kind: 'ready', shard: null })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id, dev])

  const refreshAfterAuthChange = async (next: AuthState) => {
    setAuth(next)
    setAuthError(null)
    setFileError(null)
    setSubmitError(null)
    setStatus(null)
    await loadSolutions()
  }

  const onRegister = async () => {
    setBusy(true)
    setAuthError(null)
    try {
      const user = await registerPasskey()
      await refreshAfterAuthChange({ kind: 'signedin', user })
    } catch (err) {
      setAuthError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  const onLogin = async () => {
    setBusy(true)
    setAuthError(null)
    try {
      const user = await loginWithPasskey()
      await refreshAfterAuthChange({ kind: 'signedin', user })
    } catch (err) {
      setAuthError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  const onLogout = async () => {
    setBusy(true)
    setAuthError(null)
    try {
      await logout()
      setSelected(null)
      setDescription('')
      await refreshAfterAuthChange({ kind: 'anonymous' })
    } catch (err) {
      setAuthError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  const clearSelection = () => {
    fileTokenRef.current += 1
    setSelected(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const onFileChange = async (event: Event) => {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    const token = ++fileTokenRef.current
    setFileError(null)
    setSubmitError(null)
    setStatus(null)
    if (!file) {
      setSelected(null)
      return
    }
    if (!file.name.toLowerCase().endsWith('.tour')) {
      setSelected(null)
      setFileError('Choose a .tour file.')
      input.value = ''
      return
    }
    if (file.size === 0) {
      setSelected(null)
      setFileError('The tour file is empty.')
      input.value = ''
      return
    }
    if (file.size > MAX_FILE_BYTES) {
      setSelected(null)
      setFileError('Tour files must be 1 MiB or smaller.')
      input.value = ''
      return
    }
    try {
      const text = await file.text()
      if (token !== fileTokenRef.current) return
      if (!text.trim()) {
        setSelected(null)
        setFileError('The tour file is empty.')
        return
      }
      setSelected({ name: file.name, text })
    } catch (err) {
      if (token !== fileTokenRef.current) return
      setSelected(null)
      setFileError(`Could not read the tour file (${messageOf(err)}).`)
    }
  }

  const onSubmit = async (event: Event) => {
    event.preventDefault()
    if (!selected || busy) return
    if (Array.from(description.trim()).length > MAX_DESCRIPTION_CODE_POINTS) {
      setSubmitError(
        `Description must be at most ${MAX_DESCRIPTION_CODE_POINTS} characters.`,
      )
      return
    }
    const payload = {
      problemId: id,
      fileName: selected.name,
      tour: selected.text,
      ...(description.trim() ? { description } : {}),
    }
    if (
      new TextEncoder().encode(JSON.stringify(payload)).length >
      MAX_REQUEST_BYTES
    ) {
      setSubmitError('Upload payload is too large.')
      return
    }
    setBusy(true)
    setSubmitError(null)
    setStatus(null)
    try {
      await uploadUserSolution(payload)
      clearSelection()
      setDescription('')
      setStatus('Solution published.')
      await loadSolutions()
    } catch (err) {
      setSubmitError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  const onDelete = async (solution: UserSolution) => {
    if (deletingId !== null) return
    if (
      !window.confirm(
        `Delete the solution by ${solution.uploader}? This cannot be undone.`,
      )
    ) {
      return
    }
    setDeletingId(solution.id)
    setTableError(null)
    setTableStatus(null)
    try {
      await deleteUserSolution(solution.id)
      setTableStatus('Solution deleted.')
      await loadSolutions()
    } catch (err) {
      setTableError(messageOf(err))
    } finally {
      setDeletingId(null)
    }
  }

  const solutions = list.kind === 'ready' ? list.solutions : []
  const showActions = solutions.some((solution) => solution.mine)
  const descriptionLength = Array.from(description).length
  const columnCount = showActions ? 8 : 7

  const toggleNotes = (id: string) => {
    setExpandedNotes((current) => ({ ...current, [id]: !current[id] }))
  }

  return (
    <section
      id="user-solutions"
      class="mt-10"
      aria-labelledby="user-solutions-heading"
    >
      <h2
        id="user-solutions-heading"
        class="text-lg font-semibold tracking-tight lg:text-xl"
      >
        User solutions
      </h2>
      <p class="mt-2 max-w-3xl text-sm text-text-dim">
        Tours uploaded by visitors for this instance. These are not part of
        Teeline's published benchmark results.
      </p>
      <p class="mt-1 max-w-3xl font-mono text-xs text-text-dim">
        Comparison uses tour quality against published median tour costs only;
        uploads carry no wall-clock time or family budget.
      </p>

      {auth.kind === 'anonymous' && (
        <div class="mt-4 rounded-md border border-border bg-surface p-4">
          <h3 class="font-display text-lg font-semibold text-text">
            Sign in to upload a solution
          </h3>
          <p class="mt-1 text-sm text-text-dim">
            Use a passkey to publish a tour and keep control of your uploads. No
            password is needed.
          </p>
          {authError && (
            <p class="mt-3 text-sm text-negative" role="alert">
              {authError}
            </p>
          )}
          <div class="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              class="btn btn--primary min-h-11 disabled:cursor-not-allowed disabled:opacity-50"
              onClick={onRegister}
              disabled={busy}
            >
              {busy ? 'Working…' : 'Create a passkey'}
            </button>
            <button
              type="button"
              class="btn btn--secondary min-h-11 disabled:cursor-not-allowed disabled:opacity-50"
              onClick={onLogin}
              disabled={busy}
            >
              Sign in with passkey
            </button>
          </div>
        </div>
      )}

      {auth.kind === 'loading' && (
        <p class="mt-4 text-sm text-text-dim">Checking sign-in…</p>
      )}

      {auth.kind === 'signedin' && (
        <form
          class="mt-4 rounded-md border border-border bg-surface p-4"
          onSubmit={onSubmit}
          aria-label="Upload a tour solution"
        >
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 class="font-display text-lg font-semibold text-text">
                Upload a tour
              </h3>
              <p class="mt-1 text-sm text-text-dim">
                Signed in as{' '}
                <a
                  href="/profile/"
                  class="font-mono text-accent no-underline hover:underline"
                >
                  {auth.user.displayName?.trim() || 'Unnamed'}
                </a>
              </p>
            </div>
            <button
              type="button"
              class="btn btn--secondary min-h-11 px-3 py-1 text-sm text-text-dim disabled:opacity-50"
              onClick={onLogout}
              disabled={busy}
            >
              Sign out
            </button>
          </div>

          <div class="mt-4 grid gap-4 md:grid-cols-2">
            <label class="block text-sm">
              <span class="font-semibold text-text">Tour file (.tour)</span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".tour"
                aria-label="Tour file (.tour)"
                class="mt-2 block w-full cursor-pointer rounded-md border border-border bg-canvas px-3 py-2 font-mono text-xs text-text file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-surface-2 file:px-3 file:py-1 file:font-sans file:text-xs file:text-text"
                onChange={onFileChange}
                disabled={busy}
              />
              <span class="mt-1 block text-xs text-text-dim">
                TSPLIB tour file, up to 1 MiB.
                {selected ? ` Selected: ${selected.name}` : ''}
              </span>
            </label>

            <label class="block text-sm">
              <span class="flex items-center justify-between gap-2 font-semibold text-text">
                <span>Solver notes (optional)</span>
                <span class="font-mono text-xs font-normal text-text-dim">
                  {descriptionLength}/{MAX_DESCRIPTION_CODE_POINTS}
                </span>
              </span>
              <textarea
                class="mt-2 block min-h-24 w-full rounded-md border border-border bg-canvas px-3 py-2 text-sm text-text"
                rows={3}
                maxLength={MAX_DESCRIPTION_CODE_POINTS}
                placeholder="Solver name, algorithm, settings, or anything else about the tour"
                aria-label="Solver notes (optional)"
                value={description}
                onInput={(event) =>
                  setDescription(
                    (event.currentTarget as HTMLTextAreaElement).value,
                  )
                }
                disabled={busy}
              />
            </label>
          </div>

          {fileError && (
            <p class="mt-3 text-sm text-negative" role="alert">
              {fileError}
            </p>
          )}
          {submitError && (
            <p class="mt-3 text-sm text-negative" role="alert">
              {submitError}
            </p>
          )}
          {status && (
            <p
              class="mt-3 text-sm text-positive"
              role="status"
              aria-live="polite"
            >
              {status}
            </p>
          )}

          <div class="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              class="btn btn--primary min-h-11 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={busy || !selected || fileError !== null}
            >
              {busy ? 'Uploading…' : 'Publish solution'}
            </button>
            {selected && (
              <button
                type="button"
                class="btn btn--secondary min-h-11 disabled:opacity-50"
                onClick={clearSelection}
                disabled={busy}
              >
                Clear file
              </button>
            )}
          </div>
        </form>
      )}

      {tableError && (
        <p class="mt-4 text-sm text-negative" role="alert">
          {tableError}
        </p>
      )}
      {tableStatus && (
        <p class="mt-4 text-sm text-positive" role="status" aria-live="polite">
          {tableStatus}
        </p>
      )}

      {list.kind === 'loading' && (
        <p class="mt-4 text-sm text-text-dim" aria-busy="true">
          Loading user solutions…
        </p>
      )}

      {list.kind === 'error' && (
        <div class="mt-4" role="alert">
          <p class="text-sm text-negative">
            The user solutions could not be loaded ({list.message}).
          </p>
          <button
            type="button"
            class="btn btn--secondary mt-2 min-h-11"
            onClick={() => void loadSolutions()}
          >
            Retry
          </button>
        </div>
      )}

      {list.kind === 'ready' && solutions.length === 0 && (
        <p class="mt-4 text-sm text-text-dim">No user solutions yet.</p>
      )}

      {list.kind === 'ready' && solutions.length > 0 && (
        <div class="table-scroll mt-4 rounded-md border border-border bg-surface">
          <table class="w-full border-collapse text-sm">
            <caption class="sr-only">
              User-uploaded solutions for this instance, ranked by tour cost
              among uploads only
            </caption>
            <thead>
              <tr class="border-b border-border">
                <th
                  scope="col"
                  class="px-3 py-2 text-right font-semibold text-text-dim"
                >
                  #
                </th>
                <th
                  scope="col"
                  class="px-3 py-2 text-left font-semibold text-text-dim"
                >
                  Uploader
                </th>
                <th
                  scope="col"
                  class="px-3 py-2 text-right font-semibold text-text-dim"
                >
                  Tour cost
                </th>
                <th
                  scope="col"
                  class="px-3 py-2 text-right font-semibold text-text-dim"
                >
                  Gap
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
                  Compared with published results
                </th>
                <th
                  scope="col"
                  class="px-3 py-2 text-left font-semibold text-text-dim"
                >
                  Uploaded
                </th>
                {showActions && (
                  <th
                    scope="col"
                    class="px-3 py-2 text-right font-semibold text-text-dim"
                  >
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {solutions.map((solution, index) => {
                const gap = gapFromOptimum(solution.tourCost, optimalCost)
                const optimal = isOptimalTour(solution.tourCost, optimalCost)
                const comparison =
                  official.kind === 'loading'
                    ? null
                    : compareWithPublished(solution.tourCost, official.shard)
                const comparisonDisplay = comparisonLabel(
                  official,
                  comparison,
                  optimal,
                )
                const notesId = `solution-notes-${solution.id}`
                const notesOpen = expandedNotes[solution.id] === true
                return (
                  <Fragment key={solution.id}>
                    <tr
                      class="border-b border-border last:border-b-0"
                      data-solution-id={solution.id}
                      data-optimal={optimal ? 'true' : undefined}
                    >
                      <td class="px-3 py-2 text-right font-mono">
                        {index + 1}
                      </td>
                      <td class="px-3 py-2">
                        {solution.mine ? (
                          <a
                            href="/profile/"
                            class="text-accent no-underline hover:underline"
                          >
                            {solution.uploader}
                          </a>
                        ) : (
                          solution.uploader
                        )}
                      </td>
                      <td class="px-3 py-2 text-right font-mono">
                        {formatTour(solution.tourCost)}
                      </td>
                      <td
                        class={`px-3 py-2 text-right font-mono ${
                          optimal ? 'text-positive' : ''
                        }`}
                      >
                        {optimal ? 'Optimal' : formatGapPct(gap)}
                      </td>
                      <td class="px-3 py-2 text-left">
                        {solution.description ? (
                          <button
                            type="button"
                            class="btn btn--secondary min-h-11 px-3 py-1 text-xs"
                            aria-expanded={notesOpen}
                            aria-controls={notesId}
                            onClick={() => toggleNotes(solution.id)}
                          >
                            {notesOpen ? 'Hide notes' : 'Show notes'}
                          </button>
                        ) : (
                          <span class="text-text-dim">{DASH}</span>
                        )}
                      </td>
                      <td
                        class="max-w-md px-3 py-2 text-xs text-text-dim"
                        data-comparison={
                          comparison?.available ? 'available' : 'unavailable'
                        }
                      >
                        {comparisonDisplay}
                      </td>
                      <td class="whitespace-nowrap px-3 py-2 font-mono text-xs text-text-dim">
                        {formatUploadedDate(solution.createdAt)}
                      </td>
                      {showActions && (
                        <td class="px-3 py-2 text-right">
                          {solution.mine ? (
                            <button
                              type="button"
                              class="btn btn--quiet min-h-11 px-2 py-1 text-xs text-negative disabled:opacity-50"
                              onClick={() => void onDelete(solution)}
                              disabled={deletingId !== null || busy}
                              aria-label={`Delete solution by ${solution.uploader}`}
                            >
                              {deletingId === solution.id
                                ? 'Deleting…'
                                : 'Delete'}
                            </button>
                          ) : null}
                        </td>
                      )}
                    </tr>
                    {notesOpen && solution.description && (
                      <tr
                        id={notesId}
                        class="border-b border-border bg-canvas last:border-b-0"
                        data-description-row="true"
                      >
                        <td
                          colSpan={columnCount}
                          class="px-3 py-3 text-sm text-text-dim"
                        >
                          <p class="whitespace-pre-wrap break-words">
                            {solution.description}
                          </p>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
