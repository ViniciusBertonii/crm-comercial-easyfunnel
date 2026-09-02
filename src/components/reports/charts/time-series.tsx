'use client'

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from 'recharts'

import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'
import { ChartFrame, formatNumberBR } from '@/components/reports/charts/chart-frame'

/**
 * Série temporal (linha). Também serve de mini-sparkline quando `height` é
 * pequeno — nesse caso os eixos e a grade continuam ocultos.
 */
export function TimeSeries({
  data,
  valueFormat = formatNumberBR,
  height = 200,
  ariaLabel,
}: {
  data: { label: string; value: number }[]
  valueFormat?: (n: number) => string
  height?: number
  ariaLabel: string
}) {
  const compact = height <= 96

  return (
    <ChartFrame
      ariaLabel={ariaLabel}
      columns={['Período', 'Valor']}
      rows={data.map((d) => [d.label, valueFormat(d.value)])}
      className="w-full"
    >
      <ChartContainer
        config={{ value: { label: 'Valor', color: 'var(--chart-1)' } }}
        className="aspect-auto w-full"
        style={{ height }}
      >
        <LineChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: 8 }}>
          {!compact && <CartesianGrid vertical={false} />}
          <XAxis
            dataKey="label"
            hide={compact}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            fontSize={11}
          />
          <YAxis
            hide={compact}
            tickLine={false}
            axisLine={false}
            width={56}
            fontSize={11}
            tickFormatter={valueFormat}
          />
          <ChartTooltip
            content={<ChartTooltipContent formatter={(v) => valueFormat(Number(v))} />}
          />
          <Line
            type="monotone"
            dataKey="value"
            stroke="var(--chart-1)"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ChartContainer>
    </ChartFrame>
  )
}
