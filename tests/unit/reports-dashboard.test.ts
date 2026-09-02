import { describe, it, expect } from 'vitest'
import type { ReportFilters } from '@/lib/reports/shared'
import {
  computeDashboard,
  type DashboardDealRow,
  type DashboardActivityRow,
} from '@/lib/reports/dashboard'

// Período: agosto/2026 (31 dias → chooseBucket = 'day', 31 buckets diários).
const PERIOD = { start: new Date(2026, 7, 1), end: new Date(2026, 7, 31, 23, 59, 59) }
const PREVIOUS = { start: new Date(2026, 6, 1), end: new Date(2026, 6, 31, 23, 59, 59) }

const filters = (): ReportFilters => ({
  period: { start: new Date(PERIOD.start), end: new Date(PERIOD.end) },
  previousPeriod: { start: new Date(PREVIOUS.start), end: new Date(PREVIOUS.end) },
  ownerIds: null,
  pipelineId: null,
  orgWide: true,
})

// Dataset "normal" do período corrente.
const CURRENT_DEALS: DashboardDealRow[] = [
  // 2 ganhos no período
  { id: 'A', value: 1000, createdAt: '2026-08-01T12:00:00', closedAt: '2026-08-11T12:00:00', stageType: 'won', probability: null, stageProbability: 100 },
  { id: 'B', value: 3000, createdAt: '2026-08-05T12:00:00', closedAt: '2026-08-09T12:00:00', stageType: 'won', probability: null, stageProbability: 100 },
  // 1 perdido no período
  { id: 'C', value: 500, createdAt: '2026-08-02T12:00:00', closedAt: '2026-08-20T12:00:00', stageType: 'lost', probability: null, stageProbability: 0 },
  // 3 abertos (snapshot, sem filtro de data)
  { id: 'D', value: 2000, createdAt: '2026-08-10T12:00:00', closedAt: null, stageType: 'open', probability: 25, stageProbability: 50 }, // efetiva 25 → 500
  { id: 'E', value: 4000, createdAt: '2026-08-15T12:00:00', closedAt: null, stageType: 'open', probability: null, stageProbability: 40 }, // efetiva 40 → 1600
  { id: 'F', value: 1000, createdAt: '2026-08-16T12:00:00', closedAt: null, stageType: 'open', probability: null, stageProbability: null }, // sem prob → pula no forecast
]

const CURRENT_ACTIVITIES: DashboardActivityRow[] = [
  { id: 'act1', occurredAt: '2026-08-03T12:00:00' },
  { id: 'act2', occurredAt: '2026-08-10T12:00:00' },
  { id: 'act3', occurredAt: '2026-07-15T12:00:00' }, // fora do período
]

describe('computeDashboard — caso normal', () => {
  const out = computeDashboard({
    current: { deals: CURRENT_DEALS, activities: CURRENT_ACTIVITIES },
    previous: { deals: [], activities: [] },
    filters: filters(),
  })

  it('KPIs calculados à mão', () => {
    expect(out.kpis).toEqual({
      dealsCreated: 6,
      dealsWon: 2,
      dealsLost: 1,
      revenueWon: 4000,
      pipelineValue: 7000, // 2000 + 4000 + 1000 (F entra no pipeline mesmo sem prob)
      averageTicket: 2000, // 4000 / 2
      conversionRate: 66.7, // 2 / 3
      averageCycleDays: 7, // média de 10 e 4
      activities: 2,
      weightedForecast: 2100, // 500 + 1600 (F pulado: prob efetiva null)
    })
  })

  it('revenueSeries: 31 buckets diários, receita ganha por dia', () => {
    expect(out.revenueSeries).toHaveLength(31)
    const total = out.revenueSeries.reduce((s, b) => s + b.value, 0)
    expect(total).toBe(4000)
    expect(out.revenueSeries.find((b) => b.label === '09/08')?.value).toBe(3000)
    expect(out.revenueSeries.find((b) => b.label === '11/08')?.value).toBe(1000)
    expect(out.revenueSeries.find((b) => b.label === '01/08')?.value).toBe(0)
  })

  it('deltas são null quando o período anterior está vazio', () => {
    for (const key of Object.keys(out.deltas) as (keyof typeof out.deltas)[]) {
      expect(out.deltas[key]).toBeNull()
    }
  })
})

describe('computeDashboard — período vazio', () => {
  const out = computeDashboard({
    current: { deals: [], activities: [] },
    previous: { deals: [], activities: [] },
    filters: filters(),
  })

  it('todos os KPIs zerados', () => {
    for (const v of Object.values(out.kpis)) expect(v).toBe(0)
  })

  it('todos os deltas null', () => {
    for (const v of Object.values(out.deltas)) expect(v).toBeNull()
  })

  it('revenueSeries com todos os buckets zerados', () => {
    expect(out.revenueSeries).toHaveLength(31)
    expect(out.revenueSeries.every((b) => b.value === 0)).toBe(true)
  })
})

