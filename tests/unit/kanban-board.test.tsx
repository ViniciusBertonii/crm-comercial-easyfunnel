import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { KanbanBoard, type KanbanStage, type KanbanDeal, type LossReason } from '@/components/kanban/kanban-board'
import { getLocalDateISO } from '@/lib/dates'

const stages: KanbanStage[] = [
  { id: 'stage-open', name: 'Novo Lead', position: 0, stage_type: 'open' },
  { id: 'stage-won', name: 'Fechado ganho', position: 1, stage_type: 'won' },
  { id: 'stage-lost', name: 'Fechado perdido', position: 2, stage_type: 'lost' },
]

const deals: KanbanDeal[] = [
  {
    id: 'deal-1', title: 'Contrato Acme', stage_id: 'stage-open', value: 5000,
    contact_name: 'Ana Souza', company_name: null, owner_name: 'Bruno', expected_close_date: null, tags: [],
  },
]

const lossReasons: LossReason[] = [{ id: 'reason-1', label: 'Preço' }]

function makeDataTransfer(dealId: string) {
  return { setData: vi.fn(), getData: vi.fn().mockReturnValue(dealId) }
}

describe('KanbanBoard', () => {
  it('mostra as etapas com contagem e soma de valor', () => {
    render(<KanbanBoard stages={stages} deals={deals} lossReasons={lossReasons} onMoveDeal={vi.fn()} />)
    expect(screen.getByText('Novo Lead')).toBeInTheDocument()
    expect(screen.getByText(/1 negócios/)).toBeInTheDocument()
  })

  it('soltar um card numa etapa aberta chama onMoveDeal direto', () => {
    const onMoveDeal = vi.fn()
    render(<KanbanBoard stages={stages} deals={deals} lossReasons={lossReasons} onMoveDeal={onMoveDeal} />)
    const wonColumn = screen.getByRole('list', { name: 'Coluna Fechado ganho' })
    fireEvent.drop(wonColumn, { dataTransfer: makeDataTransfer('deal-1') })
    expect(onMoveDeal).toHaveBeenCalledWith('deal-1', 'stage-won')
  })

  it('soltar um card na etapa perdido abre o diálogo de motivo antes de mover', async () => {
    const onMoveDeal = vi.fn()
    render(<KanbanBoard stages={stages} deals={deals} lossReasons={lossReasons} onMoveDeal={onMoveDeal} />)
    const lostColumn = screen.getByRole('list', { name: 'Coluna Fechado perdido' })
    fireEvent.drop(lostColumn, { dataTransfer: makeDataTransfer('deal-1') })

    expect(await screen.findByText('Motivo da perda')).toBeInTheDocument()
    expect(onMoveDeal).not.toHaveBeenCalled()

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Motivo da perda' }), 'reason-1')
    await userEvent.click(screen.getByRole('button', { name: /confirmar perda/i }))

    expect(onMoveDeal).toHaveBeenCalledWith('deal-1', 'stage-lost', 'reason-1')
  })

  it('mostra indicador de atraso quando a previsão de fechamento já passou numa etapa aberta', () => {
    const overdueDeal: KanbanDeal = { ...deals[0], expected_close_date: '2020-01-01' }
    render(<KanbanBoard stages={stages} deals={[overdueDeal]} lossReasons={lossReasons} onMoveDeal={vi.fn()} />)
    expect(screen.getByLabelText('Atrasado')).toBeInTheDocument()
  })

  it('não mostra indicador de atraso quando a previsão de fechamento é hoje', () => {
    const todayDeal: KanbanDeal = { ...deals[0], expected_close_date: getLocalDateISO() }
    render(<KanbanBoard stages={stages} deals={[todayDeal]} lossReasons={lossReasons} onMoveDeal={vi.fn()} />)
    expect(screen.queryByLabelText('Atrasado')).not.toBeInTheDocument()
  })
})
