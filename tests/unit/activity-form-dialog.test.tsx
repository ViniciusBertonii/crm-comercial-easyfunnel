import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ActivityFormDialog } from '@/components/tasks/activity-form-dialog'

describe('ActivityFormDialog', () => {
  it('submete tipo, resultado e observações preenchidos', async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: true })
    render(<ActivityFormDialog open onOpenChange={vi.fn()} onSubmit={onSubmit} />)
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'meeting')
    await userEvent.type(screen.getByLabelText('Resultado'), 'Reunião produtiva')
    await userEvent.type(screen.getByLabelText('Observações'), 'Enviar proposta amanhã')
    await userEvent.click(screen.getByRole('button', { name: /registrar/i }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ type: 'meeting', result: 'Reunião produtiva', observations: 'Enviar proposta amanhã' }))
  })

  it('mostra erro devolvido por onSubmit sem fechar o diálogo', async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: false, message: 'Falha ao registrar' })
    const onOpenChange = vi.fn()
    render(<ActivityFormDialog open onOpenChange={onOpenChange} onSubmit={onSubmit} />)
    await userEvent.click(screen.getByRole('button', { name: /registrar/i }))
    expect(await screen.findByText('Falha ao registrar')).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
  })
})
