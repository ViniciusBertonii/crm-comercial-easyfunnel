'use client'

import { useState } from 'react'
import type { LossesResult } from '@/lib/reports/losses'
import { TimeSeries } from '@/components/reports/charts/time-series'
import { cn } from '@/lib/utils'
import { toCsv, downloadCsv } from '@/lib/csv'
import { getLocalDateISO } from '@/lib/dates'

// §47: uma linha por motivo de perda (Motivo, Quantidade, Valor perdido). Cada
// linha expande para duas mini-listas: "Por vendedor" e "Por etapa" de origem.
// Sem ranking/pódio — comparação plana.

type Row = LossesResult['rows'][number]

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
})
const brl = (n: number) => currencyFormatter.format(n)

const COLUMNS: { label: string; align: 'left' | 'right' }[] = [
  { label: 'Motivo', align: 'left' },
  { label: 'Quantidade', align: 'right' },
  { label: 'Valor perdido', align: 'right' },
]

export function LossesView({ result }: { result: LossesResult }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  function toggle(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function handleExportCsv() {
    const csv = toCsv(result.rows, [
      { header: 'Motivo', value: (r) => r.label },
      { header: 'Quantidade', value: (r) => r.count },
      { header: 'Valor perdido', value: (r) => brl(r.lostValue) },
    ])
    downloadCsv(`perdas-${getLocalDateISO()}.csv`, csv)
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" onClick={handleExportCsv} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
          Exportar CSV
        </button>
      </div>
      <TimeSeries
        data={result.monthly.map((m) => ({ label: m.label, value: m.lostValue }))}
        valueFormat={brl}
        ariaLabel="Valor perdido por mês"
      />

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
              const key = row.lossReasonId ?? 'null'
              return (
                <ReasonRow
                  key={key}
                  row={row}
                  isOpen={expanded.has(key)}
                  onToggle={() => toggle(key)}
                />
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function ReasonRow({
  row,
  isOpen,
  onToggle,
}: {
  row: Row
  isOpen: boolean
  onToggle: () => void
}) {
  return (
    <>
      <tr className="border-b border-gray-100 last:border-0">
        <td className="px-4 py-2 text-gray-900">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={isOpen}
            className="inline-flex items-center gap-1.5 hover:text-gray-600"
          >
            <span aria-hidden="true" className="text-xs text-gray-400">
              {isOpen ? '▾' : '▸'}
            </span>
            {row.label}
          </button>
        </td>
        <td className="px-4 py-2 text-right tabular-nums text-gray-600">{row.count}</td>
        <td className="px-4 py-2 text-right tabular-nums text-gray-600">{brl(row.lostValue)}</td>
      </tr>
      {isOpen && (
        <tr className="border-b border-gray-100 bg-gray-50/50">
          <td colSpan={3} className="px-4 py-3 pl-10">
            <div className="grid gap-6 sm:grid-cols-2">
              <Breakdown
                title="Por vendedor"
                items={row.byOwner.map((o) => ({ name: o.ownerName, count: o.count }))}
              />
              <Breakdown
                title="Por etapa"
                items={row.byStage.map((s) => ({ name: s.stageName, count: s.count }))}
              />
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

function Breakdown({
  title,
  items,
}: {
  title: string
  items: { name: string; count: number }[]
}) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-400">{title}</p>
      <ul className="space-y-0.5">
        {items.map((item) => (
          <li key={item.name} className="flex justify-between gap-4 text-gray-600">
            <span>{item.name}</span>
            <span className="tabular-nums">{item.count}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
