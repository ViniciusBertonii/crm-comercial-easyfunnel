import { describe, it, expect } from 'vitest'
import {
  computePipeline,
  type PipelineOpenDealRow,
  type PipelineHistoryRow,
} from '@/lib/reports/pipeline'

const NOW = new Date('2026-08-31T12:00:00Z')

type StageInput = {
  stageId: string
  stageName: string
  position: number
  stageType: 'open' | 'won' | 'lost'
}

const STAGES: StageInput[] = [
  { stageId: 's3', stageName: 'Proposta', position: 2, stageType: 'open' },
  { stageId: 's1', stageName: 'Lead', position: 0, stageType: 'open' },
  { stageId: 's2', stageName: 'Qualificado', position: 1, stageType: 'open' },
  { stageId: 'won', stageName: 'Ganho', position: 3, stageType: 'won' },
  { stageId: 'lost', stageName: 'Perdido', position: 4, stageType: 'lost' },
]

/** `n` dias antes de NOW, como ISO string. */
function daysAgo(n: number): string {
  return new Date(NOW.getTime() - n * 86_400_000).toISOString()
}

describe('computePipeline — só etapas open, ordenadas por position', () => {
  const out = computePipeline({ stages: STAGES, openDeals: [], history: [], now: NOW })

  it('exclui won/lost e ordena por position asc', () => {
    expect(out.stages.map((s) => s.stageId)).toEqual(['s1', 's2', 's3'])
    expect(out.stages.map((s) => s.stageName)).toEqual(['Lead', 'Qualificado', 'Proposta'])
  })

  it('stuckThresholdDays é sempre 14', () => {
    expect(out.stuckThresholdDays).toBe(14)
  })
})

describe('computePipeline — totalValue e dealCount', () => {
  const openDeals: PipelineOpenDealRow[] = [
    { id: 'd1', value: 1000, stageId: 's1', stageEnteredAt: daysAgo(1) },
    { id: 'd2', value: 500, stageId: 's1', stageEnteredAt: daysAgo(2) },
    { id: 'd3', value: null, stageId: 's1', stageEnteredAt: daysAgo(3) },
    { id: 'd4', value: 2000, stageId: 's2', stageEnteredAt: daysAgo(1) },
  ]
  const out = computePipeline({ stages: STAGES, openDeals, history: [], now: NOW })

  it('soma value (null → 0) e conta os negócios da etapa', () => {
    const s1 = out.stages.find((s) => s.stageId === 's1')!
    expect(s1.totalValue).toBe(1500)
    expect(s1.dealCount).toBe(3)

    const s2 = out.stages.find((s) => s.stageId === 's2')!
    expect(s2.totalValue).toBe(2000)
    expect(s2.dealCount).toBe(1)

    const s3 = out.stages.find((s) => s.stageId === 's3')!
    expect(s3.totalValue).toBe(0)
    expect(s3.dealCount).toBe(0)
  })
})

describe('computePipeline — avgDaysInStage', () => {
  const history: PipelineHistoryRow[] = [
    { stageId: 's1', durationSeconds: 86_400 }, // 1 dia
    { stageId: 's1', durationSeconds: 259_200 }, // 3 dias
    { stageId: 's1', durationSeconds: null }, // ignorado
    { stageId: 's2', durationSeconds: 43_200 }, // 0.5 dia
  ]
  const out = computePipeline({ stages: STAGES, openDeals: [], history, now: NOW })

  it('média das durações fechadas em dias, 1 casa decimal, null ignorado', () => {
    expect(out.stages.find((s) => s.stageId === 's1')!.avgDaysInStage).toBe(2)
    expect(out.stages.find((s) => s.stageId === 's2')!.avgDaysInStage).toBe(0.5)
  })

  it('etapa sem histórico → avgDaysInStage 0', () => {
    expect(out.stages.find((s) => s.stageId === 's3')!.avgDaysInStage).toBe(0)
  })
})

describe('computePipeline — stuckCount', () => {
  const openDeals: PipelineOpenDealRow[] = [
    { id: 'old', value: 100, stageId: 's1', stageEnteredAt: daysAgo(20) },
    { id: 'fresh', value: 100, stageId: 's1', stageEnteredAt: daysAgo(10) },
    { id: 'edge', value: 100, stageId: 's1', stageEnteredAt: daysAgo(14) },
  ]
  const out = computePipeline({ stages: STAGES, openDeals, history: [], now: NOW })

  it('conta só quem passou de 14 dias na etapa', () => {
    expect(out.stages.find((s) => s.stageId === 's1')!.stuckCount).toBe(1)
  })
})

describe('computePipeline — inputs vazios', () => {
  it('cada etapa open zerada, sem NaN', () => {
    const out = computePipeline({ stages: STAGES, openDeals: [], history: [], now: NOW })
    expect(out.stages).toHaveLength(3)
    for (const s of out.stages) {
      expect(s.totalValue).toBe(0)
      expect(s.dealCount).toBe(0)
      expect(s.avgDaysInStage).toBe(0)
      expect(s.stuckCount).toBe(0)
      expect(Number.isNaN(s.avgDaysInStage)).toBe(false)
    }
  })

  it('sem etapas open → stages vazio', () => {
    const out = computePipeline({
      stages: [
        { stageId: 'won', stageName: 'Ganho', position: 0, stageType: 'won' },
        { stageId: 'lost', stageName: 'Perdido', position: 1, stageType: 'lost' },
      ],
      openDeals: [],
      history: [],
      now: NOW,
    })
    expect(out.stages).toEqual([])
    expect(out.stuckThresholdDays).toBe(14)
  })
})
