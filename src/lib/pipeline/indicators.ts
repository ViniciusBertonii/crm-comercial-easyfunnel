import { isDealStalled, type BoardDeal } from './board'
import type { ForecastResult } from '@/lib/reports/forecast'
import type { FunnelResult } from '@/lib/reports/funnel'

/**
 * Os quatro indicadores do cabeçalho do quadro (spec C.1).
 *
 * Nada aqui recalcula valor ou conversão: `Em aberto` e `Previsão` saem de
 * `computeForecast`, `Conversão geral` e os encaixes saem de `computeFunnel`.
 * Só `Travados` é somado aqui, e a partir do mesmo predicado que acende o
 * friso do cartão — o número do topo tem que explicar os frisos do quadro.
 */

export type BoardIndicators = {
  openValue: number
  forecastWeighted: number
  /** `null` quando não há histórico suficiente — a UI mostra "—", nunca "0%". */
  overallConversionPct: number | null
  stalledValue: number
  stalledCount: number
}

export function computeBoardIndicators(input: {
  forecast: ForecastResult
  funnel: FunnelResult
  /** Só os negócios das etapas abertas do pipeline exibido. */
  openDeals: BoardDeal[]
}): BoardIndicators {
  const { forecast, funnel, openDeals } = input

  const stalled = openDeals.filter((d) => isDealStalled(d.reasons))

  const steps = funnel.steps
  const overallConversionPct =
    steps.length < 2 || steps[0].count === 0 ? null : steps[steps.length - 1].pctOfTop

  return {
    openValue: forecast.totals.pipelineTotal,
    forecastWeighted: forecast.totals.weighted,
    overallConversionPct,
    stalledValue: stalled.reduce((sum, d) => sum + (d.value ?? 0), 0),
    stalledCount: stalled.length,
  }
}

/**
 * Conversão no encaixe entre etapas consecutivas: a fração que passou da etapa
 * anterior para esta. É o complemento da queda que `computeFunnel` já calcula —
 * `null` na primeira etapa e sempre que a etapa anterior não teve entradas no
 * período (a UI mostra "—", nunca "0%").
 *
 * `dropoffPct` compara contagens INDEPENDENTES de entrada por etapa nos últimos
 * 90 dias (quantos negócios entraram na etapa anterior vs. nesta), não o mesmo
 * lote de negócios avançando — negócios podem ser criados direto numa etapa do
 * meio do funil. Quando mais negócios entraram nesta etapa do que na anterior,
 * `dropoffPct` fica negativo e o complemento passaria de 100% (ex.: 166,7%).
 * Isso não é uma conversão de verdade — não existe "mais de 100% dos negócios
 * avançaram" —, então devolvemos `null` (a UI já mostra "—" nesse caso) em vez
 * de exibir um número que confundiria quem está vendo o quadro, ou de forçar
 * um teto arbitrário de 100% que inventaria um valor que não aconteceu.
 */
export function stageEntryConversions(funnel: FunnelResult): (number | null)[] {
  return funnel.steps.map((step) => {
    if (step.dropoffPct === null) return null
    const pct = Math.round((100 - step.dropoffPct) * 10) / 10
    return pct > 100 ? null : pct
  })
}
