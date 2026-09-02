'use client'

import { Bar, BarChart, LabelList, XAxis, YAxis } from 'recharts'

import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'
import { ChartFrame, formatNumberBR } from '@/components/reports/charts/chart-frame'

/**
 * Funil de etapas — barras horizontais, uma por etapa, com a contagem
 * absoluta rotulada à direita. `pctOfTop`/`dropoffPct` aparecem no tooltip e
 * na tabela para leitores de tela.
 */
export function FunnelChart({
  steps,
  ariaLabel,
}: {
  steps: {
    label: string
    count: number
    pctOfTop: number
    dropoffPct: number | null
  }[]
  ariaLabel: string
}) {
  const pct = (n: number) => `${formatNumberBR(n)}%`

  return (
    <ChartFrame
      ariaLabel={ariaLabel}
      columns={['Etapa', 'Quantidade', '% do topo', 'Queda vs. etapa anterior']}
      rows={steps.map((s) => [
        s.label,
        formatNumberBR(s.count),
        pct(s.pctOfTop),
        s.dropoffPct === null ? '—' : pct(s.dropoffPct),
      ])}
      className="w-full"
    >
      <ChartContainer
        config={{ count: { label: 'Quantidade', color: 'var(--chart-1)' } }}
        className="aspect-auto w-full"
        style={{ height: Math.max(120, steps.length * 48) }}
      >
        <BarChart
          data={steps}
          layout="vertical"
          margin={{ top: 4, right: 48, bottom: 4, left: 8 }}
        >
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="label"
            width={120}
            tickLine={false}
            axisLine={false}
            fontSize={11}
          />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Bar dataKey="count" fill="var(--chart-1)" radius={4} isAnimationActive={false}>
            <LabelList
              dataKey="count"
              position="right"
              className="fill-foreground"
              fontSize={11}
              formatter={(value) => formatNumberBR(Number(value ?? 0))}
            />
          </Bar>
        </BarChart>
      </ChartContainer>
    </ChartFrame>
  )
}
