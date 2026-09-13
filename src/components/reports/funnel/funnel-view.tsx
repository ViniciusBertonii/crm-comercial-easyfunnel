'use client'

import type { FunnelResult } from '@/lib/reports/funnel'
import { FunnelChart } from '@/components/reports/charts/funnel-chart'
import { toCsv, downloadCsv } from '@/lib/csv'
import { getLocalDateISO } from '@/lib/dates'

const integerFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const percentFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })

const pct = (n: number) => `${percentFormatter.format(n)}%`

export function FunnelView({ result }: { result: FunnelResult }) {
  function handleExportCsv() {
    const csv = toCsv(result.steps, [
      { header: 'Etapa', value: (s) => s.label },
      { header: 'Quantidade', value: (s) => integerFormatter.format(s.count) },
      { header: '% do topo', value: (s) => pct(s.pctOfTop) },
      { header: '% de perda', value: (s) => (s.dropoffPct === null ? '' : pct(s.dropoffPct)) },
    ])
    downloadCsv(`funil-${getLocalDateISO()}.csv`, csv)
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button type="button" onClick={handleExportCsv} className="rounded-md border border-linha px-3 py-1.5 text-sm text-texto hover:bg-superficie-2">
          Exportar CSV
        </button>
      </div>
      <div className="rounded-lg border border-linha p-4">
        <h2 className="mb-3 text-sm font-medium text-texto">Funil de conversão</h2>
        <FunnelChart steps={result.steps} ariaLabel="Funil de conversão" />
      </div>

      <div className="overflow-x-auto rounded-lg border border-linha">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-linha text-left text-texto-suave">
              <th className="px-4 py-2 font-medium">Etapa</th>
              <th className="px-4 py-2 text-right font-medium">Quantidade</th>
              <th className="px-4 py-2 text-right font-medium">% do topo</th>
              <th className="px-4 py-2 text-right font-medium">% de perda</th>
            </tr>
          </thead>
          <tbody>
            {result.steps.map((step, index) => (
              <tr
                key={`${step.label}-${index}`}
                className="border-b border-linha last:border-0"
              >
                <td className="px-4 py-2 text-texto-forte">{step.label}</td>
                <td className="px-4 py-2 text-right tabular-nums text-texto-forte">
                  {integerFormatter.format(step.count)}
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-texto-suave">
                  {pct(step.pctOfTop)}
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-texto-suave">
                  {step.dropoffPct === null ? '—' : pct(step.dropoffPct)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
