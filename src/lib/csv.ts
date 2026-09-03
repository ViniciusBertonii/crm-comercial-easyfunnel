export type CsvColumn<T> = { header: string; value: (row: T) => string | number | null }

function sanitizeFormulaInjection(value: string): string {
  return /^[=+\-@]/.test(value) ? `'${value}` : value
}

function escapeCsvField(value: string): string {
  const safe = sanitizeFormulaInjection(value)
  if (/[",\r\n]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`
  return safe
}

export function toCsv<T>(rows: T[], columns: CsvColumn<T>[]): string {
  const header = columns.map((c) => escapeCsvField(c.header)).join(',')
  const body = rows.map((row) =>
    columns
      .map((c) => {
        const v = c.value(row)
        return escapeCsvField(v === null || v === undefined ? '' : String(v))
      })
      .join(','),
  )
  return ['﻿' + header, ...body].join('\r\n')
}

/** Dispara o download de um CSV já gerado — não tem lógica própria pra testar, só glue de DOM. */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
