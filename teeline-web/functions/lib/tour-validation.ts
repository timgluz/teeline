// Calls teeline-api's internal /internal/tour-validation route so tour parsing
// and distance semantics stay in the root Rust crate. No TSPLIB or distance
// logic is duplicated here; this adapter only authenticates and parses the
// response strictly.

import type { Env } from './env'

export const DEFAULT_TOUR_VALIDATION_URL = 'https://api.tspsolver.com'
const DEFAULT_TIMEOUT_MS = 12_000

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export interface TourValidationInput {
  problemId: string
  expectedCities: number
  tour: string
}

export interface ValidatedTour {
  tourCost: number
  dimension: number
  tour: number[]
}

export type TourValidationOutcome =
  | { kind: 'ok'; result: ValidatedTour }
  | { kind: 'invalid'; message: string }
  | { kind: 'unavailable'; message: string }

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function parseValidated(
  raw: unknown,
  expectedCities: number,
): ValidatedTour | null {
  const obj = asRecord(raw)
  if (!obj) return null
  const tourCost = obj.tour_cost
  const dimension = obj.dimension
  const tour = obj.tour
  if (
    typeof tourCost !== 'number' ||
    !Number.isFinite(tourCost) ||
    tourCost <= 0
  ) {
    return null
  }
  if (
    typeof dimension !== 'number' ||
    !Number.isInteger(dimension) ||
    dimension !== expectedCities
  ) {
    return null
  }
  if (!Array.isArray(tour) || tour.length !== expectedCities) return null
  const seen = new Set<number>()
  for (const id of tour) {
    if (
      typeof id !== 'number' ||
      !Number.isInteger(id) ||
      id < 1 ||
      id > dimension ||
      seen.has(id)
    ) {
      return null
    }
    seen.add(id)
  }
  return { tourCost, dimension, tour: tour as number[] }
}

function validationUrl(env: Env): string {
  const raw = env.TOUR_VALIDATION_URL?.trim()
  const base = raw && raw.length > 0 ? raw : DEFAULT_TOUR_VALIDATION_URL
  return `${base.replace(/\/+$/, '')}/internal/tour-validation`
}

export async function validateTour(
  input: TourValidationInput,
  env: Env,
  fetchImpl: FetchLike = fetch,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<TourValidationOutcome> {
  const secret = env.AUTH_SERVICE_SECRET?.trim()
  if (!secret) {
    console.error('[tour-validation] AUTH_SERVICE_SECRET is not configured')
    return {
      kind: 'unavailable',
      message: 'Tour validation is not configured',
    }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(validationUrl(env), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Auth-Secret': secret,
      },
      body: JSON.stringify({
        problem_id: input.problemId,
        expected_cities: input.expectedCities,
        tour: input.tour,
      }),
      signal: controller.signal,
    })

    if (response.status === 400) {
      let message = 'The tour file is invalid.'
      try {
        const body = asRecord(await response.json())
        if (typeof body?.error === 'string' && body.error.trim()) {
          message = body.error.trim()
        }
      } catch {
        /* keep the generic validation message */
      }
      return { kind: 'invalid', message }
    }
    if (!response.ok) {
      console.error(
        `[tour-validation] validation service returned HTTP ${response.status}`,
      )
      return {
        kind: 'unavailable',
        message: 'Tour validation is unavailable. Try again.',
      }
    }

    let raw: unknown
    try {
      raw = await response.json()
    } catch {
      console.error('[tour-validation] validation response was not JSON')
      return {
        kind: 'unavailable',
        message: 'Tour validation returned an unusable response.',
      }
    }
    const parsed = parseValidated(raw, input.expectedCities)
    if (!parsed) {
      console.error('[tour-validation] validation response failed shape check')
      return {
        kind: 'unavailable',
        message: 'Tour validation returned an unusable response.',
      }
    }
    return { kind: 'ok', result: parsed }
  } catch (err) {
    console.error(
      '[tour-validation] request failed:',
      err instanceof Error ? err.message : String(err),
    )
    return {
      kind: 'unavailable',
      message: 'Tour validation is unavailable. Try again.',
    }
  } finally {
    clearTimeout(timer)
  }
}
