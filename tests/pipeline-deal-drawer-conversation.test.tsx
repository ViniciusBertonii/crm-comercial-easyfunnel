import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DealDrawerConversation } from '@/components/pipeline/deal-drawer-conversation'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const conversations = [
  {
    id: 'cv1', channel: 'email' as const, unreadCount: 2, lastMessageAt: '2026-09-10T10:00:00.000Z',
    messages: [{ id: 'm1', direction: 'inbound' as const, body: 'Bom dia', sentAt: '2026-09-10T10:00:00.000Z', authorName: null }],
  },
]

function renderColumn(over: Partial<React.ComponentProps<typeof DealDrawerConversation>> = {}) {
  return render(
    <DealDrawerConversation
      organizationId="org"
      contact={{ id: 'c1', name: 'Iara Souza' }}
      conversations={conversations}
      timelineMessages={[]}
      activityLog={[]}
      notes={[]}
      {...over}
    />,
  )
}

describe('DealDrawerConversation', () => {
  it('mostra uma aba por canal com conversa, mais Histórico', () => {
    renderColumn()
    expect(screen.getByRole('tab', { name: /E-mail/ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Histórico/ })).toBeInTheDocument()
  })

  it('mostra as mensagens do canal aberto', () => {
    renderColumn()
    expect(screen.getByText('Bom dia')).toBeInTheDocument()
  })

  it('diz a verdade sobre o envio: hoje registra, não envia', () => {
    renderColumn()
    expect(screen.getByText(/envio real a partir da 9\.3/i)).toBeInTheDocument()
  })

  it('mostra o WhatsApp como aba com cadeado, não escondida', async () => {
    renderColumn()
    const whatsapp = screen.getByRole('tab', { name: /WhatsApp/ })
    expect(whatsapp).toBeInTheDocument()
    expect(whatsapp).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(whatsapp)
    expect(screen.getByText(/em breve/i)).toBeInTheDocument()
  })

  it('oferece iniciar conversa num canal ainda sem conversa', async () => {
    renderColumn({ conversations: [] })
    expect(screen.getByRole('button', { name: /Iniciar conversa/ })).toBeInTheDocument()
  })

  it('pede um contato quando o negócio só tem empresa', () => {
    renderColumn({ contact: null })
    expect(screen.getByText(/Adicione um contato ao negócio para conversar/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Iniciar conversa/ })).not.toBeInTheDocument()
  })

  it('mostra atividade e nota reais na aba Histórico, não só mensagens', async () => {
    renderColumn({
      activityLog: [{ id: 'a1', event_type: 'created', payload: {}, created_at: '2026-09-01T10:00:00.000Z' }],
      notes: [{ id: 'n1', content: 'Cliente pediu desconto', author_name: 'Marcos', pinned: false, created_at: '2026-09-02T10:00:00.000Z' }],
    })
    await userEvent.click(screen.getByRole('tab', { name: /Histórico/ }))
    expect(screen.getByText('Registro criado')).toBeInTheDocument()
    expect(screen.getByText('Cliente pediu desconto')).toBeInTheDocument()
  })

  it('não mostra formulário de nova nota nem botões de fixar/excluir no Histórico deste painel', async () => {
    renderColumn({
      notes: [{ id: 'n1', content: 'Cliente pediu desconto', author_name: 'Marcos', pinned: false, created_at: '2026-09-02T10:00:00.000Z' }],
    })
    await userEvent.click(screen.getByRole('tab', { name: /Histórico/ }))
    expect(screen.queryByLabelText('Nova nota')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Fixar nota/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Excluir nota/ })).not.toBeInTheDocument()
  })
})
