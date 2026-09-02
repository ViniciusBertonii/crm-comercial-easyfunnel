import { describe, it, expect } from 'vitest'
import type { ReportFilters } from '@/lib/reports/shared'
import {
  computeFunnel,
  type FunnelStageRow,
  type FunnelEntryRow,
} from '@/lib/reports/funnel'

// Período: agosto/2026.
const PERIOD = { start: new Date(2026, 7, 1), end: new Date(2026, 7, 31, 23, 59, 59) }
const PREVIOUS = { start: new Date(2026, 6, 1), end: new Date(2026, 6, 31, 23, 59, 59) }

const filters = (): ReportFilters => ({
  period: { start: new Date(PERIOD.start), end: new Date(PERIOD.end) },
  previousPeriod: { start: new Date(PREVIOUS.start), end: new Date(PREVIOUS.end) },
  ownerIds: null,
  pipelineId: null,
  orgWide: true,
})

const STAGES: FunnelStageRow[] = [
  { stageId: 's1', stageName: 'Lead', position: 0 },
  { stageId: 's2', stageName: 'Qualificado', position: 1 },
  { stageId: 's3', stageName: 'Proposta', position: 2 },
  { stageId: 's4', stageName: 'Negociação', position: 3 },
  { stageId: 's5', stageName: 'Fechamento', position: 4 },
]

/** Gera `n` entradas distintas numa etapa, todas dentro do período. */
function entries(stageId: string, n: number, prefix: string): FunnelEntryRow[] {
  return Array.from({ length: n }, (_, i) => ({
    dealId: `${prefix}-${i}`,
    stageId,
    enteredAt: '2026-08-10T12:00:00',
  }))
}

describe('computeFunnel — cenário 5 etapas 100→70→45→25→12', () => {
  const out = computeFunnel({
    stages: STAGES,
    entries: [
      ...entries('s1', 100, 's1'),
      ...entries('s2', 70, 's2'),
      ...entries('s3', 45, 's3'),
      ...entries('s4', 25, 's4'),
      ...entries('s5', 12, 's5'),
    ],
    filters: filters(),
  })

  it('labels e counts', () => {
    expect(out.steps.map((s) => s.label)).toEqual([
      'Lead',
      'Qualificado',
      'Proposta',
      'Negociação',
      'Fechamento',
    ])
    expect(out.steps.map((s) => s.count)).toEqual([100, 70, 45, 25, 12])
  })

  it('pctOfTop', () => {
    expect(out.steps.map((s) => s.pctOfTop)).toEqual([100, 70, 45, 25, 12])
  })

  it('dropoffPct', () => {
    const drop = out.steps.map((s) => s.dropoffPct)
    expect(drop[0]).toBeNull()
    expect(drop[1]).toBe(30)
    expect(drop[2]).toBeCloseTo(35.7, 5)
    expect(drop[3]).toBeCloseTo(44.4, 5)
    expect(drop[4]).toBe(52)
  })
})

describe('computeFunnel — deals distintos', () => {
  it('um deal que entrou na mesma etapa duas vezes conta uma vez', () => {
    const out = computeFunnel({
      stages: [STAGES[0]],
      entries: [
        { dealId: 'd1', stageId: 's1', enteredAt: '2026-08-05T09:00:00' },
        { dealId: 'd1', stageId: 's1', enteredAt: '2026-08-20T09:00:00' },
        { dealId: 'd2', stageId: 's1', enteredAt: '2026-08-06T09:00:00' },
      ],
      filters: filters(),
    })
    expect(out.steps[0].count).toBe(2)
  })
})

describe('computeFunnel — entries vazio', () => {
  const out = computeFunnel({ stages: STAGES, entries: [], filters: filters() })

  it('tudo zerado, sem NaN/Infinity', () => {
    expect(out.steps).toHaveLength(5)
    for (const step of out.steps) {
      expect(step.count).toBe(0)
      expect(step.pctOfTop).toBe(0)
      expect(Number.isFinite(step.pctOfTop)).toBe(true)
    }
    expect(out.steps[0].dropoffPct).toBeNull()
    // count[i-1] === 0 → dropoffPct null (decisão documentada)
    expect(out.steps.slice(1).every((s) => s.dropoffPct === null)).toBe(true)
  })
})

describe('computeFunnel — entries fora do período são ignoradas', () => {
  it('só conta enteredAt dentro de filters.period', () => {
    const out = computeFunnel({
      stages: [STAGES[0]],
      entries: [
        { dealId: 'in', stageId: 's1', enteredAt: '2026-08-15T12:00:00' },
        { dealId: 'before', stageId: 's1', enteredAt: '2026-07-31T12:00:00' },
        { dealId: 'after', stageId: 's1', enteredAt: '2026-09-01T00:00:00' },
      ],
      filters: filters(),
    })
    expect(out.steps[0].count).toBe(1)
  })
})

describe('computeFunnel — stages desordenados', () => {
  it('saída ordenada por position', () => {
    const out = computeFunnel({
      stages: [STAGES[2], STAGES[0], STAGES[4], STAGES[1], STAGES[3]],
      entries: [],
      filters: filters(),
    })
    expect(out.steps.map((s) => s.label)).toEqual([
      'Lead',
      'Qualificado',
      'Proposta',
      'Negociação',
      'Fechamento',
    ])
  })
})

describe('computeFunnel — stages vazio', () => {
  it('steps vazio', () => {
    expect(computeFunnel({ stages: [], entries: [], filters: filters() }).steps).toEqual([])
  })
})
