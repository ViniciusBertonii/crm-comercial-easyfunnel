import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConversationThread } from '@/components/conversations/conversation-thread'
import type { ThreadMessage } from '@/components/conversations/conversation-thread'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }))

const sendMessage = vi.fn()
const logInboundMessage = vi.fn()
const markConversationRead = vi.fn().mockResolvedValue({ ok: true })
vi.mock('@/server/conversations.actions', () => ({
  sendMessage: (...a: unknown[]) => sendMessage(...a),
  logInboundMessage: (...a: unknown[]) => logInboundMessage(...a),
  markConversationRead: (...a: unknown[]) => markConversationRead(...a),
}))

const initial = [
  { id: 'm1', direction: 'inbound' as const, body: 'Oi', sentAt: '2026-08-20T10:00:00Z', authorName: null },
  { id: 'm2', direction: 'outbound' as const, body: 'Olá!', sentAt: '2026-08-20T10:05:00Z', authorName: 'Vinicius' },
]

beforeEach(() => { vi.clearAllMocks(); markConversationRead.mockResolvedValue({ ok: true }) })

describe('ConversationThread', () => {
  it('marca a conversa como lida ao montar', () => {
    render(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={initial} />)
    expect(markConversationRead).toHaveBeenCalledWith('c1')
  })

  it('renderiza as mensagens em ordem cronológica', () => {
    render(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={initial} />)
    const bubbles = screen.getAllByTestId('message-bubble')
    expect(bubbles[0]).toHaveTextContent('Oi')
    expect(bubbles[1]).toHaveTextContent('Olá!')
  })

  it('enviar apende a mensagem retornada e não duplica no refresh', async () => {
    sendMessage.mockResolvedValue({ ok: true, data: { id: 'm3', direction: 'outbound', body: 'Nova', sent_at: '2026-08-20T10:10:00Z', author_id: 'u1' } })
    render(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={initial} />)
    await userEvent.type(screen.getByPlaceholderText(/escreva/i), 'Nova')
    await userEvent.click(screen.getByRole('button', { name: /enviar/i }))
    expect(sendMessage).toHaveBeenCalledWith('c1', 'Nova')
    expect(screen.getAllByTestId('message-bubble')).toHaveLength(3)
    expect(refresh).toHaveBeenCalled()
    // simular o refresh trazendo a mesma msg: re-render com initialMessages incluindo m3
    // (o dedup é testado na função pura abaixo)
  })

  it('mostra erro quando o envio falha', async () => {
    sendMessage.mockResolvedValue({ ok: false, message: 'Deu ruim' })
    render(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={initial} />)
    await userEvent.type(screen.getByPlaceholderText(/escreva/i), 'x')
    await userEvent.click(screen.getByRole('button', { name: /enviar/i }))
    expect(await screen.findByText('Deu ruim')).toBeInTheDocument()
  })

  it('não apende mensagem quando o envio falha', async () => {
    sendMessage.mockResolvedValue({ ok: false, message: 'Deu ruim' })
    render(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={initial} />)
    await userEvent.type(screen.getByPlaceholderText(/escreva/i), 'x')
    await userEvent.click(screen.getByRole('button', { name: /enviar/i }))
    await screen.findByText('Deu ruim')
    expect(screen.getAllByTestId('message-bubble')).toHaveLength(2)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('deduplica de verdade: a mensagem apensada some quando reaparece em initialMessages, sem duplicar', async () => {
    sendMessage.mockResolvedValue({ ok: true, data: { id: 'm3', direction: 'outbound', body: 'Nova', sent_at: '2026-08-20T10:10:00Z', author_id: 'u1' } })
    const { rerender } = render(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={initial} />)
    await userEvent.type(screen.getByPlaceholderText(/escreva/i), 'Nova')
    await userEvent.click(screen.getByRole('button', { name: /enviar/i }))
    expect(screen.getAllByTestId('message-bubble')).toHaveLength(3)

    // Simula o router.refresh() trazendo m3 de volta do servidor via initialMessages.
    const refreshedInitial: ThreadMessage[] = [
      ...initial,
      { id: 'm3', direction: 'outbound', body: 'Nova', sentAt: '2026-08-20T10:10:00Z', authorName: 'Vinicius' },
    ]
    rerender(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={refreshedInitial} />)
    expect(screen.getAllByTestId('message-bubble')).toHaveLength(3)
  })

  it('marca como lida uma vez por conversationId: não repete em re-render, repete quando o id muda', () => {
    const { rerender } = render(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={initial} />)
    expect(markConversationRead).toHaveBeenCalledTimes(1)
    expect(markConversationRead).toHaveBeenCalledWith('c1')

    rerender(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={initial} />)
    expect(markConversationRead).toHaveBeenCalledTimes(1)

    rerender(<ConversationThread conversationId="c2" channel="whatsapp" initialMessages={initial} />)
    expect(markConversationRead).toHaveBeenCalledTimes(2)
    expect(markConversationRead).toHaveBeenLastCalledWith('c2')
  })
})
