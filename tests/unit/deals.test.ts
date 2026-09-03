import { describe, it, expect } from 'vitest'
import { daysInStageLabel } from '@/lib/deals'

describe('daysInStageLabel', () => {
  it('hoje', () => {
    const now = new Date(2026, 8, 3, 15, 0, 0)
    expect(daysInStageLabel(new Date(2026, 8, 3, 9, 0, 0).toISOString(), now)).toBe('Entrou nesta etapa hoje')
  })

  it('1 dia (singular)', () => {
    const now = new Date(2026, 8, 3, 12, 0, 0)
    expect(daysInStageLabel(new Date(2026, 8, 2, 12, 0, 0).toISOString(), now)).toBe('1 dia nesta etapa')
  })

  it('N dias (plural)', () => {
    const now = new Date(2026, 8, 15, 12, 0, 0)
    expect(daysInStageLabel(new Date(2026, 8, 3, 12, 0, 0).toISOString(), now)).toBe('12 dias nesta etapa')
  })
})
