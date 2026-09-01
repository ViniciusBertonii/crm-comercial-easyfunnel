import { describe, it, expect } from 'vitest'
import { formatRelativeTime } from '@/lib/dates'

const now = new Date('2026-08-31T12:00:00Z')

describe('formatRelativeTime', () => {
  it('menos de 1 min → "agora"', () => {
    expect(formatRelativeTime('2026-08-31T11:59:40Z', now)).toBe('agora')
  })
  it('minutos', () => {
    expect(formatRelativeTime('2026-08-31T11:45:00Z', now)).toBe('há 15 min')
  })
  it('horas', () => {
    expect(formatRelativeTime('2026-08-31T09:00:00Z', now)).toBe('há 3 h')
  })
  it('ontem', () => {
    expect(formatRelativeTime('2026-08-30T10:00:00Z', now)).toBe('ontem')
  })
  it('dias', () => {
    expect(formatRelativeTime('2026-08-28T10:00:00Z', now)).toBe('há 3 d')
  })
  it('mais de 7 dias → data curta', () => {
    expect(formatRelativeTime('2026-08-01T10:00:00Z', now)).toMatch(/^\d{2}\/\d{2}$/)
  })
})
