import { describe, it, expect } from 'vitest'
import { mostRecentTimestamp } from '@/lib/contacts'

describe('mostRecentTimestamp', () => {
  it('devolve o mais recente entre os timestamps válidos', () => {
    expect(mostRecentTimestamp(['2026-09-01T10:00:00Z', '2026-09-02T10:00:00Z'])).toBe('2026-09-02T10:00:00Z')
  })

  it('ignora null/undefined', () => {
    expect(mostRecentTimestamp([null, '2026-09-01T10:00:00Z', undefined])).toBe('2026-09-01T10:00:00Z')
  })

  it('devolve null quando não há nenhum timestamp válido', () => {
    expect(mostRecentTimestamp([null, undefined])).toBeNull()
  })
})
