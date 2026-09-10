import { describe, it, expect } from 'vitest'
import { resolveWaitUntil, applyBusinessWindow } from '@/lib/automations/wait-schedule'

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

describe('resolveWaitUntil — recorrente', () => {
  it('semanal: próxima segunda às 09:00', () => {
    // 2026-09-10 é uma quinta-feira
    const r = resolveWaitUntil(
      { mode: 'recurring', frequency: 'weekly', weekdays: [1], time: '09:00' },
      { now: '2026-09-10T12:00:00.000Z', timezone: TZ },
    )
    expect(r.kind).toBe('time')
    if (r.kind === 'time') {
      const d = new Date(r.resumeAt)
      expect(d.toISOString().slice(0, 10)).toBe('2026-09-14') // segunda seguinte
    }
  })

  it('mensal por dia do mês: dia 15', () => {
    const r = resolveWaitUntil(
      { mode: 'recurring', frequency: 'monthly', monthDay: 15, time: '09:00' },
      { now: '2026-09-20T12:00:00.000Z', timezone: TZ },
    )
    expect(r.kind).toBe('time')
    if (r.kind === 'time') expect(r.resumeAt.slice(0, 10)).toBe('2026-10-15')
  })

  it('mensal dia 31 cai no último dia de meses curtos', () => {
    const r = resolveWaitUntil(
      { mode: 'recurring', frequency: 'monthly', monthDay: 31, time: '09:00' },
      { now: '2026-02-01T12:00:00.000Z', timezone: TZ },
    )
    expect(r.kind).toBe('time')
    if (r.kind === 'time') expect(r.resumeAt.slice(0, 10)).toBe('2026-02-28')
  })

  it('mensal por enésima semana: 4ª segunda de setembro/2026', () => {
    const r = resolveWaitUntil(
      { mode: 'recurring', frequency: 'monthly', nthWeekday: { nth: '4', weekday: 1 }, time: '09:00' },
      { now: '2026-09-01T12:00:00.000Z', timezone: TZ },
    )
    expect(r.kind).toBe('time')
    if (r.kind === 'time') expect(r.resumeAt.slice(0, 10)).toBe('2026-09-28')
  })

  it('mensal "última" segunda funciona em mês com 5 segundas', () => {
    const r = resolveWaitUntil(
      { mode: 'recurring', frequency: 'monthly', nthWeekday: { nth: 'last', weekday: 1 }, time: '09:00' },
      { now: '2026-11-01T12:00:00.000Z', timezone: TZ },
    )
    expect(r.kind).toBe('time')
    if (r.kind === 'time') expect(r.resumeAt.slice(0, 10)).toBe('2026-11-30')
  })

  it('anual: vira o ano quando a data já passou', () => {
    const r = resolveWaitUntil(
      { mode: 'recurring', frequency: 'yearly', month: 1, monthDay: 10, time: '09:00' },
      { now: '2026-09-10T12:00:00.000Z', timezone: TZ },
    )
    expect(r.kind).toBe('time')
    if (r.kind === 'time') expect(r.resumeAt.slice(0, 10)).toBe('2027-01-10')
  })
})

describe('resolveWaitUntil — agendamento', () => {
  it('30 minutos antes do compromisso', () => {
    const r = resolveWaitUntil(
      { mode: 'appointment', offsetDirection: 'before', offsetValue: 30, offsetUnit: 'minutes' },
      { now: '2026-09-10T12:00:00.000Z', timezone: TZ, appointmentStartsAt: '2026-09-11T14:00:00.000Z' },
    )
    expect(r).toEqual({ kind: 'time', resumeAt: '2026-09-11T13:30:00.000Z' })
  })

  it('segue em frente se o instante calculado já passou', () => {
    const r = resolveWaitUntil(
      { mode: 'appointment', offsetDirection: 'before', offsetValue: 1, offsetUnit: 'days' },
      { now: '2026-09-10T12:00:00.000Z', timezone: TZ, appointmentStartsAt: '2026-09-10T14:00:00.000Z' },
    )
    expect(r).toEqual({ kind: 'continue' })
  })

  it('sai quando não há compromisso no contexto', () => {
    const r = resolveWaitUntil(
      { mode: 'appointment', offsetDirection: 'at', offsetValue: 0, offsetUnit: 'minutes' },
      { now: '2026-09-10T12:00:00.000Z', timezone: TZ, appointmentStartsAt: null },
    )
    expect(r).toEqual({ kind: 'exit' })
  })
})

describe('applyBusinessWindow', () => {
  const janela = { weekdays: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }

  it('mantém instante que já cai dentro da janela', () => {
    // 2026-09-10 é quinta; 14:00 em São Paulo = 17:00Z
    const r = applyBusinessWindow('2026-09-10T17:00:00.000Z', janela, TZ)
    expect(r).toBe('2026-09-10T17:00:00.000Z')
  })

  it('empurra madrugada para as 09:00 do mesmo dia útil', () => {
    // 03:00 em São Paulo = 06:00Z; 09:00 local = 12:00Z
    const r = applyBusinessWindow('2026-09-10T06:00:00.000Z', janela, TZ)
    expect(r).toBe('2026-09-10T12:00:00.000Z')
  })

  it('empurra depois do expediente para as 09:00 do próximo dia útil', () => {
    // 20:00 local quinta = 23:00Z → sexta 09:00 local = 12:00Z
    const r = applyBusinessWindow('2026-09-10T23:00:00.000Z', janela, TZ)
    expect(r).toBe('2026-09-11T12:00:00.000Z')
  })

  it('empurra sábado para segunda de manhã', () => {
    // sábado 2026-09-12 14:00 local = 17:00Z → segunda 14 09:00 local = 12:00Z
    const r = applyBusinessWindow('2026-09-12T17:00:00.000Z', janela, TZ)
    expect(r).toBe('2026-09-14T12:00:00.000Z')
  })

  it('lança erro em vez de devolver instante fora da janela quando a janela é impossível (cruza a meia-noite)', () => {
    // O schema em steps.ts recusa start >= end na gravação; este teste cobre
    // o caso de uma configuração impossível escapar da validação e chegar
    // aqui mesmo assim — precisa estourar alto, não devolver um instante
    // dias à frente em silêncio.
    const janelaImpossivel = { weekdays: [1, 2, 3, 4, 5, 6, 7], start: '22:00', end: '06:00' }
    expect(() => applyBusinessWindow('2026-09-11T02:00:00.000Z', janelaImpossivel, TZ)).toThrow()
  })
})
