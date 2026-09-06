import type { Database } from '@/types/database.types'
import type { ConversationStatus, MessageDirection } from '@/lib/conversations'

// Extraído da Fase 5 conforme recomendação do revisor: estas formas precisam existir sem arrastar
// os componentes junto (a API/Fase 6 e módulos de servidor as consomem sem depender de
// Client Components de src/components/conversations e src/components/timeline).
//
// MessageDirection e ConversationStatus NÃO são redeclarados aqui como literais soltos — isso
// criaria uma segunda fonte de verdade que diverge em silêncio de um `alter type` no Postgres
// (o `tsc` não acusa dois tipos homônimos e estruturalmente iguais). A fonte única é
// `src/lib/conversations.ts`, que os deriva de `Database['public']['Enums']`; este módulo só
// reexporta.
export type { ConversationStatus, MessageDirection } from '@/lib/conversations'

const PREVIEW_MAX = 120

/**
 * Corta o corpo da mensagem em `PREVIEW_MAX` caracteres para exibição na
 * timeline (spec da Fase 5) — a timeline mostra um preview, não a mensagem
 * inteira. Acrescenta reticências só quando de fato corta algo.
 */
export function truncatePreview(body: string): string {
  return body.length > PREVIEW_MAX ? `${body.slice(0, PREVIEW_MAX)}…` : body
}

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
