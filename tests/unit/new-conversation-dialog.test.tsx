import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NewConversationDialog } from '@/components/conversations/new-conversation-dialog'

const results = [
  { id: 'c1', name: 'João Silva', kind: 'contact' as const },
  { id: 'l1', name: 'Maria Lead', kind: 'lead' as const },
]

describe('NewConversationDialog', () => {
  it('busca sujeitos conforme o usuário digita (com debounce) e cria a conversa com o escolhido', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn().mockResolvedValue({ ok: true, data: results })
    const onCreate = vi.fn().mockResolvedValue({ ok: true, id: 'new-conv' })
    const onOpenChange = vi.fn()
    render(
      <NewConversationDialog open onOpenChange={onOpenChange} onSearch={onSearch} onCreate={onCreate} />,
    )

    await user.type(screen.getByLabelText('Contato ou lead'), 'jo')
    expect(onSearch).not.toHaveBeenCalled()

    await waitFor(() => expect(onSearch).toHaveBeenCalledWith('jo'), { timeout: 2000 })

    await user.click(await screen.findByRole('button', { name: /João Silva/ }))
    await user.selectOptions(screen.getByLabelText('Canal'), 'email')
    await user.click(screen.getByRole('button', { name: /iniciar conversa/i }))

    expect(onCreate).toHaveBeenCalledWith({ subjectType: 'contact', subjectId: 'c1', channel: 'email' })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  }, 10_000)

  it('mostra a mensagem de erro quando onCreate falha', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn().mockResolvedValue({ ok: true, data: results })
    const onCreate = vi.fn().mockResolvedValue({ ok: false, message: 'Falhou aqui' })
    render(<NewConversationDialog open onOpenChange={vi.fn()} onSearch={onSearch} onCreate={onCreate} />)

    await user.type(screen.getByLabelText('Contato ou lead'), 'maria')
    await user.click(await screen.findByRole('button', { name: /Maria Lead/ }, { timeout: 2000 }))
    await user.click(screen.getByRole('button', { name: /iniciar conversa/i }))

    expect(await screen.findByText('Falhou aqui')).toBeInTheDocument()
  }, 10_000)

  it('mostra a mensagem de erro quando a busca falha, em vez de parecer "nada encontrado"', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn().mockResolvedValue({ ok: false, message: 'Não foi possível buscar contatos e leads.' })
    const onCreate = vi.fn()
    render(<NewConversationDialog open onOpenChange={vi.fn()} onSearch={onSearch} onCreate={onCreate} />)

    await user.type(screen.getByLabelText('Contato ou lead'), 'jo')

    expect(await screen.findByText('Não foi possível buscar contatos e leads.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /João Silva/ })).not.toBeInTheDocument()
  }, 10_000)

  it('exige um sujeito escolhido antes de enviar', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn().mockResolvedValue({ ok: true, data: [] })
    const onCreate = vi.fn()
    render(<NewConversationDialog open onOpenChange={vi.fn()} onSearch={onSearch} onCreate={onCreate} />)

    await user.click(screen.getByRole('button', { name: /iniciar conversa/i }))

    expect(await screen.findByText('Escolha um contato ou lead.')).toBeInTheDocument()
    expect(onCreate).not.toHaveBeenCalled()
  })
})
