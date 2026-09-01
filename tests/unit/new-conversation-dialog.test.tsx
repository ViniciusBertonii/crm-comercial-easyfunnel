import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NewConversationDialog } from '@/components/conversations/new-conversation-dialog'

const subjects = [
  { type: 'contact' as const, id: 'c1', name: 'João Silva' },
  { type: 'lead' as const, id: 'l1', name: 'Maria Lead' },
]

describe('NewConversationDialog', () => {
  it('cria a conversa com sujeito e canal escolhidos', async () => {
    const onCreate = vi.fn().mockResolvedValue({ ok: true, id: 'new-conv' })
    const onOpenChange = vi.fn()
    render(<NewConversationDialog open onOpenChange={onOpenChange} subjects={subjects} onCreate={onCreate} />)

    await userEvent.selectOptions(screen.getByLabelText('Contato ou lead'), 'contact:c1')
    await userEvent.selectOptions(screen.getByLabelText('Canal'), 'email')
    await userEvent.click(screen.getByRole('button', { name: /iniciar conversa/i }))

    expect(onCreate).toHaveBeenCalledWith({ subjectType: 'contact', subjectId: 'c1', channel: 'email' })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('mostra a mensagem de erro quando onCreate falha', async () => {
    const onCreate = vi.fn().mockResolvedValue({ ok: false, message: 'Falhou aqui' })
    render(<NewConversationDialog open onOpenChange={vi.fn()} subjects={subjects} onCreate={onCreate} />)
    await userEvent.selectOptions(screen.getByLabelText('Contato ou lead'), 'lead:l1')
    await userEvent.click(screen.getByRole('button', { name: /iniciar conversa/i }))
    expect(await screen.findByText('Falhou aqui')).toBeInTheDocument()
  })
})
