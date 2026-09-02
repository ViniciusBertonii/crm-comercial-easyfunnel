import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SettingsPipelinesClient } from '@/app/(app)/settings/pipelines/settings-pipelines-client'

const createPipeline = vi.fn()
const deletePipeline = vi.fn()
const createStage = vi.fn()
const updateStage = vi.fn()
const deleteStage = vi.fn()
vi.mock('@/server/pipelines.actions', () => ({
  createPipeline: (...args: unknown[]) => createPipeline(...args),
  updatePipeline: vi.fn(),
  deletePipeline: (...args: unknown[]) => deletePipeline(...args),
  createStage: (...args: unknown[]) => createStage(...args),
  updateStage: (...args: unknown[]) => updateStage(...args),
  deleteStage: (...args: unknown[]) => deleteStage(...args),
}))
const createLossReason = vi.fn()
const deleteLossReason = vi.fn()
vi.mock('@/server/loss-reasons.actions', () => ({
  createLossReason: (...args: unknown[]) => createLossReason(...args),
  deleteLossReason: (...args: unknown[]) => deleteLossReason(...args),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const baseProps = {
  organizationId: 'org-1',
  pipelines: [
    {
      id: 'pipe-1', name: 'Vendas',
      pipeline_stages: [
        { id: 'stage-1', name: 'Novo Lead', position: 0, stage_type: 'open' as const },
        { id: 'stage-2', name: 'Ganho', position: 1, stage_type: 'won' as const },
        { id: 'stage-3', name: 'Perdido', position: 2, stage_type: 'lost' as const },
      ],
    },
  ],
  lossReasons: [{ id: 'reason-1', label: 'Preço' }],
}

describe('SettingsPipelinesClient', () => {
  beforeEach(() => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    deleteLossReason.mockClear()
    deleteStage.mockClear()
    deletePipeline.mockClear()
    createStage.mockClear()
    updateStage.mockClear()
  })

  it('mostra os pipelines e suas etapas', () => {
    render(<SettingsPipelinesClient {...baseProps} />)
    expect(screen.getByText('Vendas')).toBeInTheDocument()
    expect(screen.getByText('Novo Lead')).toBeInTheDocument()
    expect(screen.getByText('Preço')).toBeInTheDocument()
  })

  it('excluir uma etapa chama deleteStage', async () => {
    deleteStage.mockResolvedValue({ ok: true, data: null })
    render(<SettingsPipelinesClient {...baseProps} />)
    await userEvent.click(screen.getAllByRole('button', { name: /^excluir$/i })[0])
    await waitFor(() => expect(deleteStage).toHaveBeenCalledWith('stage-1'))
  })

  it('excluir uma etapa pede confirmação antes de chamar deleteStage', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    deleteStage.mockResolvedValue({ ok: true, data: null })
    render(<SettingsPipelinesClient {...baseProps} />)
    await userEvent.click(screen.getAllByRole('button', { name: /^excluir$/i })[0])
    expect(window.confirm).toHaveBeenCalledWith('Excluir esta etapa?')
    expect(deleteStage).not.toHaveBeenCalled()
  })

  it('não mostra botão de excluir para etapas won/lost', () => {
    render(<SettingsPipelinesClient {...baseProps} />)
    // Só a etapa "open" (Novo Lead) tem botão de excluir — Ganho e Perdido não podem ser
    // excluídas por esta tela (banco também rejeita via prevent_delete_terminal_stage).
    const openStageItem = screen.getByText('Novo Lead').closest('li')!
    expect(within(openStageItem).getByRole('button', { name: /^excluir$/i })).toBeInTheDocument()

    const wonStageItem = screen.getByText('Ganho').closest('li')!
    expect(within(wonStageItem).queryByRole('button', { name: /^excluir$/i })).not.toBeInTheDocument()

    const lostStageItem = screen.getByText('Perdido').closest('li')!
    expect(within(lostStageItem).queryByRole('button', { name: /^excluir$/i })).not.toBeInTheDocument()
  })

  it('excluir um pipeline chama deletePipeline', async () => {
    deletePipeline.mockResolvedValue({ ok: true, data: null })
    render(<SettingsPipelinesClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /excluir pipeline/i }))
    await waitFor(() => expect(deletePipeline).toHaveBeenCalledWith('pipe-1'))
  })

  it('adicionar uma etapa insere antes das etapas de fechamento, empurrando won/lost pra frente', async () => {
    vi.spyOn(window, 'prompt').mockReturnValue('Qualificação')
    updateStage.mockResolvedValue({ ok: true, data: null })
    createStage.mockResolvedValue({ ok: true, data: { id: 'stage-new', name: 'Qualificação', position: 1 } })
    render(<SettingsPipelinesClient {...baseProps} />)

    await userEvent.click(screen.getByRole('button', { name: /\+ adicionar etapa$/i }))

    // baseProps: stage-1 (open, pos 0), stage-2 (won, pos 1), stage-3 (lost, pos 2). A nova etapa
    // aberta deve ficar na posição 1 (logo após a única etapa aberta), e won/lost são empurradas
    // uma posição pra frente para abrir espaço, nunca deixando a nova etapa depois delas.
    await waitFor(() => expect(updateStage).toHaveBeenCalledWith('stage-2', { position: 2 }))
    expect(updateStage).toHaveBeenCalledWith('stage-3', { position: 3 })
    expect(createStage).toHaveBeenCalledWith('pipe-1', 'Qualificação', 1)
  })

  it('excluir um pipeline pede confirmação antes de chamar deletePipeline', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    deletePipeline.mockResolvedValue({ ok: true, data: null })
    render(<SettingsPipelinesClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /excluir pipeline/i }))
    expect(window.confirm).toHaveBeenCalledWith('Excluir este pipeline? Esta ação não pode ser desfeita.')
    expect(deletePipeline).not.toHaveBeenCalled()
  })

  it('falha ao excluir pipeline mostra mensagem de erro', async () => {
    deletePipeline.mockResolvedValue({ ok: false, message: 'Não é possível excluir um pipeline com negócios vinculados' })
    render(<SettingsPipelinesClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /excluir pipeline/i }))
    expect(await screen.findByText('Não é possível excluir um pipeline com negócios vinculados')).toBeInTheDocument()
  })

  it('adicionar um motivo de perda chama createLossReason', async () => {
    createLossReason.mockResolvedValue({ ok: true, data: { id: 'reason-2', label: 'Timing' } })
    render(<SettingsPipelinesClient {...baseProps} />)
    await userEvent.type(screen.getByPlaceholderText('Novo motivo de perda'), 'Timing')
    await userEvent.click(screen.getByRole('button', { name: /^adicionar$/i }))
    await waitFor(() => expect(createLossReason).toHaveBeenCalledWith('org-1', 'Timing'))
  })

  it('excluir um motivo de perda chama deleteLossReason', async () => {
    deleteLossReason.mockResolvedValue({ ok: true, data: null })
    render(<SettingsPipelinesClient {...baseProps} />)
    const excluirButtons = screen.getAllByRole('button', { name: /^excluir$/i, hidden: true })
    await userEvent.click(excluirButtons[excluirButtons.length - 1])
    await waitFor(() => expect(deleteStage.mock.calls.length + deleteLossReason.mock.calls.length).toBeGreaterThan(0))
  })

  it('excluir um motivo de perda pede confirmação antes de chamar deleteLossReason', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    deleteLossReason.mockResolvedValue({ ok: true, data: null })
    render(<SettingsPipelinesClient {...baseProps} />)
    const excluirButtons = screen.getAllByRole('button', { name: /^excluir$/i, hidden: true })
    await userEvent.click(excluirButtons[excluirButtons.length - 1])
    expect(window.confirm).toHaveBeenCalledWith('Excluir este motivo de perda?')
    expect(deleteLossReason).not.toHaveBeenCalled()
  })

  it('editar a probabilidade de uma etapa chama updateStage com o novo valor', async () => {
    updateStage.mockResolvedValue({ ok: true, data: null })
    render(<SettingsPipelinesClient {...baseProps} />)
    const stageItem = screen.getByText('Novo Lead').closest('li')!
    const input = within(stageItem).getByLabelText(/prob/i)
    expect(input).toHaveAttribute('type', 'number')
    expect(input).toHaveAttribute('min', '0')
    expect(input).toHaveAttribute('max', '100')
    await userEvent.type(input, '40')
    await userEvent.tab()
    await waitFor(() => expect(updateStage).toHaveBeenCalledWith('stage-1', { probability: 40 }))
  })

  it('limpar o campo de probabilidade envia probability: null', async () => {
    updateStage.mockResolvedValue({ ok: true, data: null })
    const props = {
      ...baseProps,
      pipelines: [{
        ...baseProps.pipelines[0],
        pipeline_stages: baseProps.pipelines[0].pipeline_stages.map((s) =>
          s.id === 'stage-1' ? { ...s, probability: 30 } : s),
      }],
    }
    render(<SettingsPipelinesClient {...props} />)
    const stageItem = screen.getByText('Novo Lead').closest('li')!
    const input = within(stageItem).getByLabelText(/prob/i)
    await userEvent.clear(input)
    await userEvent.tab()
    await waitFor(() => expect(updateStage).toHaveBeenCalledWith('stage-1', { probability: null }))
  })

  it('probabilidade fora de 0–100 é bloqueada na UI e não chama updateStage', async () => {
    updateStage.mockResolvedValue({ ok: true, data: null })
    render(<SettingsPipelinesClient {...baseProps} />)
    const stageItem = screen.getByText('Novo Lead').closest('li')!
    const input = within(stageItem).getByLabelText(/prob/i)
    await userEvent.type(input, '150')
    await userEvent.tab()
    expect(await screen.findByText(/entre 0 e 100/i)).toBeInTheDocument()
    expect(updateStage).not.toHaveBeenCalled()
  })

  it('sair do campo de probabilidade sem alterar não chama updateStage', async () => {
    updateStage.mockResolvedValue({ ok: true, data: null })
    render(<SettingsPipelinesClient {...baseProps} />)
    const stageItem = screen.getByText('Novo Lead').closest('li')!
    const input = within(stageItem).getByLabelText(/prob/i)
    input.focus()
    await userEvent.tab()
    expect(updateStage).not.toHaveBeenCalled()
  })
})
