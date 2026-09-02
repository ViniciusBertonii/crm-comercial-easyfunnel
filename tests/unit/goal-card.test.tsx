import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

// O GoalCard importa <TimeSeries> (recharts). jsdom não dá dimensões ao
// ResponsiveContainer real — trocamos por um contêiner de tamanho fixo.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>()
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 400, height: 48 }}>{children}</div>
    ),
  }
})

import { GoalCard } from '@/components/goals/goal-card'
import type { GoalRow, GoalProgress } from '@/server/goals'

function makeGoal(overrides: Partial<GoalRow> = {}): GoalRow {
  return {
    id: 'g1',
    organizationId: 'o1',
    metric: 'revenue_won',
    targetValue: 10000,
    periodStart: '2026-01-01',
    periodEnd: '2026-03-31',
    scopeType: 'organization',
    teamId: null,
    userId: null,
    teamName: null,
    userName: null,
    ...overrides,
  }
}

describe('GoalCard', () => {
  it('mostra o percentual, o rótulo da métrica, o período e o selo "no ritmo"', () => {
    const progress: GoalProgress = { current: 7400, target: 10000, pct: 74, pace: 6000, onTrack: true, series: [] }
    render(<GoalCard goal={makeGoal()} progress={progress} />)

    expect(screen.getByText('74%')).toBeInTheDocument()
    expect(screen.getByText('Receita ganha')).toBeInTheDocument()
    expect(screen.getByText('01/01/2026 – 31/03/2026')).toBeInTheDocument()
    expect(screen.getByText('no ritmo')).toBeInTheDocument()
  })

  it('mostra "atrás do ritmo" quando onTrack é falso', () => {
    const progress: GoalProgress = { current: 3000, target: 10000, pct: 30, pace: 6000, onTrack: false, series: [] }
    render(<GoalCard goal={makeGoal()} progress={progress} />)
    expect(screen.getByText('atrás do ritmo')).toBeInTheDocument()
  })

  it('capa a barra em 100% mas o texto mostra o percentual real', () => {
    const progress: GoalProgress = { current: 13000, target: 10000, pct: 130, pace: 8000, onTrack: true, series: [] }
    render(<GoalCard goal={makeGoal()} progress={progress} />)
    expect(screen.getByText('130%')).toBeInTheDocument()
    expect(screen.getByTestId('goal-progress-fill')).toHaveStyle({ width: '100%' })
  })

  it('formata a meta de negócios ganhos como inteiro e mostra o escopo da equipe', () => {
    const progress: GoalProgress = { current: 4, target: 12, pct: 33.3, pace: 6, onTrack: false, series: [] }
    render(
      <GoalCard
        goal={makeGoal({ metric: 'deals_won', targetValue: 12, scopeType: 'team', teamName: 'Closers' })}
        progress={progress}
      />,
    )
    expect(screen.getByText('Negócios ganhos')).toBeInTheDocument()
    expect(screen.getByText('Closers')).toBeInTheDocument()
    expect(screen.getByText(/^4\s*\/\s*12$/)).toBeInTheDocument()
  })

  it('renderiza o mini-gráfico de série acumulada quando accumulativeSeries é passado', () => {
    const progress: GoalProgress = { current: 7400, target: 10000, pct: 74, pace: 6000, onTrack: true, series: [] }
    render(
      <GoalCard
        goal={makeGoal()}
        progress={progress}
        accumulativeSeries={[
          { label: '01/01', value: 2000 },
          { label: '02/01', value: 7400 },
        ]}
      />,
    )
    expect(
      screen.getByRole('img', { name: /evolução acumulada de receita ganha/i }),
    ).toBeInTheDocument()
  })

  it('não renderiza o mini-gráfico sem accumulativeSeries', () => {
    const progress: GoalProgress = { current: 7400, target: 10000, pct: 74, pace: 6000, onTrack: true, series: [] }
    render(<GoalCard goal={makeGoal()} progress={progress} />)
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })
})
