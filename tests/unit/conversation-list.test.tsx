// tests/unit/conversation-list.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConversationList } from '@/components/conversations/conversation-list'

let pathnameValue = '/conversations'
vi.mock('next/navigation', () => ({ usePathname: () => pathnameValue }))

const mk = (over: Partial<Parameters<typeof ConversationList>[0]['conversations'][number]>) => ({
  id: 'c1', subjectName: 'João', channel: 'whatsapp' as const, lastMessagePreview: 'oi',
  lastMessageAt: '2026-08-20T10:00:00Z', unreadCount: 0, assigneeName: null,
  assigneeId: null, createdAt: '2026-08-01T00:00:00Z', status: 'open' as const, ...over,
})

describe('ConversationList', () => {
  it('vendedor abre no filtro "Minhas"', () => {
    pathnameValue = '/conversations'
    render(
      <ConversationList
        conversations={[mk({ id: 'a', assigneeId: 'me' }), mk({ id: 'b', assigneeId: 'other', subjectName: 'Maria' })]}
        currentUserId="me" role="vendedor" onNewConversation={vi.fn()}
      />,
    )
    expect(screen.getByText('João')).toBeInTheDocument()
    expect(screen.queryByText('Maria')).not.toBeInTheDocument()
  })

  it('gestor abre em "Todas" e trocar de filtro muda a lista', async () => {
    pathnameValue = '/conversations'
    render(
      <ConversationList
        conversations={[mk({ id: 'a', assigneeId: 'me' }), mk({ id: 'b', assigneeId: null, subjectName: 'Sem dono' })]}
        currentUserId="me" role="gestor" onNewConversation={vi.fn()}
      />,
    )
    expect(screen.getByText('João')).toBeInTheDocument()
    expect(screen.getByText('Sem dono')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Não atribuídas' }))
    expect(screen.queryByText('João')).not.toBeInTheDocument()
    expect(screen.getByText('Sem dono')).toBeInTheDocument()
  })

  it('mostra o total de não-lidas e dispara onNewConversation', async () => {
    pathnameValue = '/conversations'
    const onNew = vi.fn()
    render(
      <ConversationList
        conversations={[mk({ unreadCount: 2 }), mk({ id: 'c2', unreadCount: 3, subjectName: 'B' })]}
        currentUserId="me" role="gestor" onNewConversation={onNew}
      />,
    )
    expect(screen.getByText(/5/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /nova conversa/i }))
    expect(onNew).toHaveBeenCalled()
  })

  it('achado 4: conversa arquivada some das visões padrão e aparece só no filtro "Arquivadas"', async () => {
    pathnameValue = '/conversations'
    render(
      <ConversationList
        conversations={[
          mk({ id: 'a', subjectName: 'Ativa' }),
          mk({ id: 'b', subjectName: 'Arquivada', status: 'closed' }),
        ]}
        currentUserId="me" role="gestor" onNewConversation={vi.fn()}
      />,
    )
    expect(screen.getByText('Ativa')).toBeInTheDocument()
    expect(screen.queryByText('Arquivada')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Arquivadas' }))
    expect(screen.queryByText('Ativa')).not.toBeInTheDocument()
    expect(screen.getByText('Arquivada')).toBeInTheDocument()
  })

  it('marca a conversa cujo id bate com o pathname como ativa', () => {
    pathnameValue = '/conversations/a'
    render(
      <ConversationList
        conversations={[mk({ id: 'a', assigneeId: 'me' }), mk({ id: 'b', assigneeId: 'me', subjectName: 'Maria' })]}
        currentUserId="me" role="gestor" onNewConversation={vi.fn()}
      />,
    )
    expect(screen.getByRole('link', { name: /João/ })).toHaveClass('bg-superficie-2')
    expect(screen.getByRole('link', { name: /Maria/ })).not.toHaveClass('bg-superficie-2')
  })

  it('não marca nenhuma conversa como ativa quando o pathname não bate com nenhum id', () => {
    pathnameValue = '/conversations'
    render(
      <ConversationList
        conversations={[mk({ id: 'a', assigneeId: 'me' }), mk({ id: 'b', assigneeId: 'me', subjectName: 'Maria' })]}
        currentUserId="me" role="gestor" onNewConversation={vi.fn()}
      />,
    )
    expect(screen.getByRole('link', { name: /João/ })).not.toHaveClass('bg-superficie-2')
    expect(screen.getByRole('link', { name: /Maria/ })).not.toHaveClass('bg-superficie-2')
  })
})
