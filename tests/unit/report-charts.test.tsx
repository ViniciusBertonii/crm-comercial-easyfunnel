import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'

// Recharts precisa de dimensões que o jsdom não fornece — o
// ResponsiveContainer real renderia 0x0. Trocamos por um contêiner de tamanho
// fixo para os gráficos montarem sem lançar.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>()
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 400, height: 200 }}>{children}</div>
    ),
  }
})

import { TimeSeries } from '@/components/reports/charts/time-series'
import { FunnelChart } from '@/components/reports/charts/funnel-chart'
import { StackedValueBar } from '@/components/reports/charts/stacked-value-bar'
import { GroupedBar } from '@/components/reports/charts/grouped-bar'

describe('wrappers de gráfico de relatório', () => {
  it('TimeSeries renderiza e expõe o ariaLabel', () => {
    render(
      <TimeSeries
        data={[
          { label: '01/09', value: 10 },
          { label: '02/09', value: 25 },
        ]}
        ariaLabel="Receita acumulada por dia"
      />,
    )
    expect(screen.getByRole('img', { name: 'Receita acumulada por dia' })).toBeInTheDocument()
  })

  it('FunnelChart renderiza, expõe o ariaLabel e mostra um nó de texto por etapa com o count', () => {
    render(
      <FunnelChart
        ariaLabel="Funil de conversão"
        steps={[
          { label: 'Leads', count: 120, pctOfTop: 100, dropoffPct: null },
          { label: 'Qualificados', count: 48, pctOfTop: 40, dropoffPct: 60 },
          { label: 'Ganhos', count: 12, pctOfTop: 10, dropoffPct: 75 },
        ]}
      />,
    )
    const img = screen.getByRole('img', { name: 'Funil de conversão' })
    expect(img).toBeInTheDocument()

    const table = screen.getByRole('table', { name: 'Funil de conversão' })
    expect(within(table).getByText('120')).toBeInTheDocument()
    expect(within(table).getByText('48')).toBeInTheDocument()
    expect(within(table).getByText('12')).toBeInTheDocument()
  })

  it('StackedValueBar renderiza e expõe o ariaLabel', () => {
    render(
      <StackedValueBar
        ariaLabel="Valor em aberto por etapa"
        valueFormat={(n) => `R$ ${n}`}
        segments={[
          { label: 'Proposta', value: 5000 },
          { label: 'Negociação', value: 3000 },
        ]}
      />,
    )
    expect(screen.getByRole('img', { name: 'Valor em aberto por etapa' })).toBeInTheDocument()
  })

  it('GroupedBar renderiza e expõe o ariaLabel', () => {
    render(
      <GroupedBar
        ariaLabel="Previsto vs. fechado por mês"
        valueFormat={(n) => `R$ ${n}`}
        groups={[
          {
            label: 'set/26',
            series: [
              { name: 'Previsto', value: 10000 },
              { name: 'Fechado', value: 7000 },
            ],
          },
        ]}
      />,
    )
    expect(screen.getByRole('img', { name: 'Previsto vs. fechado por mês' })).toBeInTheDocument()
  })
})
