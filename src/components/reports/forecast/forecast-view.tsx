'use client'

import type { ForecastResult } from '@/lib/reports/forecast'
import { KpiCard } from '@/components/reports/kpi-card'
import { GroupedBar } from '@/components/reports/charts/grouped-bar'
import { toCsv, downloadCsv } from '@/lib/csv'
import { getLocalDateISO } from '@/lib/dates'

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
})
const integerFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })

const brl = (n: number) => currencyFormatter.format(n)

export function ForecastView({ result }: { result: ForecastResult }) {
  const { totals, byOwner, byMonth, unprobabilized } = result

  function handleExportCsv() {
    const csv = toCsv(byOwner, [
      { header: 'Vendedor', value: (o) => o.ownerName },
      { header: 'Pipeline total', value: (o) => brl(o.pipelineTotal) },
      { header: 'Ponderado', value: (o) => brl(o.weighted) },
      { header: 'Fechado', value: (o) => brl(o.closed) },
    ])
    downloadCsv(`forecast-${getLocalDateISO()}.csv`, csv)
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button type="button" onClick={handleExportCsv} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
          Exportar CSV
        </button>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Pipeline total" value={brl(totals.pipelineTotal)} />
        <KpiCard title="Pipeline ponderado" value={brl(totals.weighted)} />
        <KpiCard title="Negócios prováveis" value={brl(totals.likely)} />
        <KpiCard title="Fechado no período" value={brl(totals.closed)} />
      </div>

      {unprobabilized > 0 && (
        <p className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-2 text-xs text-gray-500">
          {integerFormatter.format(unprobabilized)}{' '}
          {unprobabilized === 1
            ? 'negócio sem probabilidade definida não entra'
            : 'negócios sem probabilidade definida não entram'}{' '}
          no ponderado.
        </p>
      )}

      <div className="overflow-x-auto rounded-lg border border-gray-200">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left text-gray-500">
              <th className="px-4 py-2 font-medium">Vendedor</th>
              <th className="px-4 py-2 text-right font-medium">Pipeline total</th>
              <th className="px-4 py-2 text-right font-medium">Ponderado</th>
              <th className="px-4 py-2 text-right font-medium">Fechado</th>
            </tr>
          </thead>
          <tbody>
            {byOwner.map((owner) => (
              <tr
                key={owner.ownerId ?? 'sem-responsavel'}
                className="border-b border-gray-100 last:border-0"
              >
                <td className="px-4 py-2 text-gray-900">{owner.ownerName}</td>
                <td className="px-4 py-2 text-right tabular-nums text-gray-900">
                  {brl(owner.pipelineTotal)}
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-gray-600">
                  {brl(owner.weighted)}
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-gray-600">
                  {brl(owner.closed)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-lg border border-gray-200 p-4">
        <h2 className="mb-3 text-sm font-medium text-gray-700">Previsto vs. fechado por mês</h2>
        <GroupedBar
          groups={byMonth.map((m) => ({
            label: m.label,
            series: [
              { name: 'Previsto (ponderado)', value: m.weighted },
              { name: 'Fechado', value: m.closed },
            ],
          }))}
          valueFormat={brl}
          ariaLabel="Previsto vs. fechado por mês"
        />
      </div>
    </div>
  )
}
