import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TaskCompleteDialog } from '@/components/tasks/task-complete-dialog'

describe('TaskCompleteDialog', () => {
  it('conclui sem preencher resultado/observações', async () => {
    const onComplete = vi.fn().mockResolvedValue({ ok: true })
    render(<TaskCompleteDialog open onOpenChange={vi.fn()} onComplete={onComplete} onCreateNext={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /^concluir$/i }))
    await waitFor(() => expect(onComplete).toHaveBeenCalledWith('', ''))
    expect(await screen.findByText('Tarefa concluída.')).toBeInTheDocument()
  })

  it('conclui com resultado e observações preenchidos', async () => {
    const onComplete = vi.fn().mockResolvedValue({ ok: true })
    render(<TaskCompleteDialog open onOpenChange={vi.fn()} onComplete={onComplete} onCreateNext={vi.fn()} />)
    await userEvent.type(screen.getByLabelText(/resultado/i), 'Atendeu')
    await userEvent.type(screen.getByLabelText(/observações/i), 'Vai reagendar')
    await userEvent.click(screen.getByRole('button', { name: /^concluir$/i }))
    await waitFor(() => expect(onComplete).toHaveBeenCalledWith('Atendeu', 'Vai reagendar'))
  })

  it('mostra erro sem avançar quando onComplete falha', async () => {
    const onComplete = vi.fn().mockResolvedValue({ ok: false, message: 'Falha ao concluir' })
    render(<TaskCompleteDialog open onOpenChange={vi.fn()} onComplete={onComplete} onCreateNext={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /^concluir$/i }))
    expect(await screen.findByText('Falha ao concluir')).toBeInTheDocument()
    expect(screen.queryByText('Tarefa concluída.')).not.toBeInTheDocument()
  })

  it('oferece criar a próxima tarefa depois de concluir', async () => {
    const onComplete = vi.fn().mockResolvedValue({ ok: true })
    const onCreateNext = vi.fn()
    const onOpenChange = vi.fn()
    render(<TaskCompleteDialog open onOpenChange={onOpenChange} onComplete={onComplete} onCreateNext={onCreateNext} />)
    await userEvent.click(screen.getByRole('button', { name: /^concluir$/i }))
    await screen.findByText('Tarefa concluída.')
    await userEvent.click(screen.getByRole('button', { name: /criar próxima tarefa/i }))
    expect(onCreateNext).toHaveBeenCalled()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
