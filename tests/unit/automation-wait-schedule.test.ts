import { describe, it, expect } from 'vitest'
import { resolveWaitUntil } from '@/lib/automations/wait-schedule'

const TZ = 'America/Sao_Paulo'

describe('resolveWaitUntil — duração', () => {
  it('soma minutos', () => {
    const r = resolveWaitUntil(
      { mode: 'duration', value: 30, unit: 'minutes' },
      { now: '2026-09-10T12:00:00.000Z', timezone: TZ },
    )
    expect(r).toEqual({ kind: 'time', resumeAt: '2026-09-10T12:30:00.000Z' })
  })

  it('soma meses respeitando mês mais curto (31/01 + 1 mês = 28/02)', () => {
    const r = resolveWaitUntil(
      { mode: 'duration', value: 1, unit: 'months' },
      { now: '2026-01-31T12:00:00.000Z', timezone: TZ },
    )
    expect(r.kind).toBe('time')
    if (r.kind === 'time') expect(r.resumeAt.slice(0, 10)).toBe('2026-02-28')
  })
})

describe('resolveWaitUntil — data específica', () => {
  it('espera até a data quando ela está no futuro', () => {
    const r = resolveWaitUntil(
      { mode: 'specific_date', date: '2026-12-25T09:00:00-03:00', ifPassed: 'continue' },
      { now: '2026-09-10T12:00:00.000Z', timezone: TZ },
    )
    expect(r).toEqual({ kind: 'time', resumeAt: '2026-12-25T12:00:00.000Z' })
  })

  it('segue em frente quando a data já passou e ifPassed=continue', () => {
    const r = resolveWaitUntil(
      { mode: 'specific_date', date: '2020-01-01T09:00:00-03:00', ifPassed: 'continue' },
      { now: '2026-09-10T12:00:00.000Z', timezone: TZ },
    )
    expect(r).toEqual({ kind: 'continue' })
  })

  it('sai da automação quando a data já passou e ifPassed=exit', () => {
    const r = resolveWaitUntil(
      { mode: 'specific_date', date: '2020-01-01T09:00:00-03:00', ifPassed: 'exit' },
      { now: '2026-09-10T12:00:00.000Z', timezone: TZ },
    )
    expect(r).toEqual({ kind: 'exit' })
  })
})
