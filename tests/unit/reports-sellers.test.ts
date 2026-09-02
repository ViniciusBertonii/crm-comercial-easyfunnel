import { describe, it, expect } from 'vitest'
import {
  computeSellers,
  type SellersDealRow,
  type SellersActivityRow,
} from '@/lib/reports/sellers'
import type { ReportFilters, ReportPeriod } from '@/lib/reports/shared'

// Setembro/2026 no fuso de São Paulo (-03:00) — igual ao que `resolveReportFilters`
// produz em produção (TZ pinado).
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

function deal(over: Partial<SellersDealRow>): SellersDealRow {
  return {
    ownerId: null,
    value: null,
    stageType: 'open',
    createdAt: '2026-09-01T10:00:00Z',
    closedAt: null,
    ...over,
  }
}

function activity(over: Partial<SellersActivityRow>): SellersActivityRow {
  return { ownerId: null, occurredAt: '2026-09-10T10:00:00Z', ...over }
}

describe('computeSellers — caso base com dois vendedores', () => {
  const deals: SellersDealRow[] = [
    deal({ ownerId: 'A', stageType: 'open', value: 1000 }),
    deal({ ownerId: 'A', stageType: 'open', value: 2000 }),
    deal({
      ownerId: 'A',
      stageType: 'won',
      value: 5000,
      createdAt: '2026-09-05T10:00:00Z',
      closedAt: '2026-09-15T10:00:00Z',
    }),
    deal({ ownerId: 'A', stageType: 'lost', value: 800, closedAt: '2026-09-20T10:00:00Z' }),
    deal({ ownerId: 'B', stageType: 'open', value: 500 }),
  ]
  const out = computeSellers({
    deals,
    activities: [],
    ownerNames: { A: 'Ana', B: 'Bruno' },
    filters: FILTERS,
  })
  const a = out.rows.find((r) => r.ownerId === 'A')!
  const b = out.rows.find((r) => r.ownerId === 'B')!

  it('vendedor A: métricas completas', () => {
    expect(a.ownerName).toBe('Ana')
    expect(a.opportunities).toBe(2)
    expect(a.pipelineValue).toBe(3000)
    expect(a.sales).toBe(1)
    expect(a.revenue).toBe(5000)
    expect(a.conversionRate).toBe(50)
    expect(a.averageTicket).toBe(5000)
    expect(a.averageCycleDays).toBe(10)
    expect(a.losses).toBe(1)
    expect(a.activities).toBe(0)
  })

  it('vendedor B: só pipeline aberto', () => {
    expect(b.ownerName).toBe('Bruno')
    expect(b.opportunities).toBe(1)
    expect(b.pipelineValue).toBe(500)
    expect(b.sales).toBe(0)
    expect(b.revenue).toBe(0)
    expect(b.conversionRate).toBe(0)
    expect(b.averageTicket).toBe(0)
    expect(b.averageCycleDays).toBe(0)
    expect(b.losses).toBe(0)
  })

  it('ordena por revenue desc: A antes de B', () => {
    expect(out.rows.map((r) => r.ownerId)).toEqual(['A', 'B'])
  })
})

describe('computeSellers — filtro de período', () => {
  it('won com closedAt fora do período não entra em sales/revenue', () => {
    const out = computeSellers({
      deals: [
        deal({ ownerId: 'A', stageType: 'won', value: 9999, closedAt: '2026-07-15T10:00:00Z' }),
      ],
      activities: [],
      ownerNames: { A: 'Ana' },
      filters: FILTERS,
    })
    const a = out.rows.find((r) => r.ownerId === 'A')!
    expect(a.sales).toBe(0)
    expect(a.revenue).toBe(0)
    expect(a.averageCycleDays).toBe(0)
  })

  it('atividade fora do período não é contada', () => {
    const out = computeSellers({
      deals: [],
      activities: [
        activity({ ownerId: 'A', occurredAt: '2026-09-10T10:00:00Z' }),
        activity({ ownerId: 'A', occurredAt: '2026-07-10T10:00:00Z' }),
      ],
      ownerNames: { A: 'Ana' },
      filters: FILTERS,
    })
    expect(out.rows.find((r) => r.ownerId === 'A')!.activities).toBe(1)
  })
})

