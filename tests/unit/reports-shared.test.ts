import { describe, it, expect } from 'vitest'
import {
  percentDelta,
  conversionRate,
  effectiveProbability,
  averageCycleDays,
  chooseBucket,
  bucketByDay,
  bucketByWeek,
  bucketByMonth,
} from '@/lib/reports/shared'

describe('percentDelta', () => {
  it('calcula variação percentual', () => { expect(percentDelta(150, 100)).toBe(50) })
  it('queda', () => { expect(percentDelta(80, 100)).toBe(-20) })
  it('anterior zero → null (não Infinity)', () => { expect(percentDelta(50, 0)).toBeNull() })
  it('ambos zero → null', () => { expect(percentDelta(0, 0)).toBeNull() })
  it('arredonda a 1 casa decimal', () => { expect(percentDelta(1, 3)).toBe(-66.7) })
})

describe('conversionRate', () => {
  it('proporção 0–100', () => { expect(conversionRate(25, 100)).toBe(25) })
  it('denominador zero → 0, sem divisão por zero', () => { expect(conversionRate(5, 0)).toBe(0) })
  it('pode passar de 100', () => { expect(conversionRate(150, 100)).toBe(150) })
})

describe('effectiveProbability', () => {
  it('usa a do negócio quando presente', () => { expect(effectiveProbability(70, 20)).toBe(70) })
  it('cai para a da etapa quando o negócio não tem', () => { expect(effectiveProbability(null, 20)).toBe(20) })
  it('null quando nenhuma existe', () => { expect(effectiveProbability(null, null)).toBeNull() })
  it('probabilidade 0 do negócio é respeitada (não cai para a etapa)', () => { expect(effectiveProbability(0, 50)).toBe(0) })
})

describe('averageCycleDays', () => {
  it('média de dias entre criação e fechamento', () => {
    expect(averageCycleDays([
      { createdAt: '2026-09-01T00:00:00Z', closedAt: '2026-09-11T00:00:00Z' },
      { createdAt: '2026-09-01T00:00:00Z', closedAt: '2026-09-05T00:00:00Z' },
    ])).toBe(7)
  })
  it('lista vazia → 0', () => { expect(averageCycleDays([])).toBe(0) })
  it('ignora negócios sem closedAt', () => {
    expect(averageCycleDays([{ createdAt: '2026-09-01T00:00:00Z', closedAt: null }])).toBe(0)
  })
  it('arredonda para dias inteiros', () => {
    expect(averageCycleDays([{ createdAt: '2026-09-01T00:00:00Z', closedAt: '2026-09-03T12:00:00Z' }])).toBe(3)
  })
})

describe('chooseBucket', () => {
  const d = (iso: string) => new Date(iso)
  it('<= 31 dias → dia', () => { expect(chooseBucket({ start: d('2026-09-01'), end: d('2026-09-20') })).toBe('day') })
  it('<= 120 dias → semana', () => { expect(chooseBucket({ start: d('2026-06-01'), end: d('2026-09-01') })).toBe('week') })
  it('> 120 dias → mês', () => { expect(chooseBucket({ start: d('2026-01-01'), end: d('2026-09-01') })).toBe('month') })
  it('exatamente 31 dias → dia (limite)', () => { expect(chooseBucket({ start: d('2026-09-01'), end: d('2026-10-02') })).toBe('day') })
  it('32 dias → semana', () => { expect(chooseBucket({ start: d('2026-09-01'), end: d('2026-10-03') })).toBe('week') })
  it('exatamente 120 dias → semana (limite)', () => { expect(chooseBucket({ start: d('2026-05-01'), end: d('2026-08-29') })).toBe('week') })
  it('121 dias → mês', () => { expect(chooseBucket({ start: d('2026-05-01'), end: d('2026-08-30') })).toBe('month') })
})

describe('bucketByDay', () => {
  it('agrupa por dia e preenche dias vazios no range', () => {
    const range = { start: new Date('2026-09-01T00:00:00'), end: new Date('2026-09-03T23:59:59') }
    const rows = [{ at: '2026-09-01T10:00:00' }, { at: '2026-09-01T15:00:00' }, { at: '2026-09-03T09:00:00' }]
    const out = bucketByDay(rows, (r) => r.at, range)
    expect(out.map((b) => b.items.length)).toEqual([2, 0, 1])
    expect(out).toHaveLength(3)
  })
  it('label dd/mm e date ISO', () => {
    const range = { start: new Date('2026-09-01T12:00:00'), end: new Date('2026-09-02T12:00:00') }
    const out = bucketByDay([], (r: { at: string }) => r.at, range)
    expect(out.map((b) => b.label)).toEqual(['01/09', '02/09'])
    expect(out.map((b) => b.date)).toEqual(['2026-09-01', '2026-09-02'])
  })
})

describe('bucketByWeek', () => {
  it('agrupa por semana (segunda) preenchendo semanas vazias', () => {
    const range = { start: new Date('2026-09-01T12:00:00'), end: new Date('2026-09-14T12:00:00') }
    const rows = [
      { at: '2026-09-01T12:00:00' }, // semana de 31/08
      { at: '2026-09-08T12:00:00' }, // semana de 07/09
      { at: '2026-09-09T12:00:00' }, // semana de 07/09
      { at: '2026-09-14T12:00:00' }, // semana de 14/09
    ]
    const out = bucketByWeek(rows, (r) => r.at, range)
    expect(out.map((b) => b.date)).toEqual(['2026-08-31', '2026-09-07', '2026-09-14'])
    expect(out.map((b) => b.label)).toEqual(['Sem. 31/08', 'Sem. 07/09', 'Sem. 14/09'])
    expect(out.map((b) => b.items.length)).toEqual([1, 2, 1])
  })
})

describe('bucketByMonth', () => {
  it('agrupa por mês preenchendo meses vazios', () => {
    const range = { start: new Date('2026-08-15T12:00:00'), end: new Date('2026-10-10T12:00:00') }
    const rows = [
      { at: '2026-08-20T12:00:00' },
      { at: '2026-09-05T12:00:00' },
      { at: '2026-09-25T12:00:00' },
      { at: '2026-10-01T12:00:00' },
    ]
    const out = bucketByMonth(rows, (r) => r.at, range)
    expect(out.map((b) => b.date)).toEqual(['2026-08-01', '2026-09-01', '2026-10-01'])
    expect(out.map((b) => b.label)).toEqual(['ago/26', 'set/26', 'out/26'])
    expect(out.map((b) => b.items.length)).toEqual([1, 2, 1])
  })
})
