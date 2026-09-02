'use client'

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { CHART_COLORS, ChartFrame } from '@/components/reports/charts/chart-frame'

/** Barras agrupadas (ex.: previsto vs. fechado por mês). */
export function GroupedBar({
  groups,
  valueFormat,
  ariaLabel,
}: {
  groups: { label: string; series: { name: string; value: number }[] }[]
  valueFormat: (n: number) => string
  ariaLabel: string
}) {
  const seriesNames = groups[0]?.series.map((s) => s.name) ?? []

  const data = groups.map((group) => {
    const point: Record<string, number | string> = { label: group.label }
    for (const item of group.series) point[item.name] = item.value
    return point
  })

  const config: ChartConfig = Object.fromEntries(
    seriesNames.map((name, index) => [
      name,
      { label: name, color: CHART_COLORS[index % CHART_COLORS.length] },
    ]),
  )

  return (
    <ChartFrame
      ariaLabel={ariaLabel}
      columns={['Grupo', ...seriesNames]}
      rows={groups.map((group) => [
        group.label,
        ...seriesNames.map((name) => {
          const found = group.series.find((s) => s.name === name)
          return found ? valueFormat(found.value) : '—'
        }),
      ])}
      className="w-full"
    >
      <ChartContainer config={config} className="aspect-auto w-full" style={{ height: 240 }}>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 4, left: 8 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} fontSize={11} />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={64}
            fontSize={11}
            tickFormatter={valueFormat}
          />
          <ChartTooltip
            content={<ChartTooltipContent formatter={(v) => valueFormat(Number(v))} />}
          />
          <ChartLegend content={<ChartLegendContent />} />
          {seriesNames.map((name, index) => (
            <Bar
              key={name}
              dataKey={name}
              fill={CHART_COLORS[index % CHART_COLORS.length]}
              radius={4}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ChartContainer>
    </ChartFrame>
  )
}
