'use client'

import { useState } from 'react'
import { ChevronDown, ChevronUp, ArrowDown, ArrowUp } from 'lucide-react'
import {
  Popover, PopoverContent, PopoverTrigger,
} from '@/components/ui/popover'

export type ColumnConfig = {
  key: string
  label: string
  sortable?: boolean
  render?: (row: Record<string, unknown>) => React.ReactNode
}

export type ColumnWidth = 'sm' | 'md' | 'lg'

export type ColumnState = {
  visible: string[]
  order: string[]
  widths: Record<string, ColumnWidth>
}

export type SortState = { field: string; direction: 'asc' | 'desc' } | null

const WIDTH_CLASSES: Record<ColumnWidth, string> = { sm: 'w-24', md: 'w-40', lg: 'w-64' }

function orderedVisibleColumns(columns: ColumnConfig[], state: ColumnState): ColumnConfig[] {
  const byKey = new Map(columns.map((c) => [c.key, c]))
  return state.order.filter((key) => state.visible.includes(key)).map((key) => byKey.get(key)!).filter(Boolean)
}

export function ColumnManager({
  columns, columnState, onColumnStateChange,
}: {
  columns: ColumnConfig[]
  columnState: ColumnState
  onColumnStateChange: (state: ColumnState) => void
}) {
  function toggleVisible(key: string) {
    const visible = columnState.visible.includes(key)
      ? columnState.visible.filter((k) => k !== key)
      : [...columnState.visible, key]
    onColumnStateChange({ ...columnState, visible })
  }

  function move(key: string, direction: -1 | 1) {
    const order = [...columnState.order]
    const index = order.indexOf(key)
    const target = index + direction
    if (target < 0 || target >= order.length) return
    ;[order[index], order[target]] = [order[target], order[index]]
    onColumnStateChange({ ...columnState, order })
  }

  function setWidth(key: string, width: ColumnWidth) {
    onColumnStateChange({ ...columnState, widths: { ...columnState.widths, [key]: width } })
  }

  return (
    <Popover>
      <PopoverTrigger className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
        Colunas
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-1">
        {columnState.order.map((key) => {
          const column = columns.find((c) => c.key === key)
          if (!column) return null
          return (
            <div key={key} className="flex items-center justify-between gap-2 py-1 text-sm">
              <label className="flex flex-1 items-center gap-2">
                <input
                  type="checkbox"
                  checked={columnState.visible.includes(key)}
                  onChange={() => toggleVisible(key)}
                />
                {column.label}
              </label>
              <div className="flex items-center gap-1">
                <select
                  aria-label={`Largura de ${column.label}`}
                  value={columnState.widths[key] ?? 'md'}
                  onChange={(e) => setWidth(key, e.target.value as ColumnWidth)}
                  className="rounded border border-gray-200 text-xs"
                >
                  <option value="sm">Pequena</option>
                  <option value="md">Média</option>
                  <option value="lg">Grande</option>
                </select>
                <button type="button" aria-label={`Mover ${column.label} para cima`} onClick={() => move(key, -1)}>
                  <ChevronUp className="h-3 w-3 text-gray-400" />
                </button>
                <button type="button" aria-label={`Mover ${column.label} para baixo`} onClick={() => move(key, 1)}>
                  <ChevronDown className="h-3 w-3 text-gray-400" />
                </button>
              </div>
            </div>
          )
        })}
      </PopoverContent>
    </Popover>
  )
}

export function EntityTable({
  columns, columnState, onColumnStateChange, rows, getRowId, sort, onSortChange,
  selectedIds, onSelectionChange, emptyState,
}: {
  columns: ColumnConfig[]
  columnState: ColumnState
  onColumnStateChange: (state: ColumnState) => void
  rows: Record<string, unknown>[]
  getRowId: (row: Record<string, unknown>) => string
  sort: SortState
  onSortChange: (sort: { field: string; direction: 'asc' | 'desc' }) => void
  selectedIds: string[]
  onSelectionChange: (ids: string[]) => void
  emptyState?: React.ReactNode
}) {
  const visibleColumns = orderedVisibleColumns(columns, columnState)
  const allSelected = rows.length > 0 && rows.every((row) => selectedIds.includes(getRowId(row)))

  function toggleSort(key: string) {
    const direction = sort?.field === key && sort.direction === 'asc' ? 'desc' : 'asc'
    onSortChange({ field: key, direction })
  }

  function toggleRow(id: string) {
    onSelectionChange(selectedIds.includes(id) ? selectedIds.filter((i) => i !== id) : [...selectedIds, id])
  }

  function toggleAll() {
    onSelectionChange(allSelected ? [] : rows.map(getRowId))
  }

  if (rows.length === 0 && emptyState) {
    return <div className="rounded-lg border border-dashed border-gray-200 p-12">{emptyState}</div>
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200">
      <div className="flex justify-end border-b border-gray-200 p-2">
        <ColumnManager columns={columns} columnState={columnState} onColumnStateChange={onColumnStateChange} />
      </div>
      <table className="w-full text-left text-sm">
        <thead className="border-b border-gray-200 bg-gray-50 text-xs text-gray-500">
          <tr>
            <th scope="col" className="w-8 px-3 py-2">
              <input type="checkbox" aria-label="Selecionar todos" checked={allSelected} onChange={toggleAll} />
            </th>
            {visibleColumns.map((column) => (
              <th key={column.key} scope="col" className={`px-3 py-2 ${WIDTH_CLASSES[columnState.widths[column.key] ?? 'md']}`}>
                {column.sortable ? (
                  <button type="button" onClick={() => toggleSort(column.key)} className="flex items-center gap-1">
                    {column.label}
                    {sort?.field === column.key && (sort.direction === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                  </button>
                ) : (
                  column.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((row) => {
            const id = getRowId(row)
            return (
              <tr key={id} className="hover:bg-gray-50">
                <td className="px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label={`Selecionar ${row.name as string}`}
                    checked={selectedIds.includes(id)}
                    onChange={() => toggleRow(id)}
                  />
                </td>
                {visibleColumns.map((column) => (
                  <td key={column.key} className="px-3 py-2 text-gray-700">
                    {column.render ? column.render(row) : String(row[column.key] ?? '')}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
