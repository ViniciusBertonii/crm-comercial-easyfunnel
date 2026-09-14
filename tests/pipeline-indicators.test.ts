import { describe, expect, it } from 'vitest'
import { computeBoardIndicators, stageEntryConversions } from '@/lib/pipeline/indicators'
import type { BoardDeal } from '@/lib/pipeline/board'
import type { ForecastResult } from '@/lib/reports/forecast'
import type { FunnelResult } from '@/lib/reports/funnel'

const forecast: ForecastResult = {
  totals: { pipelineTotal: 114500, weighted: 41300, likely: 60000, closed: 22000 },
  byOwner: [],
  byMonth: [],
  unprobabilized: 0,
}

const funnel: FunnelResult = {
  steps: [
    { label: 'Entrada', count: 100, pctOfTop: 100, dropoffPct: null },
    { label: 'Qualificação', count: 60, pctOfTop: 60, dropoffPct: 40 },
    { label: 'Proposta', count: 30, pctOfTop: 30, dropoffPct: 50 },
  ],
}

function deal(over: Partial<BoardDeal> & { id: string }): BoardDeal {
  return {
    id: over.id, title: 'N', stageId: 's', clientName: 'C', value: 0, ownerName: null,
    stageEnteredAt: '2026-09-01T00:00:00.000Z', reasons: [], nextTask: null, unreadCount: 0, tags: [],
    ...over,
  }
}

describe('computeBoardIndicators', () => {
  it('tira Em aberto e Previsão do forecast, sem recalcular', () => {
    const result = computeBoardIndicators({ forecast, funnel, openDeals: [] })
    expect(result.openValue).toBe(114500)
    expect(result.forecastWeighted).toBe(41300)
  })

  it('usa o pctOfTop da última etapa aberta como conversão geral', () => {
    expect(computeBoardIndicators({ forecast, funnel, openDeals: [] }).overallConversionPct).toBe(30)
  })

  it('devolve null na conversão geral quando não há histórico no topo', () => {
    const vazio: FunnelResult = {
      steps: [
        { label: 'Entrada', count: 0, pctOfTop: 0, dropoffPct: null },
        { label: 'Proposta', count: 0, pctOfTop: 0, dropoffPct: null },
      ],
    }
    expect(computeBoardIndicators({ forecast, funnel: vazio, openDeals: [] }).overallConversionPct).toBeNull()
  })

  it('devolve null na conversão geral com menos de duas etapas', () => {
    const uma: FunnelResult = { steps: [{ label: 'Entrada', count: 9, pctOfTop: 100, dropoffPct: null }] }
    expect(computeBoardIndicators({ forecast, funnel: uma, openDeals: [] }).overallConversionPct).toBeNull()
  })

  it('soma valor e quantidade só dos abertos travados', () => {
    const result = computeBoardIndicators({
      forecast,
      funnel,
      openDeals: [
        deal({ id: 'a', value: 1000, reasons: ['stuck_in_stage'] }),
        deal({ id: 'b', value: 500, reasons: ['overdue_task'] }),
        deal({ id: 'c', value: 9000, reasons: ['closing_soon', 'no_upcoming_task'] }),
        deal({ id: 'd', value: null, reasons: ['no_recent_activity'] }),
      ],
    })
    expect(result.stalledValue).toBe(1500)
    expect(result.stalledCount).toBe(3)
  })
})

describe('stageEntryConversions', () => {
  it('devolve a conversão de cada encaixe como o complemento da queda', () => {
    expect(stageEntryConversions(funnel)).toEqual([null, 60, 50])
  })

  it('devolve null no encaixe cuja etapa anterior não teve entradas', () => {
    const semHistorico: FunnelResult = {
      steps: [
        { label: 'Entrada', count: 0, pctOfTop: 0, dropoffPct: null },
        { label: 'Proposta', count: 0, pctOfTop: 0, dropoffPct: null },
      ],
    }
    expect(stageEntryConversions(semHistorico)).toEqual([null, null])
  })

  it('devolve null quando a razão passaria de 100% (mais entradas na etapa que na anterior)', () => {
    // 10 negócios entraram na etapa anterior e 25 nesta — contagens independentes
    // de entrada, não o mesmo lote avançando (ex.: negócios criados direto no meio
    // do funil). O complemento da queda daria 250%, o que não é uma conversão real.
    const maisEntradasQueNaAnterior: FunnelResult = {
      steps: [
        { label: 'Entrada', count: 10, pctOfTop: 100, dropoffPct: null },
        { label: 'Qualificação', count: 25, pctOfTop: 250, dropoffPct: -150 },
      ],
    }
    expect(stageEntryConversions(maisEntradasQueNaAnterior)).toEqual([null, null])
  })

  it('mantém 100% quando a razão é exatamente 100 (nenhuma queda)', () => {
    const semQueda: FunnelResult = {
      steps: [
        { label: 'Entrada', count: 10, pctOfTop: 100, dropoffPct: null },
        { label: 'Qualificação', count: 10, pctOfTop: 100, dropoffPct: 0 },
      ],
    }
    expect(stageEntryConversions(semQueda)).toEqual([null, 100])
  })
})
