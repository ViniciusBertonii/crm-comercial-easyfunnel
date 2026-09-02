import { describe, it, expect } from 'vitest'
import {
  computeSources,
  type SourcesLeadRow,
  type SourcesDealRow,
} from '@/lib/reports/sources'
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

function lead(over: Partial<SourcesLeadRow>): SourcesLeadRow {
  return { source: null, campaign: null, createdAt: '2026-09-10T10:00:00Z', ...over }
}

function deal(over: Partial<SourcesDealRow>): SourcesDealRow {
  return {
    source: null,
    value: null,
    stageType: 'open',
    createdAt: '2026-09-10T10:00:00Z',
    closedAt: null,
    ...over,
  }
}

describe('computeSources — caso base com três origens', () => {
  const leads: SourcesLeadRow[] = [
    lead({ source: 'Instagram', campaign: 'promo-A' }),
    lead({ source: 'Instagram', campaign: 'promo-A' }),
    lead({ source: 'Instagram', campaign: 'promo-B' }),
    lead({ source: 'Google Ads', campaign: null }),
    lead({ source: null }),
  ]
  const deals: SourcesDealRow[] = [
    deal({ source: 'Instagram', stageType: 'open', value: 1000 }),
    deal({
      source: 'Instagram',
      stageType: 'won',
      value: 5000,
      createdAt: '2026-09-02T10:00:00Z',
      closedAt: '2026-09-20T10:00:00Z',
    }),
    deal({ source: 'Google Ads', stageType: 'open', value: 300 }),
  ]
  const out = computeSources({ leads, deals, filters: FILTERS })
  const insta = out.rows.find((r) => r.source === 'Instagram')!
  const google = out.rows.find((r) => r.source === 'Google Ads')!

  it('Instagram: métricas completas', () => {
    expect(insta.leads).toBe(3)
    expect(insta.opportunities).toBe(2)
    expect(insta.won).toBe(1)
    expect(insta.revenue).toBe(5000)
    expect(insta.conversionRate).toBe(50)
    expect(insta.averageTicket).toBe(5000)
    expect(insta.campaigns).toEqual([
      { campaign: 'promo-A', leads: 2 },
      { campaign: 'promo-B', leads: 1 },
    ])
  })

  it('Google Ads: sem campanhas', () => {
    expect(google.leads).toBe(1)
    expect(google.opportunities).toBe(1)
    expect(google.won).toBe(0)
    expect(google.campaigns).toEqual([])
  })

  it("origem null vira linha 'Sem origem'", () => {
    const semOrigem = out.rows.find((r) => r.source === 'Sem origem')
    expect(semOrigem).toBeDefined()
    expect(semOrigem!.leads).toBe(1)
  })

  it('ordena por revenue desc: Instagram primeiro', () => {
    expect(out.rows[0].source).toBe('Instagram')
  })
})

describe('computeSources — won criado antes do período', () => {
  it('deal won criado ANTES do período mas fechado NO período conta em won/revenue', () => {
    const out = computeSources({
      leads: [],
      deals: [
        deal({
          source: 'Instagram',
          stageType: 'open',
          value: 100,
          createdAt: '2026-09-05T10:00:00Z',
        }),
        deal({
          source: 'Instagram',
          stageType: 'won',
          value: 8000,
          createdAt: '2026-07-01T10:00:00Z',
          closedAt: '2026-09-15T10:00:00Z',
        }),
        deal({
          source: 'Instagram',
          stageType: 'won',
          value: 2000,
          createdAt: '2026-06-01T10:00:00Z',
          closedAt: '2026-09-18T10:00:00Z',
        }),
      ],
      filters: FILTERS,
    })
    const insta = out.rows.find((r) => r.source === 'Instagram')!
    expect(insta.opportunities).toBe(1)
    expect(insta.won).toBe(2)
    expect(insta.revenue).toBe(10000)
    expect(insta.won).toBeGreaterThan(insta.opportunities)
  })
})

describe('computeSources — filtro de período', () => {
  it('origem só com linhas fora do período não gera row', () => {
    const out = computeSources({
      leads: [lead({ source: 'Antiga', createdAt: '2026-07-10T10:00:00Z' })],
      deals: [
        deal({ source: 'Antiga', stageType: 'open', createdAt: '2026-07-10T10:00:00Z' }),
        deal({
          source: 'Antiga',
          stageType: 'won',
          value: 500,
          createdAt: '2026-07-01T10:00:00Z',
          closedAt: '2026-07-20T10:00:00Z',
        }),
      ],
      filters: FILTERS,
    })
    expect(out.rows.some((r) => r.source === 'Antiga')).toBe(false)
  })

  it('origem cujo ÚNICO evento no período é um negócio ganho ainda gera row com a receita', () => {
    // Regressão da revisão final da Fase 7: o universo de origens era montado só com
    // leads/negócios CRIADOS no período, então um negócio criado antes e ganho dentro
    // sumia junto com a receita — o caso comum em ciclo de venda longo.
    const out = computeSources({
      leads: [],
      deals: [
        deal({
          source: 'Google Ads',
          stageType: 'won',
          value: 50000,
          createdAt: '2026-07-01T10:00:00Z',
          closedAt: '2026-09-18T10:00:00Z',
        }),
      ],
      filters: FILTERS,
    })
    const row = out.rows.find((r) => r.source === 'Google Ads')
    expect(row).toBeDefined()
    expect(row!.won).toBe(1)
    expect(row!.revenue).toBe(50000)
    expect(row!.leads).toBe(0)
    expect(row!.opportunities).toBe(0)
    expect(row!.conversionRate).toBe(0) // sem oportunidades no período — sem divisão por zero
    expect(row!.averageTicket).toBe(50000)
  })
})

describe('computeSources — normalização de origem', () => {
  it('origem com espaços ("  Site ") agrupa com "Site"', () => {
    const out = computeSources({
      leads: [lead({ source: '  Site ' }), lead({ source: 'Site' })],
      deals: [],
      filters: FILTERS,
    })
    const site = out.rows.filter((r) => r.source === 'Site')
    expect(site.length).toBe(1)
    expect(site[0].leads).toBe(2)
  })
})

describe('computeSources — vazio', () => {
  it('inputs vazios → rows: [], sem NaN', () => {
    const out = computeSources({ leads: [], deals: [], filters: FILTERS })
    expect(out.rows).toEqual([])
  })
})
