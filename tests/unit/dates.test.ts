import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { getLocalDateISO, isBeforeLocalToday } from '@/lib/dates'

describe('getLocalDateISO / isBeforeLocalToday — usam data local, não UTC', () => {
  const originalTz = process.env.TZ

  // Node lê process.env.TZ a cada chamada dos getters locais de Date (getFullYear/getMonth/getDate) —
  // não há cache que sobreviva à mudança dentro do mesmo processo. Forçamos America/Sao_Paulo (UTC-3)
  // para reproduzir de forma determinística o cenário que quebrava em produção, independente do fuso
  // horário real da máquina que roda o teste.
  beforeAll(() => { process.env.TZ = 'America/Sao_Paulo' })
  afterAll(() => { process.env.TZ = originalTz })

  it('às 22h locais (já é madrugada em UTC), retorna a data local, não a de UTC', () => {
    // 31/08/2026 22:00 em America/Sao_Paulo (UTC-3) = 01:00 UTC de 01/09/2026.
    const localEvening = new Date('2026-08-31T22:00:00-03:00')
    expect(getLocalDateISO(localEvening)).toBe('2026-08-31')
  })

  it('data com vencimento hoje não é "antes de hoje" às 22h locais', () => {
    const localEvening = new Date('2026-08-31T22:00:00-03:00')
    expect(isBeforeLocalToday('2026-08-31', localEvening)).toBe(false)
  })

  it('data com vencimento ontem é "antes de hoje"', () => {
    const localEvening = new Date('2026-08-31T22:00:00-03:00')
    expect(isBeforeLocalToday('2026-08-30', localEvening)).toBe(true)
  })

  it('data com vencimento amanhã não é "antes de hoje"', () => {
    const localEvening = new Date('2026-08-31T22:00:00-03:00')
    expect(isBeforeLocalToday('2026-09-01', localEvening)).toBe(false)
  })
})
