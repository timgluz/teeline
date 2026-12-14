import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  CLEF_MODEL,
  CLEF_MODEL_SELECTOR,
  ClefModerator,
  type AiRunner,
} from './moderation'

const SECRET_TEXT = 'Link farm secret phrase that must never reach logs'

function answer(probability: unknown): AiRunner {
  return {
    run: vi.fn(async () => ({
      model: 'clef',
      answers: {
        spam: { type: 'noul', noul: probability },
      },
      usage: { input_tokens: 12, output_tokens: 0 },
    })),
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ClefModerator', () => {
  it('allows a legitimate description below the threshold and sends the expected Clef request', async () => {
    const ai = answer(0.1)
    const logs: Record<string, unknown>[] = []
    const moderator = new ClefModerator({
      ai,
      log: (_line, value) => logs.push(value),
    })

    const result = await moderator.moderate({
      kind: 'solver_description',
      text: '2-opt with NN seed, 52 cities, 12 ms',
      context: { problemId: 'berlin52' },
    })

    expect(result).toEqual({ outcome: 'allowed', spamProbability: 0.1 })
    expect(ai.run).toHaveBeenCalledWith(CLEF_MODEL, {
      model: CLEF_MODEL_SELECTOR,
      state: {
        kind: 'solver_description',
        context: { problemId: 'berlin52' },
        text: '2-opt with NN seed, 52 cities, 12 ms',
      },
      questions: {
        spam: {
          type: 'noul',
          instructions: expect.stringContaining('TSP solver'),
        },
      },
    })
    expect(logs).toEqual([
      { kind: 'solver_description', outcome: 'allowed', spamProbability: 0.1 },
    ])
  })

  it('screens display names with the default display_name policy', async () => {
    const ai = answer(0.2)
    const moderator = new ClefModerator({ ai, log: () => {} })

    const result = await moderator.moderate({
      kind: 'display_name',
      text: 'Fuzzy Llama',
    })

    expect(result).toEqual({ outcome: 'allowed', spamProbability: 0.2 })
    expect(ai.run).toHaveBeenCalledWith(CLEF_MODEL, {
      model: CLEF_MODEL_SELECTOR,
      state: { kind: 'display_name', text: 'Fuzzy Llama' },
      questions: {
        spam: {
          type: 'noul',
          instructions: expect.stringContaining('display name'),
        },
      },
    })
  })

  it('rejects at the exact threshold boundary and above', async () => {
    for (const [probability, expected] of [
      [0.499, 'allowed'],
      [0.5, 'rejected'],
      [0.9, 'rejected'],
    ] as const) {
      const moderator = new ClefModerator({
        ai: answer(probability),
        log: () => {},
      })
      const result = await moderator.moderate({
        kind: 'solver_description',
        text: 'solver notes',
      })
      expect(result.outcome).toBe(expected)
      if (result.outcome === 'rejected') {
        expect(result.reason).toBe('spam')
        expect(result.spamProbability).toBe(probability)
      }
    }
  })

  it('returns unavailable when the AI binding is missing', async () => {
    const moderator = new ClefModerator({ log: () => {} })
    expect(
      await moderator.moderate({
        kind: 'solver_description',
        text: 'notes',
      }),
    ).toEqual({ outcome: 'unavailable', reason: 'not_configured' })
  })

  it('fails closed on thrown errors and malformed answers', async () => {
    const thrown: AiRunner = {
      run: vi.fn(async () => {
        throw new Error('upstream unavailable')
      }),
    }
    const throwing = new ClefModerator({ ai: thrown, log: () => {} })
    expect(
      await throwing.moderate({
        kind: 'solver_description',
        text: 'notes',
      }),
    ).toEqual({ outcome: 'unavailable', reason: 'error' })

    for (const raw of [
      null,
      {},
      { answers: {} },
      { answers: { spam: { type: 'choice' } } },
      { answers: { spam: { type: 'noul', noul: -0.1 } } },
      { answers: { spam: { type: 'noul', noul: 1.1 } } },
      { answers: { spam: { type: 'noul', noul: Number.NaN } } },
    ]) {
      const malformed: AiRunner = {
        run: vi.fn(async () => raw),
      }
      const moderator = new ClefModerator({ ai: malformed, log: () => {} })
      expect(
        await moderator.moderate({
          kind: 'solver_description',
          text: 'notes',
        }),
      ).toEqual({ outcome: 'unavailable', reason: 'invalid_response' })
    }
  })

  it('never logs description text', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const moderator = new ClefModerator({ ai: answer(0.9) })
    await moderator.moderate({
      kind: 'solver_description',
      text: SECRET_TEXT,
    })

    const logged = [
      ...spy.mock.calls.flat(),
      ...errorSpy.mock.calls.flat(),
    ].map((part) => String(part))
    expect(logged.join(' ')).not.toContain(SECRET_TEXT)
  })

  it('supports a second content policy without changing the Clef plumbing', async () => {
    const ai: AiRunner = {
      run: vi.fn(async () => ({
        model: 'clef',
        answers: { abuse: { type: 'noul', noul: 0.05 } },
      })),
    }
    const moderator = new ClefModerator({
      ai,
      log: () => {},
      policies: {
        solver_description: {
          instructions: 'description policy',
        },
        custom_comment: {
          questionId: 'abuse',
          instructions: 'Is this comment abusive or spam?',
        },
      },
    })

    const result = await moderator.moderate({
      kind: 'custom_comment',
      text: 'great tour',
    })
    expect(result.outcome).toBe('allowed')
    expect(ai.run).toHaveBeenCalledWith(CLEF_MODEL, {
      model: CLEF_MODEL_SELECTOR,
      state: { kind: 'custom_comment', text: 'great tour' },
      questions: {
        abuse: {
          type: 'noul',
          instructions: 'Is this comment abusive or spam?',
        },
      },
    })
  })

  it('returns unavailable for an unknown content policy', async () => {
    const moderator = new ClefModerator({ ai: answer(0), log: () => {} })
    expect(
      await moderator.moderate({ kind: 'unknown_kind', text: 'x' }),
    ).toEqual({ outcome: 'unavailable', reason: 'unknown_policy' })
  })
})
