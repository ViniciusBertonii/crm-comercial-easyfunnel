import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ConversationListItem } from '@/components/conversations/conversation-list-item'

const base = {
  id: 'c1', subjectName: 'João Silva', channel: 'whatsapp' as const,
  lastMessagePreview: 'Recebi a proposta', lastMessageAt: new Date().toISOString(),
  unreadCount: 0, assigneeName: 'Vinicius',
}

describe('ConversationListItem', () => {
  it('mostra nome, canal e preview', () => {
    render(<ConversationListItem data={base} href="/conversations/c1" active={false} />)
    expect(screen.getByText('João Silva')).toBeInTheDocument()
    expect(screen.getByText('WhatsApp')).toBeInTheDocument()
    expect(screen.getByText('Recebi a proposta')).toBeInTheDocument()
  })
  it('mostra o marcador de não-lidas quando unreadCount > 0', () => {
    render(<ConversationListItem data={{ ...base, unreadCount: 3 }} href="/c" active={false} />)
    expect(screen.getByLabelText('3 mensagens não lidas')).toBeInTheDocument()
  })
  it('não mostra marcador quando unreadCount é 0', () => {
    render(<ConversationListItem data={base} href="/c" active={false} />)
    expect(screen.queryByLabelText(/não lidas/)).not.toBeInTheDocument()
  })
})
