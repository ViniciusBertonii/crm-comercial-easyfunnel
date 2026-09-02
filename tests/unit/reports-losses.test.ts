import { describe, it, expect } from 'vitest'
import { computeLosses, type LossesDealRow } from '@/lib/reports/losses'
import type { ReportFilters, ReportPeriod } from '@/lib/reports/shared'

// Setembro/2026 no fuso de São Paulo (-03:00) — igual ao que `resolveReportFilters`
// produz em produção (TZ pinado). Um `closedAt` de 30/09 23:30 local cai em setembro.
const PERIOD: ReportPeriod = {
  start: new Date('2026-09-01T00:00:00-03:00'),
  end: new Date('2026-09-30T23:59:59.999-03:00'),
}
const PREVIOUS: ReportPeriod = {
  start: new Date('2026-08-01T00:00:00-03:00'),
  end: new Date('2026-08-31T23:59:59.999-03:00'),
}
const FILTERS: ReportFilters = {
  period: PERIOD,
  previousPeriod: PREVIOUS,
  ownerIds: null,
  pipelineId: null,
  orgWide: true,
}

// Período que cobre set + out/2026, para exercitar o bucket mensal.
const FILTERS_Q4: ReportFilters = {
  ...FILTERS,
  period: {
    start: new Date('2026-09-01T00:00:00-03:00'),
    end: new Date('2026-10-31T23:59:59.999-03:00'),
  },
}

function deal(over: Partial<LossesDealRow>): LossesDealRow {
  return {
    id: Math.random().toString(36).slice(2),
    lossReasonId: null,
    value: null,
    ownerId: null,
    closedAt: '2026-09-15T10:00:00Z',
    priorStageName: null,
    ...over,
  }
}

const REASON_LABELS = { preco: 'Preço muito alto', concorrente: 'Escolheu concorrente' }

describe('computeLosses — caso base com quatro negócios perdidos', () => {
  const lostDeals: LossesDealRow[] = [
    deal({ lossReasonId: 'preco', value: 1000, ownerId: 'A', priorStageName: 'Proposta' }),
    deal({ lossReasonId: 'preco', value: 2000, ownerId: 'B', priorStageName: 'Proposta' }),
    deal({ lossReasonId: 'concorrente', value: 500, ownerId: 'A', priorStageName: 'Negociação' }),
    deal({ lossReasonId: null, value: null, ownerId: null, priorStageName: null }),
  ]
  const out = computeLosses({
    lostDeals,
    reasonLabels: REASON_LABELS,
    ownerNames: {},
    filters: FILTERS,
  })
  const preco = out.rows.find((r) => r.lossReasonId === 'preco')!
  const concorrente = out.rows.find((r) => r.lossReasonId === 'concorrente')!
  const semMotivo = out.rows.find((r) => r.lossReasonId === null)!

  it('row "preco": count, lostValue, byOwner e byStage', () => {
    expect(preco.label).toBe('Preço muito alto')
    expect(preco.count).toBe(2)
    expect(preco.lostValue).toBe(3000)
    expect(preco.byOwner).toEqual([
      { ownerName: 'A', count: 1 },
      { ownerName: 'B', count: 1 },
    ])
    expect(preco.byStage).toEqual([{ stageName: 'Proposta', count: 2 }])
  })

  it('row "concorrente": label resolvido, count 1', () => {
    expect(concorrente.label).toBe('Escolheu concorrente')
    expect(concorrente.count).toBe(1)
    expect(concorrente.lostValue).toBe(500)
    expect(concorrente.byStage).toEqual([{ stageName: 'Negociação', count: 1 }])
  })

  it("row 'Sem motivo': null tratado, valor null → 0", () => {
    expect(semMotivo.label).toBe('Sem motivo')
    expect(semMotivo.count).toBe(1)
    expect(semMotivo.lostValue).toBe(0)
    expect(semMotivo.byOwner).toEqual([{ ownerName: 'Sem responsável', count: 1 }])
    expect(semMotivo.byStage).toEqual([{ stageName: 'Etapa não registrada', count: 1 }])
  })

  it('ordena rows por count desc, depois lostValue desc', () => {
    expect(out.rows.map((r) => r.lossReasonId)).toEqual(['preco', 'concorrente', null])
  })

  it('sem NaN em lostValue', () => {
    for (const r of out.rows) expect(Number.isNaN(r.lostValue)).toBe(false)
  })
})

