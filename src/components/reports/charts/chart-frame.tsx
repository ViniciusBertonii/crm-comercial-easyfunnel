'use client'

import type { ReactNode } from 'react'

/** Sequência de cores dos gráficos — só tokens da marca (`--chart-1..5`). */
export const CHART_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
] as const

const numberFormatterBR = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })

/** Formatação numérica pt-BR padrão (sem casas decimais). */
export function formatNumberBR(n: number): string {
  return numberFormatterBR.format(n)
}

/**
 * Casca acessível compartilhada pelos wrappers de gráfico:
 * - o gráfico em si vive num contêiner `role="img"` com `aria-label`;
 * - uma tabela `sr-only` (irmã, fora do `role="img"`) expõe os números crus
 *   para leitores de tela, já que `role="img"` esconde a subárvore da AT.
 */
export function ChartFrame({
  ariaLabel,
  columns,
  rows,
  children,
  className,
}: {
  ariaLabel: string
  columns: string[]
  rows: (string | number)[][]
  children: ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <div role="img" aria-label={ariaLabel}>
        {children}
      </div>
      <table className="sr-only">
        <caption>{ariaLabel}</caption>
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col} scope="col">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, cellIndex) =>
                cellIndex === 0 ? (
                  <th key={cellIndex} scope="row">
                    {cell}
                  </th>
                ) : (
                  <td key={cellIndex}>{cell}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
