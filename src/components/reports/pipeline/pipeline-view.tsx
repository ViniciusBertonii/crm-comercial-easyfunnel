'use client'

import type { PipelineResult } from '@/lib/reports/pipeline'
import { StackedValueBar } from '@/components/reports/charts/stacked-value-bar'
import { toCsv, downloadCsv } from '@/lib/csv'
import { getLocalDateISO } from '@/lib/dates'

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
})
const integerFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const decimalFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })

const brl = (n: number) => currencyFormatter.format(n)

export function PipelineView({ result }: { result: PipelineResult }) {
  const { stages, stuckThresholdDays } = result

  function handleExportCsv() {
    const csv = toCsv(stages, [
      { header: 'Etapa', value: (s) => s.stageName },
      { header: 'Valor total', value: (s) => brl(s.totalValue) },
      { header: 'Nº negócios', value: (s) => integerFormatter.format(s.dealCount) },
      { header: 'Tempo médio na etapa', value: (s) => `${decimalFormatter.format(s.avgDaysInStage)} dias` },
      { header: `Parados > ${stuckThresholdDays} dias`, value: (s) => integerFormatter.format(s.stuckCount) },
    ])
    downloadCsv(`pipeline-${getLocalDateISO()}.csv`, csv)
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button type="button" onClick={handleExportCsv} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
          Exportar CSV
        </button>
      </div>
      <div className="rounded-lg border border-gray-200 p-4">
        <h2 className="mb-3 text-sm font-medium text-gray-700">Valor em aberto por etapa</h2>
        <StackedValueBar
          segments={stages.map((s) => ({ label: s.stageName, value: s.totalValue }))}
          valueFormat={brl}
          ariaLabel="Valor por etapa"
        />
      </div>

      <div className="overflow-x-auto rounded-lg border border-gray-200">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left text-gray-500">
              <th className="px-4 py-2 font-medium">Etapa</th>
              <th className="px-4 py-2 text-right font-medium">Valor total</th>
              <th className="px-4 py-2 text-right font-medium">Nº negócios</th>
              <th className="px-4 py-2 text-right font-medium">Tempo médio na etapa</th>
              <th className="px-4 py-2 text-right font-medium">
                Parados &gt; {stuckThresholdDays} dias
              </th>
            </tr>
          </thead>
          <tbody>
            {stages.map((stage) => (
              <tr
                key={stage.stageId}
                className="border-b border-gray-100 last:border-0"
              >
                <td className="px-4 py-2 text-gray-900">{stage.stageName}</td>
                <td className="px-4 py-2 text-right tabular-nums text-gray-900">
                  {brl(stage.totalValue)}
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-gray-900">
                  {integerFormatter.format(stage.dealCount)}
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-gray-600">
                  {decimalFormatter.format(stage.avgDaysInStage)} dias
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-gray-600">
                  {integerFormatter.format(stage.stuckCount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
