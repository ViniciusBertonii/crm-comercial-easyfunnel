import type { Database } from '@/types/database.types'

// Extraído da Fase 5 conforme recomendação do revisor: estas formas precisam existir sem arrastar
// os componentes junto (a API/Fase 6 e módulos de servidor as consomem sem depender de
// Client Components de src/components/conversations e src/components/timeline).
export type MessageDirection = 'inbound' | 'outbound'
export type ConversationStatus = 'open' | 'closed'

export type ThreadMessage = {
  id: string
  direction: MessageDirection
  body: string
  sentAt: string
  authorName: string | null
}

export type TimelineMessageItem = {
  id: string
  direction: MessageDirection
  channel: Database['public']['Enums']['conversation_channel']
  body: string
  sent_at: string
}

export type SidePanelData = {
  conversationId: string
  status: ConversationStatus
  assigneeId: string | null
  subject: { type: 'lead' | 'contact'; id: string; name: string; email: string | null; phone: string | null }
  tags: { id: string; name: string; color: string }[]
  deals: { id: string; title: string; stageName: string }[]
  openTasks: { id: string; title: string }[]
  owners: { id: string; name: string }[]
}
