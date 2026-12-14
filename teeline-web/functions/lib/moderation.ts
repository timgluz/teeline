// Reusable Workers AI Clef moderation service.
//
// Upload handlers and future user-generated-text surfaces depend on the
// ContentModerator interface, not on Clef payload details. Policies are keyed
// by content kind so a new surface adds a policy without reimplementing the
// model call, answer validation, threshold, or privacy-safe logging.

export const CLEF_MODEL = '@cf/cloudflare/clef'
export const CLEF_MODEL_SELECTOR = 'clef'
export const DEFAULT_SPAM_THRESHOLD = 0.5

export interface ModerationPolicy {
  instructions: string
  questionId?: string
}

export type ModerationPolicies = Record<string, ModerationPolicy>

export const DEFAULT_MODERATION_POLICIES: ModerationPolicies = {
  solver_description: {
    instructions:
      'Is this visitor description spam: unsolicited advertising, link farming, scams, repetitive or irrelevant promotional text, or content unrelated to describing a TSP solver or its TSP tour? Solver names, algorithms, settings, results, and relevant project links are not spam.',
  },
  display_name: {
    instructions:
      'Is this public display name spam or abusive: unsolicited advertising, link farming, URLs or contact details used for promotion, scams, profanity, harassment, or unrelated promotional text? Normal personal names, nicknames, and harmless humorous names are not spam.',
  },
}

export interface ModerationInput {
  kind: string
  text: string
  context?: Record<string, string | number | null | undefined>
}

export type ModerationOutcome =
  | { outcome: 'allowed'; spamProbability: number }
  | { outcome: 'rejected'; reason: 'spam'; spamProbability: number }
  | {
      outcome: 'unavailable'
      reason: 'not_configured' | 'unknown_policy' | 'error' | 'invalid_response'
    }

export interface ContentModerator {
  moderate(input: ModerationInput): Promise<ModerationOutcome>
}

/** The slice of the Workers AI binding this service needs. */
export interface AiRunner {
  run(model: string, inputs: Record<string, unknown>): Promise<unknown>
}

export interface ClefModeratorOptions {
  ai?: AiRunner
  policies?: ModerationPolicies
  threshold?: number
  log?: (line: string, value: Record<string, unknown>) => void
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

export class ClefModerator implements ContentModerator {
  private readonly ai: AiRunner | undefined
  private readonly policies: ModerationPolicies
  private readonly threshold: number
  private readonly log: (line: string, value: Record<string, unknown>) => void

  constructor(options: ClefModeratorOptions = {}) {
    this.ai = options.ai
    this.policies = options.policies ?? DEFAULT_MODERATION_POLICIES
    this.threshold = options.threshold ?? DEFAULT_SPAM_THRESHOLD
    this.log =
      options.log ??
      ((line, value) => {
        console.log(line, JSON.stringify(value))
      })
  }

  private record(
    input: ModerationInput,
    outcome: ModerationOutcome,
  ): ModerationOutcome {
    const entry: Record<string, unknown> = {
      kind: input.kind,
      outcome: outcome.outcome,
    }
    if (outcome.outcome === 'unavailable') entry.reason = outcome.reason
    else entry.spamProbability = outcome.spamProbability
    this.log('[moderation]', entry)
    return outcome
  }

  async moderate(input: ModerationInput): Promise<ModerationOutcome> {
    const policy = this.policies[input.kind]
    if (!policy) {
      return this.record(input, {
        outcome: 'unavailable',
        reason: 'unknown_policy',
      })
    }
    if (!this.ai) {
      return this.record(input, {
        outcome: 'unavailable',
        reason: 'not_configured',
      })
    }

    const questionId = policy.questionId ?? 'spam'
    let raw: unknown
    try {
      raw = await this.ai.run(CLEF_MODEL, {
        model: CLEF_MODEL_SELECTOR,
        state: {
          kind: input.kind,
          ...(input.context ? { context: input.context } : {}),
          text: input.text,
        },
        questions: {
          [questionId]: {
            type: 'noul',
            instructions: policy.instructions,
          },
        },
      })
    } catch (err) {
      console.error(
        '[moderation] Clef call failed:',
        err instanceof Error ? err.name : 'unknown error',
      )
      return this.record(input, { outcome: 'unavailable', reason: 'error' })
    }

    const response = asRecord(raw)
    const answers = asRecord(response?.answers)
    const answer = asRecord(answers?.[questionId])
    const probability = answer?.noul
    if (
      answer?.type !== 'noul' ||
      typeof probability !== 'number' ||
      !Number.isFinite(probability) ||
      probability < 0 ||
      probability > 1
    ) {
      return this.record(input, {
        outcome: 'unavailable',
        reason: 'invalid_response',
      })
    }

    if (probability >= this.threshold) {
      return this.record(input, {
        outcome: 'rejected',
        reason: 'spam',
        spamProbability: probability,
      })
    }
    return this.record(input, {
      outcome: 'allowed',
      spamProbability: probability,
    })
  }
}

export function createModerator(env: { AI?: AiRunner }): ContentModerator {
  return new ClefModerator({ ai: env.AI })
}
