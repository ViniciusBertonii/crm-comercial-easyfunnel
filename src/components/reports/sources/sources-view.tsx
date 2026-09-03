'use client'

import { useState } from 'react'
import type { SourcesResult } from '@/lib/reports/sources'
import { cn } from '@/lib/utils'
import { toCsv, downloadCsv } from '@/lib/csv'
import { getLocalDateISO } from '@/lib/dates'

// §46: a tabela lista uma linha por origem; linhas com campanhas expandem para
// uma sub-lista de {campanha, leads}. Sem ranking/pódio — comparação plana.

type Row = SourcesResult['rows'][number]

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
})
const decimalFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
const brl = (n: number) => currencyFormatter.format(n)
const pct = (n: number) => `${decimalFormatter.format(n)}%`

const COLUMNS: { label: string; align: 'left' | 'right' }[] = [
  { label: 'Origem', align: 'left' },
  { label: 'Leads', align: 'right' },
  { label: 'Oportunidades', align: 'right' },
  { label: 'Ganhos', align: 'right' },
  { label: 'Receita', align: 'right' },
  { label: 'Conversão', align: 'right' },
  { label: 'Ticket médio', align: 'right' },
]

export function SourcesView({ result }: { result: SourcesResult }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  function toggle(source: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(source)) next.delete(source)
      else next.add(source)
      return next
    })
  }

  function handleExportCsv() {
    const csv = toCsv(result.rows, [
      { header: 'Origem', value: (r) => r.source },
      { header: 'Leads', value: (r) => r.leads },
      { header: 'Oportunidades', value: (r) => r.opportunities },
      { header: 'Ganhos', value: (r) => r.won },
      { header: 'Receita', value: (r) => brl(r.revenue) },
      { header: 'Conversão', value: (r) => pct(r.conversionRate) },
      { header: 'Ticket médio', value: (r) => brl(r.averageTicket) },
    ])
    downloadCsv(`origens-${getLocalDateISO()}.csv`, csv)
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button type="button" onClick={handleExportCsv} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
          Exportar CSV
        </button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-gray-200">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left text-gray-500">
              {COLUMNS.map((col) => (
                <th
                  key={col.label}
                  className={cn('px-4 py-2 font-medium', col.align === 'right' && 'text-right')}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row) => {
              const isExpandable = row.campaigns.length > 0
              const isOpen = expanded.has(row.source)
              return (
                <FragmentRow
                  key={row.source}
                  row={row}
                  isExpandable={isExpandable}
                  isOpen={isOpen}
                  onToggle={() => toggle(row.source)}
                />
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function FragmentRow({
  row,
  isExpandable,
  isOpen,
  onToggle,
}: {
  row: Row
  isExpandable: boolean
  isOpen: boolean
  onToggle: () => void
}) {
  return (
    <>
      <tr className="border-b border-gray-100 last:border-0">
        <td className="px-4 py-2 text-gray-900">
          {isExpandable ? (
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={isOpen}
              className="inline-flex items-center gap-1.5 hover:text-gray-600"
            >
              <span aria-hidden="true" className="text-xs text-gray-400">
                {isOpen ? '▾' : '▸'}
              </span>
              {row.source}
              <span className="text-xs text-gray-400">({row.campaigns.length})</span>
            </button>
          ) : (
            <span className="pl-5">{row.source}</span>
          )}
        </td>
        <td className="px-4 py-2 text-right tabular-nums text-gray-600">{row.leads}</td>
        <td className="px-4 py-2 text-right tabular-nums text-gray-600">{row.opportunities}</td>
        <td className="px-4 py-2 text-right tabular-nums text-gray-600">{row.won}</td>
        <td className="px-4 py-2 text-right tabular-nums text-gray-600">{brl(row.revenue)}</td>
        <td className="px-4 py-2 text-right tabular-nums text-gray-600">
          {pct(row.conversionRate)}
        </td>
        <td className="px-4 py-2 text-right tabular-nums text-gray-600">{brl(row.averageTicket)}</td>
      </tr>
      {isExpandable && isOpen &&
        row.campaigns.map((c) => (
          <tr key={`${row.source}::${c.campaign}`} className="border-b border-gray-100 bg-gray-50/50">
            <td className="px-4 py-1.5 pl-10 text-gray-600">{c.campaign}</td>
            <td className="px-4 py-1.5 text-right tabular-nums text-gray-500">{c.leads}</td>
            <td colSpan={5} />
          </tr>
        ))}
    </>
  )
}
