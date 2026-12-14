import { describe, expect, it } from 'vitest'

import { effectiveDisplayName, nicknameForId } from './nicknames'

describe('nicknames', () => {
  it('derives a stable funny two-word nickname from an account id', () => {
    const first = nicknameForId('user-123')
    expect(first).toBe(nicknameForId('user-123'))
    expect(first).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/)
  })

  it('varies across account ids', () => {
    const names = new Set(
      Array.from({ length: 20 }, (_, index) => nicknameForId(`user-${index}`)),
    )
    expect(names.size).toBeGreaterThan(1)
  })

  it('prefers a stored display name and falls back to the generated nickname', () => {
    expect(effectiveDisplayName({ id: 'u1', display_name: '  Ada  ' })).toBe(
      'Ada',
    )
    expect(effectiveDisplayName({ id: 'u1', display_name: null })).toBe(
      nicknameForId('u1'),
    )
    expect(effectiveDisplayName({ id: 'u1', display_name: '   ' })).toBe(
      nicknameForId('u1'),
    )
  })
})
