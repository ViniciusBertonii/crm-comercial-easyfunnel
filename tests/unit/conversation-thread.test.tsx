import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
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

  it('faz router.refresh() após marcar como lida ao montar, para o badge da lista reconciliar (achado 2 da revisão final)', async () => {
    render(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={initial} />)
    await waitFor(() => expect(refresh).toHaveBeenCalled())
  })

  it('não chama router.refresh() ao montar quando markConversationRead falha', async () => {
    markConversationRead.mockResolvedValue({ ok: false, message: 'Falhou' })
    render(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={initial} />)
    await waitFor(() => expect(markConversationRead).toHaveBeenCalled())
    expect(refresh).not.toHaveBeenCalled()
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
    // O mount já dispara um router.refresh() (achado 2) assim que markConversationRead resolve;
    // espera esse refresh assentar e zera a contagem antes de testar que o ENVIO que falhou não
    // dispara um refresh adicional.
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1))
    refresh.mockClear()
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

  it('dedup favorece o CONTEÚDO vindo do servidor (initialMessages) sobre o apêndice local otimista quando os ids colidem', async () => {
    // O apêndice local otimista usa authorName: 'Você' (hardcoded em handleSend); o servidor,
    // após o refresh, resolve o nome real via join. Se o dedup mantivesse a versão local, a
    // bolha continuaria mostrando 'Você' para sempre, mesmo com o dado real disponível.
    sendMessage.mockResolvedValue({ ok: true, data: { id: 'm3', direction: 'outbound', body: 'Nova', sent_at: '2026-08-20T10:10:00Z', author_id: 'u1' } })
    const { rerender } = render(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={initial} />)
    await userEvent.type(screen.getByPlaceholderText(/escreva/i), 'Nova')
    await userEvent.click(screen.getByRole('button', { name: /enviar/i }))
    let bubbles = screen.getAllByTestId('message-bubble')
    expect(bubbles).toHaveLength(3)
    expect(bubbles[2]).toHaveTextContent('Você')

    // O servidor resolveu o autor real como 'Vinicius' (diferente do 'Você' local) para o
    // mesmo id m3 — a versão renderizada deve refletir essa, não a apensada localmente.
    const refreshedInitial: ThreadMessage[] = [
      ...initial,
      { id: 'm3', direction: 'outbound', body: 'Nova', sentAt: '2026-08-20T10:10:00Z', authorName: 'Vinicius' },
    ]
    rerender(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={refreshedInitial} />)
    bubbles = screen.getAllByTestId('message-bubble')
    expect(bubbles).toHaveLength(3)
    expect(bubbles[2]).toHaveTextContent('Vinicius')
    expect(bubbles[2]).not.toHaveTextContent('Você')
  })

  it('registrar mensagem recebida marca a conversa como lida de novo, evitando um badge fantasma na própria conversa (achado 2 da revisão final)', async () => {
    logInboundMessage.mockResolvedValue({
      ok: true, data: { id: 'm4', direction: 'inbound', body: 'Cheguei', sent_at: '2026-08-20T10:20:00Z', author_id: null },
    })
    render(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={initial} />)
    await waitFor(() => expect(markConversationRead).toHaveBeenCalledTimes(1))

    await userEvent.click(screen.getByRole('button', { name: /registrar mensagem recebida/i }))
    await userEvent.type(screen.getByLabelText(/texto recebido/i), 'Cheguei')
    await userEvent.click(screen.getByRole('button', { name: 'Registrar', exact: true }))

    // O trigger de banco incrementa unread_count porque a mensagem é inbound; sem a segunda
    // chamada a markConversationRead, a conversa que estamos vendo ganharia um badge de não lida
    // fantasma para uma mensagem que nós mesmos acabamos de registrar.
    await waitFor(() => expect(markConversationRead).toHaveBeenCalledTimes(2))
    expect(markConversationRead).toHaveBeenLastCalledWith('c1')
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