describe('computeDashboard — sem negócios ganhos', () => {
  const out = computeDashboard({
    current: {
      deals: [
        { id: 'C', value: 500, createdAt: '2026-08-02T12:00:00', closedAt: '2026-08-20T12:00:00', stageType: 'lost', probability: null, stageProbability: 0 },
        { id: 'D', value: 2000, createdAt: '2026-08-10T12:00:00', closedAt: null, stageType: 'open', probability: 30, stageProbability: null },
      ],
      activities: [],
    },
    previous: { deals: [], activities: [] },
    filters: filters(),
  })

  it('averageTicket 0 e conversionRate 0 quando dealsWon === 0', () => {
    expect(out.kpis.dealsWon).toBe(0)
    expect(out.kpis.revenueWon).toBe(0)
    expect(out.kpis.averageTicket).toBe(0)
    expect(out.kpis.conversionRate).toBe(0)
  })
})

describe('computeDashboard — deltas', () => {
  it('delta real quando o período anterior tem dados', () => {
    const out = computeDashboard({
      current: { deals: CURRENT_DEALS, activities: CURRENT_ACTIVITIES },
      previous: {
        deals: [
          { id: 'P1', value: 2000, createdAt: '2026-07-01T12:00:00', closedAt: '2026-07-10T12:00:00', stageType: 'won', probability: null, stageProbability: 100 },
        ],
        activities: [{ id: 'pAct', occurredAt: '2026-07-05T12:00:00' }],
      },
      filters: filters(),
    })
    expect(out.deltas.revenueWon).toBe(100) // 4000 vs 2000 → +100%
    expect(out.deltas.dealsWon).toBe(100) // 2 vs 1 → +100%
    expect(out.deltas.activities).toBe(100) // 2 vs 1 → +100%
  })

  it('delta null quando o KPI anterior é 0 (evita Infinity)', () => {
    const out = computeDashboard({
      current: { deals: CURRENT_DEALS, activities: CURRENT_ACTIVITIES },
      previous: {
        deals: [
          { id: 'P1', value: 1000, createdAt: '2026-07-01T12:00:00', closedAt: '2026-07-10T12:00:00', stageType: 'lost', probability: null, stageProbability: 0 },
        ],
        activities: [],
      },
      filters: filters(),
    })
    expect(out.deltas.revenueWon).toBeNull() // previous revenueWon = 0
    expect(out.deltas.dealsWon).toBeNull() // previous dealsWon = 0
    expect(out.deltas.dealsLost).toBe(0) // 1 (atual, deal C) vs 1 (anterior, P1) → 0%
  })

  it('KPIs de snapshot (pipelineValue/weightedForecast) nunca têm delta', () => {
    // Regressão da revisão final da Fase 7: o SELECT traz o snapshot de abertos só para o
    // período atual; no anterior vêm apenas os abertos criados/fechados naquela janela.
    // Comparar os dois inflava o Δ% sistematicamente — agora é `null` ("—" no card).
    const out = computeDashboard({
      current: { deals: CURRENT_DEALS, activities: CURRENT_ACTIVITIES },
      previous: {
        deals: [
          { id: 'P1', value: 1000, createdAt: '2026-07-01T12:00:00', closedAt: null, stageType: 'open', probability: 50, stageProbability: 50 },
        ],
        activities: [],
      },
      filters: filters(),
    })
    expect(out.kpis.pipelineValue).toBeGreaterThan(0)
    expect(out.deltas.pipelineValue).toBeNull()
    expect(out.deltas.weightedForecast).toBeNull()
  })
})

describe('computeDashboard — weightedForecast', () => {
  it('pula negócios abertos sem probabilidade efetiva', () => {
    const out = computeDashboard({
      current: {
        deals: [
          { id: 'X', value: 1000, createdAt: '2026-08-01T12:00:00', closedAt: null, stageType: 'open', probability: null, stageProbability: null },
          { id: 'Y', value: 1000, createdAt: '2026-08-01T12:00:00', closedAt: null, stageType: 'open', probability: 0, stageProbability: 90 },
        ],
        activities: [],
      },
      previous: { deals: [], activities: [] },
      filters: filters(),
    })
    // X pulado (prob efetiva null); Y usa a prob 0 do negócio → 0
    expect(out.kpis.weightedForecast).toBe(0)
    expect(out.kpis.pipelineValue).toBe(2000)
  })
})