describe('computeSellers — owners fora do mapa', () => {
  it('ownerId null presente nos dados vira "Sem responsável"', () => {
    const out = computeSellers({
      deals: [deal({ ownerId: null, stageType: 'open', value: 100 })],
      activities: [],
      ownerNames: { A: 'Ana' },
      filters: FILTERS,
    })
    const semResp = out.rows.find((r) => r.ownerId === null)
    expect(semResp).toBeDefined()
    expect(semResp!.ownerName).toBe('Sem responsável')
  })

  it('ownerId desconhecido nos dados usa o próprio id como nome', () => {
    const out = computeSellers({
      deals: [deal({ ownerId: 'ghost', stageType: 'open', value: 100 })],
      activities: [],
      ownerNames: {},
      filters: FILTERS,
    })
    expect(out.rows.find((r) => r.ownerId === 'ghost')!.ownerName).toBe('ghost')
  })

  it('null não aparece se não estiver nos dados', () => {
    const out = computeSellers({
      deals: [],
      activities: [],
      ownerNames: { A: 'Ana' },
      filters: FILTERS,
    })
    expect(out.rows.some((r) => r.ownerId === null)).toBe(false)
  })
})

describe('computeSellers — owner sem dados', () => {
  it('owner do mapa sem nenhum dado ainda aparece com tudo zerado', () => {
    const out = computeSellers({
      deals: [deal({ ownerId: 'A', stageType: 'open', value: 100 })],
      activities: [],
      ownerNames: { A: 'Ana', C: 'Carla' },
      filters: FILTERS,
    })
    const c = out.rows.find((r) => r.ownerId === 'C')!
    expect(c).toBeDefined()
    expect(c.ownerName).toBe('Carla')
    expect(c.opportunities).toBe(0)
    expect(c.pipelineValue).toBe(0)
    expect(c.sales).toBe(0)
    expect(c.revenue).toBe(0)
    expect(c.conversionRate).toBe(0)
    expect(c.averageTicket).toBe(0)
    expect(c.activities).toBe(0)
    expect(c.averageCycleDays).toBe(0)
    expect(c.losses).toBe(0)
  })
})

describe('computeSellers — vazio', () => {
  it('uma linha por entrada de ownerNames, tudo zero, sem NaN', () => {
    const out = computeSellers({
      deals: [],
      activities: [],
      ownerNames: { A: 'Ana', B: 'Bruno' },
      filters: FILTERS,
    })
    expect(out.rows.length).toBe(2)
    for (const row of out.rows) {
      for (const [key, value] of Object.entries(row)) {
        if (typeof value === 'number') {
          expect(Number.isNaN(value), `${key} não deve ser NaN`).toBe(false)
          expect(value).toBe(0)
        }
      }
    }
  })
})

describe('computeSellers — arredondamento e ordenação', () => {
  it('pipelineValue e revenue arredondam para 2 casas; null vira 0', () => {
    const out = computeSellers({
      deals: [
        deal({ ownerId: 'A', stageType: 'open', value: 10.005 }),
        deal({ ownerId: 'A', stageType: 'open', value: null }),
        deal({
          ownerId: 'A',
          stageType: 'won',
          value: 33.333,
          createdAt: '2026-09-01T10:00:00Z',
          closedAt: '2026-09-11T10:00:00Z',
        }),
      ],
      activities: [],
      ownerNames: { A: 'Ana' },
      filters: FILTERS,
    })
    const a = out.rows.find((r) => r.ownerId === 'A')!
    expect(a.pipelineValue).toBe(10.01)
    expect(a.revenue).toBe(33.33)
    expect(a.averageTicket).toBe(33.33)
  })

  it('desempate: revenue igual → pipelineValue desc, depois ownerName asc', () => {
    const out = computeSellers({
      deals: [
        deal({ ownerId: 'A', stageType: 'open', value: 100 }),
        deal({ ownerId: 'B', stageType: 'open', value: 500 }),
        deal({ ownerId: 'C', stageType: 'open', value: 500 }),
      ],
      activities: [],
      ownerNames: { A: 'Ana', B: 'Bruno', C: 'Carla' },
      filters: FILTERS,
    })
    expect(out.rows.map((r) => r.ownerId)).toEqual(['B', 'C', 'A'])
  })
})
