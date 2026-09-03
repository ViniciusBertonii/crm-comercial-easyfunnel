'use client'

import { useState } from 'react'
import type { SellersResultWithGoals } from '@/server/reports/sellers'
import { cn } from '@/lib/utils'
import { toCsv, downloadCsv } from '@/lib/csv'
import { getLocalDateISO } from '@/lib/dates'

// §45 "não criar apenas ranking": sem pódio, medalha ou selo de #1 — a tabela é
// uma comparação plana e TODA coluna é ordenável de forma independente.

type Row = SellersResultWithGoals['rows'][number]
type SortKey = keyof Omit<Row, 'ownerId'>
type SortDir = 'asc' | 'desc'

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
})
const decimalFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
const brl = (n: number) => currencyFormatter.format(n)

type Column = {
  key: SortKey
  label: string
  align: 'left' | 'right'
  render: (row: Row) => string
}

const COLUMNS: Column[] = [
  { key: 'ownerName', label: 'Vendedor', align: 'left', render: (r) => r.ownerName },
  { key: 'opportunities', label: 'Oportunidades', align: 'right', render: (r) => String(r.opportunities) },
  { key: 'pipelineValue', label: 'Valor de pipeline', align: 'right', render: (r) => brl(r.pipelineValue) },
  { key: 'sales', label: 'Vendas', align: 'right', render: (r) => String(r.sales) },
  { key: 'revenue', label: 'Receita', align: 'right', render: (r) => brl(r.revenue) },
  {
    key: 'conversionRate',
    label: 'Conversão',
    align: 'right',
    render: (r) => `${decimalFormatter.format(r.conversionRate)}%`,
  },
  { key: 'averageTicket', label: 'Ticket médio', align: 'right', render: (r) => brl(r.averageTicket) },
  { key: 'activities', label: 'Atividades', align: 'right', render: (r) => String(r.activities) },
  {
    key: 'averageCycleDays',
    label: 'Ciclo médio',
    align: 'right',
    render: (r) => `${decimalFormatter.format(r.averageCycleDays)} dias`,
  },
  { key: 'losses', label: 'Perdas', align: 'right', render: (r) => String(r.losses) },
  {
    key: 'goalPct',
    label: '% da meta atual',
    align: 'right',
    render: (r) => (r.goalPct === null ? '—' : `${decimalFormatter.format(r.goalPct)}%`),
  },
]

export function SellersView({ result }: { result: SellersResultWithGoals }) {
  // `null` = ordem do servidor (receita desc). Clicar num cabeçalho ordena por
  // aquela coluna; reclicar inverte a direção.
  const [sortKey, setSortKey] = useState<SortKey | null>(null)
  const [sortDir, setSortDir] = useState<SortDir>('desc')

  function handleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'))
      return
    }
    setSortKey(key)
    setSortDir(key === 'ownerName' ? 'asc' : 'desc')
  }

  const rows = sortKey
    ? [...result.rows].sort((a, b) => {
        const cmp =
          sortKey === 'ownerName'
            ? a.ownerName.localeCompare(b.ownerName, 'pt-BR')
            : ((a[sortKey] as number | null) ?? -Infinity) - ((b[sortKey] as number | null) ?? -Infinity)
        return sortDir === 'asc' ? cmp : -cmp
      })
    : result.rows

  function handleExportCsv() {
    const csv = toCsv(rows, COLUMNS.map((c) => ({ header: c.label, value: c.render })))
    downloadCsv(`vendedores-${getLocalDateISO()}.csv`, csv)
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
              {COLUMNS.map((col) => {
                const isActive = sortKey === col.key
                return (
                  <th
                    key={col.key}
                    aria-sort={isActive ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                    className={cn('px-4 py-2 font-medium', col.align === 'right' && 'text-right')}
                  >
                    <button
                      type="button"
                      onClick={() => handleSort(col.key)}
                      className={cn(
                        'inline-flex items-center gap-1 hover:text-gray-700',
                        col.align === 'right' && 'flex-row-reverse',
                        isActive && 'text-gray-900',
                      )}
                    >
                      {col.label}
                      <span aria-hidden="true" className="text-xs">
                        {isActive ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                      </span>
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.ownerId ?? 'sem-responsavel'}
                className="border-b border-gray-100 last:border-0"
              >
                {COLUMNS.map((col) => (
                  <td
                    key={col.key}
                    className={cn(
                      'px-4 py-2',
                      col.key === 'ownerName' ? 'text-gray-900' : 'tabular-nums text-gray-600',
                      col.align === 'right' && 'text-right',
                    )}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
