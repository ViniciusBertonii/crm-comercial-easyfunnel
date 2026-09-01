import { MessageCircle, Mail, MessageSquare, Phone, Camera, MessagesSquare, Globe, type LucideIcon } from 'lucide-react'
import type { Database } from '@/types/database.types'

export type ConversationChannel = Database['public']['Enums']['conversation_channel']
export type ConversationStatus = Database['public']['Enums']['conversation_status']
export type MessageDirection = Database['public']['Enums']['message_direction']
export type InboxRole = Database['public']['Enums']['membership_role']
export type InboxFilter = 'mine' | 'unassigned' | 'all' | 'archived'

export const CHANNEL_LABELS: Record<ConversationChannel, string> = {
  whatsapp: 'WhatsApp',
  email: 'E-mail',
  sms: 'SMS',
  phone: 'Telefone',
  instagram_dm: 'Instagram',
  facebook_messenger: 'Messenger',
  site_chat: 'Chat do site',
}

export const CHANNEL_ICONS: Record<ConversationChannel, LucideIcon> = {
  whatsapp: MessageCircle,
  email: Mail,
  sms: MessageSquare,
  phone: Phone,
  instagram_dm: Camera,
  facebook_messenger: MessagesSquare,
  site_chat: Globe,
}

export const CHANNEL_ORDER: ConversationChannel[] = [
  'whatsapp', 'email', 'sms', 'phone', 'instagram_dm', 'facebook_messenger', 'site_chat',
]

const ORG_WIDE_ROLES: InboxRole[] = ['admin', 'gestor', 'visualizador']

export function defaultInboxFilter(role: InboxRole): InboxFilter {
  return ORG_WIDE_ROLES.includes(role) ? 'all' : 'mine'
}

type FilterableConversation = {
  assigneeId: string | null; lastMessageAt: string | null; createdAt: string; status: ConversationStatus
}

export function filterConversations<T extends FilterableConversation>(
  list: T[],
  { filter, currentUserId }: { filter: InboxFilter; currentUserId: string },
): T[] {
  const filtered = list.filter((c) => {
    // "Arquivadas" é o único filtro que mostra conversas fechadas; nos demais elas ficam de fora
    // para não poluir a visão do dia a dia (achado 4 da revisão final).
    if (filter === 'archived') return c.status === 'closed'
    if (c.status === 'closed') return false
    if (filter === 'mine') return c.assigneeId === currentUserId
    if (filter === 'unassigned') return c.assigneeId === null
    return true
  })
  return filtered.sort((a, b) => {
    const at = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0
    const bt = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0
    if (at !== bt) return bt - at
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  })
}

export function totalUnread(list: { unreadCount: number }[]): number {
  return list.reduce((sum, c) => sum + c.unreadCount, 0)
}
