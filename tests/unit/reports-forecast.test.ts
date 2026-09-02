import { describe, it, expect } from 'vitest'
import { computeForecast, type ForecastDealRow } from '@/lib/reports/forecast'
import type { ReportFilters, ReportPeriod } from '@/lib/reports/shared'

// Setembro/2026 no fuso de São Paulo (-03:00) — igual ao que `resolveReportFilters`
// produz em produção (TZ pinado). Assim um `closedAt` de 30/09 23:30 local cai
// dentro do período mesmo estando em 01/10 02:30Z.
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

function deal(over: Partial<ForecastDealRow>): ForecastDealRow {
  return {
    id: Math.random().toString(36).slice(2),
    value: null,
    ownerId: null,
    stageType: 'open',
    closedAt: null,
    expectedCloseDate: null,
    probability: null,
    stageProbability: null,
    ...over,
  }
}

describe('computeForecast — totais', () => {
  const deals: ForecastDealRow[] = [
    deal({ id: 'a', stageType: 'open', value: 1000, probability: 70 }), // effProb 70 → weighted 700, likely
    deal({ id: 'b', stageType: 'open', value: 500 }), // effProb null → unprobabilized, weighted 0, ainda no pipelineTotal
    deal({ id: 'c', stageType: 'open', value: 2000, stageProbability: 60 }), // effProb 60 → weighted 1200, likely
    deal({ id: 'd', stageType: 'won', value: 3000, closedAt: '2026-09-15T10:00:00Z' }), // closed 3000
    deal({ id: 'e', stageType: 'won', value: 9999, closedAt: '2026-07-15T10:00:00Z' }), // fora do período → não conta
  ]
  const out = computeForecast({ deals, filters: FILTERS, ownerNames: {} })

  it('pipelineTotal soma value (null→0) só dos open', () => {
    expect(out.totals.pipelineTotal).toBe(3500)
  })

  it('weighted soma value*effProb/100 dos open com effProb não-nulo', () => {
    expect(out.totals.weighted).toBe(1900)
  })

  it('likely soma value dos open com effProb >= 50 (regra normativa: inclui o de prob 70)', () => {
    expect(out.totals.likely).toBe(3000)
  })

  it('closed soma value dos won com closedAt dentro do período', () => {
    expect(out.totals.closed).toBe(3000)
  })

  it('unprobabilized conta os open sem probabilidade efetiva', () => {
    expect(out.unprobabilized).toBe(1)
  })
})

describe('computeForecast — limiar de likely', () => {
  it('effProb exatamente 50 conta em likely', () => {
    const out = computeForecast({
      deals: [deal({ id: 'x', stageType: 'open', value: 400, probability: 50 })],
      filters: FILTERS,
      ownerNames: {},
    })
    expect(out.totals.likely).toBe(400)
  })

  it('effProb 49 não conta em likely', () => {
    const out = computeForecast({
      deals: [deal({ id: 'x', stageType: 'open', value: 400, probability: 49 })],
      filters: FILTERS,
      ownerNames: {},
    })
    expect(out.totals.likely).toBe(0)
  })
})

