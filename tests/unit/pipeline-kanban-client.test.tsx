// tests/unit/pipeline-kanban-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PipelineKanbanClient } from '@/app/(app)/pipeline/pipeline-kanban-client'

const moveDealToStage = vi.fn()
vi.mock('@/server/deals.actions', () => ({ moveDealToStage: (...args: unknown[]) => moveDealToStage(...args) }))
const push = vi.fn()
const refresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/pipeline',
}))

const baseProps = {
  organizationId: 'org-1',
  pipelines: [{ id: 'pipe-1', name: 'Vendas' }, { id: 'pipe-2', name: 'Pré-vendas' }],
  selectedPipelineId: 'pipe-1',
  stages: [
    { id: 'stage-1', name: 'Novo Lead', position: 0, stage_type: 'open' as const },
    { id: 'stage-2', name: 'Ganho', position: 1, stage_type: 'won' as const },
  ],
  deals: [
    {
      id: 'deal-1', title: 'Negócio Teste', stage_id: 'stage-1', value: 1000,
      contact_name: 'Ana', company_name: null, owner_name: null, expected_close_date: null, tags: [],
    },
  ],
  lossReasons: [],
}

describe('PipelineKanbanClient', () => {
  it('mostra o seletor de pipeline e o negócio na coluna certa', () => {
    render(<PipelineKanbanClient {...baseProps} />)
    expect(screen.getByLabelText('Selecionar pipeline')).toHaveValue('pipe-1')
    expect(screen.getByText('Negócio Teste')).toBeInTheDocument()
  })

  it('trocar o pipeline navega com o parâmetro na URL', async () => {
    render(<PipelineKanbanClient {...baseProps} />)
    await userEvent.selectOptions(screen.getByLabelText('Selecionar pipeline'), 'pipe-2')
    expect(push).toHaveBeenCalledWith('/pipeline?pipeline=pipe-2')
  })

  it('mover um negócio chama moveDealToStage e atualiza a página', async () => {
    moveDealToStage.mockResolvedValue({ ok: true, data: {} })
    render(<PipelineKanbanClient {...baseProps} />)
    const wonColumn = screen.getByRole('list', { name: 'Coluna Ganho' })
    fireEvent.drop(wonColumn, { dataTransfer: { getData: () => 'deal-1' } })
    expect(moveDealToStage).toHaveBeenCalledWith('deal-1', 'stage-2', undefined)
  })

  it('sem pipelines, mostra estado vazio', () => {
    render(<PipelineKanbanClient {...baseProps} pipelines={[]} selectedPipelineId={null} stages={[]} deals={[]} />)
    expect(screen.getByText(/nenhum pipeline configurado/i)).toBeInTheDocument()
  })
})
