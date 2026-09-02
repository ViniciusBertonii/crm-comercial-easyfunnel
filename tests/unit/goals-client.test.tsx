import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GoalsClient } from '@/components/goals/goals-client'
import type { GoalRow, GoalProgress } from '@/server/goals'

const createGoal = vi.fn()
const updateGoal = vi.fn()
const deleteGoal = vi.fn()

vi.mock('@/server/goals.actions', () => ({
  createGoal: (...args: unknown[]) => createGoal(...args),
  updateGoal: (...args: unknown[]) => updateGoal(...args),
  deleteGoal: (...args: unknown[]) => deleteGoal(...args),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const GOAL: GoalRow = {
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
}
const PROGRESS: GoalProgress = { current: 7400, target: 10000, pct: 74, pace: 6000, onTrack: true, series: [] }

function renderClient(role: 'gestor' | 'vendedor') {
  return render(
    <GoalsClient
      organizationId="o1"
      role={role}
      goals={[{ goal: GOAL, progress: PROGRESS }]}
      teams={[{ id: 't1', name: 'Closers' }]}
      orgMembers={[{ userId: 'u1', name: 'Ana' }]}
    />,
  )
}

describe('GoalsClient', () => {
  beforeEach(() => {
    createGoal.mockReset()
    updateGoal.mockReset()
    deleteGoal.mockReset()
  })

  it('mostra "Nova meta" para o gestor', () => {
    renderClient('gestor')
    expect(screen.getByRole('button', { name: /nova meta/i })).toBeInTheDocument()
  })

  it('não mostra "Nova meta" para o vendedor', () => {
    renderClient('vendedor')
    expect(screen.queryByRole('button', { name: /nova meta/i })).not.toBeInTheDocument()
  })

  it('submeter o formulário chama createGoal', async () => {
    createGoal.mockResolvedValue({ ok: true, data: { id: 'g2' } })
    renderClient('gestor')
    await userEvent.click(screen.getByRole('button', { name: /nova meta/i }))
    await userEvent.type(screen.getByLabelText(/valor da meta/i), '20000')
    await userEvent.type(screen.getByLabelText(/início do período/i), '2026-04-01')
    await userEvent.type(screen.getByLabelText(/fim do período/i), '2026-06-30')
    await userEvent.click(screen.getByRole('button', { name: /criar meta/i }))
    await waitFor(() => expect(createGoal).toHaveBeenCalled())
    expect(createGoal.mock.calls[0][0]).toMatchObject({
      organizationId: 'o1',
      metric: 'revenue_won',
      scopeType: 'organization',
      targetValue: 20000,
      periodStart: '2026-04-01',
      periodEnd: '2026-06-30',
    })
  })

  it('mostra a mensagem quando createGoal retorna { ok: false }', async () => {
    createGoal.mockResolvedValue({ ok: false, message: 'Apenas administradores e gestores podem gerenciar metas.' })
    renderClient('gestor')
    await userEvent.click(screen.getByRole('button', { name: /nova meta/i }))
    await userEvent.type(screen.getByLabelText(/valor da meta/i), '20000')
    await userEvent.type(screen.getByLabelText(/início do período/i), '2026-04-01')
    await userEvent.type(screen.getByLabelText(/fim do período/i), '2026-06-30')
    await userEvent.click(screen.getByRole('button', { name: /criar meta/i }))
    expect(
      await screen.findByText('Apenas administradores e gestores podem gerenciar metas.'),
    ).toBeInTheDocument()
  })
})