describe('computeForecast — byOwner', () => {
  const deals: ForecastDealRow[] = [
    deal({ id: '1', ownerId: 'u1', stageType: 'open', value: 1000, probability: 40 }),
    deal({ id: '2', ownerId: 'u1', stageType: 'won', value: 5000, closedAt: '2026-09-10T10:00:00Z' }),
    deal({ id: '3', ownerId: 'u2', stageType: 'open', value: 3000, probability: 80 }),
    deal({ id: '4', ownerId: null, stageType: 'open', value: 200, probability: 50 }),
  ]
  const out = computeForecast({
    deals,
    filters: FILTERS,
    ownerNames: { u1: 'Ana', u2: 'Bruno' },
  })

  it('uma linha por ownerId distinto, ordenada por pipelineTotal desc', () => {
    expect(out.byOwner.map((r) => r.ownerId)).toEqual(['u2', 'u1', null])
  })

  it('resolve ownerName e usa "Sem responsável" para owner null', () => {
    expect(out.byOwner.find((r) => r.ownerId === 'u1')!.ownerName).toBe('Ana')
    expect(out.byOwner.find((r) => r.ownerId === null)!.ownerName).toBe('Sem responsável')
  })

  it('totais por dono calculados do mesmo jeito, escopados', () => {
    const u1 = out.byOwner.find((r) => r.ownerId === 'u1')!
    expect(u1.pipelineTotal).toBe(1000)
    expect(u1.weighted).toBe(400) // 1000 * 40/100
    expect(u1.closed).toBe(5000)

    const u2 = out.byOwner.find((r) => r.ownerId === 'u2')!
    expect(u2.pipelineTotal).toBe(3000)
    expect(u2.weighted).toBe(2400) // 3000 * 80/100
    expect(u2.closed).toBe(0)
  })

  it('fallback para o id quando o nome não está no mapa', () => {
    const out2 = computeForecast({
      deals: [deal({ id: '9', ownerId: 'ghost', stageType: 'open', value: 1 })],
      filters: FILTERS,
      ownerNames: {},
    })
    expect(out2.byOwner[0].ownerName).toBe('ghost')
  })
})

describe('computeForecast — byMonth', () => {
  const deals: ForecastDealRow[] = [
    deal({ id: 's', stageType: 'open', value: 1000, probability: 50, expectedCloseDate: '2026-09-20' }),
    deal({ id: 'o', stageType: 'open', value: 2000, probability: 50, expectedCloseDate: '2026-10-05' }),
    deal({ id: 'n', stageType: 'open', value: 400, probability: 50, expectedCloseDate: null }),
    deal({ id: 'w', stageType: 'won', value: 7000, closedAt: '2026-09-12T10:00:00Z' }),
  ]
  const out = computeForecast({ deals, filters: FILTERS, ownerNames: {} })

  it('3 linhas: set, out e "Sem data" por último', () => {
    expect(out.byMonth.map((m) => m.label)).toEqual(['set/26', 'out/26', 'Sem data'])
  })

  it('weighted por mês e closed do won em setembro', () => {
    const set = out.byMonth[0]
    expect(set.weighted).toBe(500) // 1000 * 50/100
    expect(set.closed).toBe(7000)

    const out10 = out.byMonth[1]
    expect(out10.weighted).toBe(1000) // 2000 * 50/100
    expect(out10.closed).toBe(0)

    const semData = out.byMonth[2]
    expect(semData.weighted).toBe(200) // 400 * 50/100
    expect(semData.closed).toBe(0)
  })

  it('não inclui mês sem weighted nem closed', () => {
    const labels = out.byMonth.map((m) => m.label)
    expect(labels).not.toContain('nov/26')
    expect(labels).not.toContain('ago/26')
  })

  it('won com closedAt na virada do mês (fuso São Paulo) cai no mês LOCAL', () => {
    // 2026-09-30 23:30 São Paulo = 2026-10-01 02:30Z — deve contar em setembro
    const out2 = computeForecast({
      deals: [
        deal({ id: 'edge', stageType: 'won', value: 1234, closedAt: '2026-09-30T23:30:00-03:00' }),
      ],
      filters: FILTERS,
      ownerNames: {},
    })
    expect(out2.byMonth.map((m) => m.label)).toEqual(['set/26'])
    expect(out2.byMonth[0].closed).toBe(1234)
  })
})

describe('computeForecast — vazio', () => {
  const out = computeForecast({ deals: [], filters: FILTERS, ownerNames: {} })

  it('zera tudo, sem NaN', () => {
    expect(out.totals).toEqual({ pipelineTotal: 0, weighted: 0, likely: 0, closed: 0 })
    expect(out.byOwner).toEqual([])
    expect(out.byMonth).toEqual([])
    expect(out.unprobabilized).toBe(0)
    for (const v of Object.values(out.totals)) expect(Number.isNaN(v)).toBe(false)
  })
})