describe('computeLosses — resolução de nome de responsável', () => {
  it('ownerNames resolve o id; empate de count ordena por ownerName asc', () => {
    const out = computeLosses({
      lostDeals: [
        deal({ lossReasonId: 'preco', ownerId: 'u-bruno', value: 10 }),
        deal({ lossReasonId: 'preco', ownerId: 'u-ana', value: 10 }),
      ],
      reasonLabels: REASON_LABELS,
      ownerNames: { 'u-ana': 'Ana', 'u-bruno': 'Bruno' },
      filters: FILTERS,
    })
    const preco = out.rows.find((r) => r.lossReasonId === 'preco')!
    expect(preco.byOwner).toEqual([
      { ownerName: 'Ana', count: 1 },
      { ownerName: 'Bruno', count: 1 },
    ])
  })
})

describe('computeLosses — bucket mensal', () => {
  it('3 negócios em set + 1 em out → 2 linhas, set primeiro, cronológico', () => {
    const out = computeLosses({
      lostDeals: [
        deal({ lossReasonId: 'preco', value: 100, closedAt: '2026-09-05T10:00:00Z' }),
        deal({ lossReasonId: 'preco', value: 200, closedAt: '2026-09-12T10:00:00Z' }),
        deal({ lossReasonId: 'concorrente', value: 300, closedAt: '2026-09-20T10:00:00Z' }),
        deal({ lossReasonId: 'preco', value: 400, closedAt: '2026-10-08T10:00:00Z' }),
      ],
      reasonLabels: REASON_LABELS,
      ownerNames: {},
      filters: FILTERS_Q4,
    })
    expect(out.monthly).toEqual([
      { label: 'set/26', count: 3, lostValue: 600 },
      { label: 'out/26', count: 1, lostValue: 400 },
    ])
  })

  it('closedAt na virada do mês (fuso São Paulo) cai no mês LOCAL', () => {
    const out = computeLosses({
      lostDeals: [
        deal({ lossReasonId: 'preco', value: 1234, closedAt: '2026-09-30T23:30:00-03:00' }),
      ],
      reasonLabels: REASON_LABELS,
      ownerNames: {},
      filters: FILTERS,
    })
    expect(out.monthly.map((m) => m.label)).toEqual(['set/26'])
    expect(out.monthly[0].count).toBe(1)
  })
})

describe('computeLosses — filtro defensivo de período', () => {
  it('negócio perdido fora do período é ignorado', () => {
    const out = computeLosses({
      lostDeals: [
        deal({ lossReasonId: 'preco', value: 100, closedAt: '2026-09-10T10:00:00Z' }),
        deal({ lossReasonId: 'antigo', value: 999, closedAt: '2026-07-10T10:00:00Z' }),
      ],
      reasonLabels: REASON_LABELS,
      ownerNames: {},
      filters: FILTERS,
    })
    expect(out.rows.some((r) => r.lossReasonId === 'antigo')).toBe(false)
    expect(out.rows).toHaveLength(1)
    expect(out.monthly).toEqual([{ label: 'set/26', count: 1, lostValue: 100 }])
  })
})

describe('computeLosses — vazio', () => {
  it('lostDeals vazio → rows: [], monthly: [], sem NaN', () => {
    const out = computeLosses({
      lostDeals: [],
      reasonLabels: {},
      ownerNames: {},
      filters: FILTERS,
    })
    expect(out.rows).toEqual([])
    expect(out.monthly).toEqual([])
  })
})
