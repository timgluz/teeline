// Pure client read/compare layer for user-uploaded solutions.
//
// The official benchmark read layer in benchmark.ts stays the source of truth
// for published results; this module only parses the separate user-solutions
// API and derives display-only comparisons.

import { apiFetch } from '../auth/api'
import { leaderboardRows, type ProblemShard } from './benchmark'

export interface UserSolution {
  id: string
  uploader: string
  description: string | null
  tourCost: number
  createdAt: number
  mine: boolean
}

export interface UploadUserSolutionInput {
  problemId: string
  fileName: string
  tour: string
  description?: string
}

export interface CreatedUserSolution {
  id: string
  tourCost: number
  createdAt: number
}

export interface MyUpload {
  id: string
  problemId: string
  tourCost: number
  description: string | null
  createdAt: number
  hidden: boolean
}

export type FetchLike = (
  url: string,
  init?: RequestInit,
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

export type PublishedComparison =
  | {
      available: true
      beats: number
      ties: number
      beatsOrTies: number
      total: number
      bestTourCost: number
      differencePct: number
    }
  | { available: false }

function asRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${what} is not an object`)
  }
  return value as Record<string, unknown>
}

function asNonEmptyString(value: unknown, what: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${what} is not a non-empty string`)
  }
  return value
}

function asFiniteNumber(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${what} is not a finite number`)
  }
  return value
}

export function parseUserSolutions(raw: unknown): UserSolution[] {
  const obj = asRecord(raw, 'user solutions response')
  if (!Array.isArray(obj.solutions)) {
    throw new Error('solutions is not an array')
  }
  return obj.solutions.map((value, index) => {
    const entry = asRecord(value, `solutions[${index}]`)
    const description = entry.description
    if (
      description !== null &&
      description !== undefined &&
      typeof description !== 'string'
    ) {
      throw new Error(`solutions[${index}].description is not a string or null`)
    }
    const tourCost = asFiniteNumber(
      entry.tourCost,
      `solutions[${index}].tourCost`,
    )
    const createdAt = asFiniteNumber(
      entry.createdAt,
      `solutions[${index}].createdAt`,
    )
    if (tourCost <= 0) {
      throw new Error(`solutions[${index}].tourCost is not positive`)
    }
    if (typeof entry.mine !== 'boolean') {
      throw new Error(`solutions[${index}].mine is not a boolean`)
    }
    return {
      id: asNonEmptyString(entry.id, `solutions[${index}].id`),
      uploader: asNonEmptyString(
        entry.uploader,
        `solutions[${index}].uploader`,
      ),
      description:
        typeof description === 'string' && description.length > 0
          ? description
          : null,
      tourCost,
      createdAt,
      mine: entry.mine,
    }
  })
}

export async function fetchUserSolutions(
  problemId: string,
  fetchImpl: FetchLike = fetch,
): Promise<UserSolution[]> {
  const url = `/api/solutions?problemId=${encodeURIComponent(problemId)}`
  let response
  try {
    response = await fetchImpl(url, {
      cache: 'no-store',
      credentials: 'same-origin',
    })
  } catch (err) {
    throw new Error(
      err instanceof Error ? err.message : 'Could not load user solutions',
    )
  }
  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const body = asRecord(await response.json(), 'error body')
      if (typeof body.error === 'string' && body.error) message = body.error
    } catch {
      /* keep the status message */
    }
    throw new Error(message)
  }
  return parseUserSolutions(await response.json())
}

export function parseMyUploads(raw: unknown): MyUpload[] {
  const obj = asRecord(raw, 'uploads response')
  if (!Array.isArray(obj.uploads)) {
    throw new Error('uploads is not an array')
  }
  return obj.uploads.map((value, index) => {
    const entry = asRecord(value, `uploads[${index}]`)
    const description = entry.description
    if (
      description !== null &&
      description !== undefined &&
      typeof description !== 'string'
    ) {
      throw new Error(`uploads[${index}].description is not a string or null`)
    }
    const tourCost = asFiniteNumber(
      entry.tourCost,
      `uploads[${index}].tourCost`,
    )
    const createdAt = asFiniteNumber(
      entry.createdAt,
      `uploads[${index}].createdAt`,
    )
    if (tourCost <= 0) {
      throw new Error(`uploads[${index}].tourCost is not positive`)
    }
    if (typeof entry.hidden !== 'boolean') {
      throw new Error(`uploads[${index}].hidden is not a boolean`)
    }
    return {
      id: asNonEmptyString(entry.id, `uploads[${index}].id`),
      problemId: asNonEmptyString(
        entry.problemId,
        `uploads[${index}].problemId`,
      ),
      tourCost,
      description:
        typeof description === 'string' && description.length > 0
          ? description
          : null,
      createdAt,
      hidden: entry.hidden,
    }
  })
}

export async function fetchMyUploads(): Promise<MyUpload[]> {
  const response = await apiFetch<unknown>('/api/uploads')
  return parseMyUploads(response)
}

export async function uploadUserSolution(
  input: UploadUserSolutionInput,
): Promise<CreatedUserSolution> {
  const body: Record<string, unknown> = {
    problemId: input.problemId,
    fileName: input.fileName,
    tour: input.tour,
  }
  if (input.description && input.description.trim()) {
    body.description = input.description
  }
  return apiFetch<CreatedUserSolution>('/api/solutions', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function deleteUserSolution(id: string): Promise<void> {
  await apiFetch<void>(`/api/solutions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function gapFromOptimum(
  tourCost: number,
  optimalCost: number | null,
): number | null {
  if (
    optimalCost === null ||
    !Number.isFinite(optimalCost) ||
    optimalCost <= 0
  ) {
    return null
  }
  return ((tourCost - optimalCost) / optimalCost) * 100
}

export function isOptimalTour(
  tourCost: number,
  optimalCost: number | null,
): boolean {
  if (
    optimalCost === null ||
    !Number.isFinite(optimalCost) ||
    optimalCost <= 0 ||
    !Number.isFinite(tourCost)
  ) {
    return false
  }
  return withinTieTolerance(tourCost, optimalCost)
}

function withinTieTolerance(a: number, b: number): boolean {
  const scale = Math.max(Math.abs(a), Math.abs(b), 1)
  return Math.abs(a - b) <= 1e-6 * scale
}

export function compareWithPublished(
  uploadCost: number,
  shard: ProblemShard | null,
): PublishedComparison {
  if (!shard || !Number.isFinite(uploadCost) || uploadCost <= 0) {
    return { available: false }
  }
  const rows = leaderboardRows(shard).filter(
    (row): row is typeof row & { tour: NonNullable<typeof row.tour> } =>
      row.rank !== null &&
      row.tour !== null &&
      Number.isFinite(row.tour.median) &&
      row.tour.median > 0,
  )
  if (rows.length === 0) return { available: false }

  let beats = 0
  let ties = 0
  let bestTourCost = Infinity
  for (const row of rows) {
    const rowCost = row.tour.median
    if (withinTieTolerance(uploadCost, rowCost)) ties += 1
    else if (uploadCost < rowCost) beats += 1
    if (rowCost < bestTourCost) bestTourCost = rowCost
  }
  return {
    available: true,
    beats,
    ties,
    beatsOrTies: beats + ties,
    total: rows.length,
    bestTourCost,
    differencePct: ((uploadCost - bestTourCost) / bestTourCost) * 100,
  }
}
