'use client'

import type { DashboardResult, DashboardKpis } from '@/lib/reports/dashboard'
import type { ReportFilters } from '@/lib/reports/shared'
import { KpiCard } from '@/components/reports/kpi-card'
import { TimeSeries } from '@/components/reports/charts/time-series'
import { toCsv, downloadCsv } from '@/lib/csv'
import { getLocalDateISO } from '@/lib/dates'

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
})
const integerFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const percentFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })

function formatBRL(value: number): string {
  return currencyFormatter.format(value)
}

type KpiKey = keyof DashboardKpis

const CARDS: { key: KpiKey; title: string; format: (n: number) => string }[] = [
  { key: 'dealsCreated', title: 'Negócios criados', format: (n) => integerFormatter.format(n) },
  { key: 'dealsWon', title: 'Negócios ganhos', format: (n) => integerFormatter.format(n) },
  { key: 'dealsLost', title: 'Negócios perdidos', format: (n) => integerFormatter.format(n) },
  { key: 'revenueWon', title: 'Receita ganha', format: formatBRL },
  { key: 'pipelineValue', title: 'Valor do pipeline', format: formatBRL },
  { key: 'averageTicket', title: 'Ticket médio', format: formatBRL },
  {
    key: 'conversionRate',
    title: 'Taxa de conversão',
    format: (n) => `${percentFormatter.format(n)}%`,
  },
  {
    key: 'averageCycleDays',
    title: 'Ciclo médio (dias)',
    format: (n) => `${integerFormatter.format(n)} dias`,
  },
  { key: 'activities', title: 'Atividades', format: (n) => integerFormatter.format(n) },
  { key: 'weightedForecast', title: 'Previsão ponderada', format: formatBRL },
]

export function DashboardView({
  result,
}: {
  result: DashboardResult
  filters: ReportFilters
}) {
  function handleExportCsv() {
    const csv = toCsv(CARDS, [
      { header: 'Indicador', value: (c) => c.title },
      { header: 'Valor', value: (c) => c.format(result.kpis[c.key]) },
    ])
    downloadCsv(`dashboard-${getLocalDateISO()}.csv`, csv)
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button type="button" onClick={handleExportCsv} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
          Exportar CSV
        </button>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {CARDS.map((card) => (
          <KpiCard
            key={card.key}
            title={card.title}
            value={card.format(result.kpis[card.key])}
            delta={result.deltas[card.key]}
          />
        ))}
      </div>

      <div className="rounded-lg border border-gray-200 p-4">
        <h2 className="mb-3 text-sm font-medium text-gray-700">Receita ganha no período</h2>
        <TimeSeries
          data={result.revenueSeries}
          valueFormat={formatBRL}
          height={240}
          ariaLabel="Receita ganha por período"
        />
      </div>
    </div>
  )
}
