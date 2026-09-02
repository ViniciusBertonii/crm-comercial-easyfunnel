'use client'

import { Bar, BarChart, XAxis, YAxis } from 'recharts'

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { CHART_COLORS, ChartFrame } from '@/components/reports/charts/chart-frame'

/** Uma barra horizontal única segmentada por etapa (ex.: valor em aberto por etapa). */
export function StackedValueBar({
  segments,
  valueFormat,
  ariaLabel,
}: {
  segments: { label: string; value: number }[]
  valueFormat: (n: number) => string
  ariaLabel: string
}) {
  const row = segments.reduce<Record<string, number | string>>(
    (acc, segment) => {
      acc[segment.label] = segment.value
      return acc
    },
    { name: 'total' },
  )

  const radiusFor = (index: number): number | [number, number, number, number] => {
    if (segments.length === 1) return 4
    if (index === 0) return [4, 0, 0, 4]
    if (index === segments.length - 1) return [0, 4, 4, 0]
    return 0
  }

  const config: ChartConfig = Object.fromEntries(
    segments.map((segment, index) => [
      segment.label,
      { label: segment.label, color: CHART_COLORS[index % CHART_COLORS.length] },
    ]),
  )

  return (
    <ChartFrame
      ariaLabel={ariaLabel}
      columns={['Etapa', 'Valor']}
      rows={segments.map((segment) => [segment.label, valueFormat(segment.value)])}
      className="w-full"
    >
      <ChartContainer config={config} className="aspect-auto w-full" style={{ height: 64 }}>
        <BarChart data={[row]} layout="vertical" margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" hide />
          <ChartTooltip
            content={<ChartTooltipContent formatter={(v) => valueFormat(Number(v))} />}
          />
          <ChartLegend content={<ChartLegendContent />} />
          {segments.map((segment, index) => (
            <Bar
              key={segment.label}
              dataKey={segment.label}
              stackId="value"
              fill={CHART_COLORS[index % CHART_COLORS.length]}
              isAnimationActive={false}
              radius={radiusFor(index)}
            />
          ))}
        </BarChart>
      </ChartContainer>
    </ChartFrame>
  )
}
