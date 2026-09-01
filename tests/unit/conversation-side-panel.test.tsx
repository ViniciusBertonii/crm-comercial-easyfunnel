import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConversationSidePanel } from '@/components/conversations/conversation-side-panel'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }))
const assignConversation = vi.fn().mockResolvedValue({ ok: true, data: {} })
const setConversationStatus = vi.fn().mockResolvedValue({ ok: true, data: {} })
vi.mock('@/server/conversations.actions', () => ({
  assignConversation: (...a: unknown[]) => assignConversation(...a),
  setConversationStatus: (...a: unknown[]) => setConversationStatus(...a),
}))

const data = {
  conversationId: 'c1', status: 'open' as const, assigneeId: null,
  subject: { type: 'contact' as const, id: 'ct1', name: 'João Silva', email: 'joao@x.com', phone: '11999' },
  tags: [{ id: 't1', name: 'VIP', color: '#f00' }],
  deals: [{ id: 'd1', title: 'Plano anual', stageName: 'Proposta enviada' }],
  openTasks: [{ id: 'k1', title: 'Ligar amanhã' }],
  owners: [{ id: 'u1', name: 'Vinicius' }, { id: 'u2', name: 'Ana' }],
}

beforeEach(() => vi.clearAllMocks())

describe('ConversationSidePanel', () => {
  it('mostra dados do contato, negócios e tarefas', () => {
    render(<ConversationSidePanel data={data} />)
    expect(screen.getByText('João Silva')).toBeInTheDocument()
    expect(screen.getByText('Plano anual')).toBeInTheDocument()
    expect(screen.getByText('Ligar amanhã')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /abrir contato/i })).toHaveAttribute('href', '/contacts/ct1')
  })

  it('trocar o responsável chama assignConversation', async () => {
    render(<ConversationSidePanel data={data} />)
    await userEvent.selectOptions(screen.getByLabelText('Responsável'), 'u2')
    expect(assignConversation).toHaveBeenCalledWith('c1', 'u2')
  })

  it('arquivar chama setConversationStatus com "closed"', async () => {
    render(<ConversationSidePanel data={data} />)
    await userEvent.click(screen.getByRole('button', { name: /arquivar/i }))
    expect(setConversationStatus).toHaveBeenCalledWith('c1', 'closed')
  })

  it('mostra erro e não atualiza a UI quando assignConversation falha', async () => {
    assignConversation.mockResolvedValueOnce({ ok: false, message: 'Falha ao atribuir.' })
    render(<ConversationSidePanel data={data} />)
    await userEvent.selectOptions(screen.getByLabelText('Responsável'), 'u2')
    expect(await screen.findByText('Falha ao atribuir.')).toBeInTheDocument()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('mostra erro quando setConversationStatus falha', async () => {
    setConversationStatus.mockResolvedValueOnce({ ok: false, message: 'Falha ao arquivar.' })
    render(<ConversationSidePanel data={data} />)
    await userEvent.click(screen.getByRole('button', { name: /arquivar/i }))
    expect(await screen.findByText('Falha ao arquivar.')).toBeInTheDocument()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('para sujeito do tipo lead, o link "Abrir lead" aponta para /leads/{id}', () => {
    const leadData = { ...data, subject: { type: 'lead' as const, id: 'l1', name: 'Maria Lead', email: null, phone: null } }
    render(<ConversationSidePanel data={leadData} />)
    expect(screen.getByRole('link', { name: /abrir lead/i })).toHaveAttribute('href', '/leads/l1')
  })

  it('quando status é "closed", mostra "Reabrir conversa" e chama setConversationStatus com "open"', async () => {
    const closedData = { ...data, status: 'closed' as const }
    render(<ConversationSidePanel data={closedData} />)
    const button = screen.getByRole('button', { name: /reabrir/i })
    await userEvent.click(button)
    expect(setConversationStatus).toHaveBeenCalledWith('c1', 'open')
  })
})
