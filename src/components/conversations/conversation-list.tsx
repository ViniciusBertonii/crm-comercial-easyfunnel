'use client'

import { useState } from 'react'
import { usePathname } from 'next/navigation'
import { Plus } from 'lucide-react'
import { ConversationListItem, type ConversationListItemData } from './conversation-list-item'
import { listMoreConversations } from '@/server/conversations.actions'
import {
  filterConversations, totalUnread, defaultInboxFilter,
  type InboxFilter, type InboxRole, type ConversationStatus,
} from '@/lib/conversations'

export type ConversationListEntry = ConversationListItemData & {
  assigneeId: string | null
  createdAt: string
  status: ConversationStatus
}

const FILTERS: { key: InboxFilter; label: string }[] = [
  { key: 'mine', label: 'Minhas' },
  { key: 'unassigned', label: 'Não atribuídas' },
  { key: 'all', label: 'Todas' },
  { key: 'archived', label: 'Arquivadas' },
]

// Merge por id: "quem vem depois vence" — mesma estratégia de dedupById em conversation-thread.tsx.
// Página nova entra por último para prevalecer sobre uma entrada já carregada com o mesmo id.
function mergeById(existing: ConversationListEntry[], incoming: ConversationListEntry[]) {
  const seen = new Map<string, ConversationListEntry>()
  for (const c of existing) seen.set(c.id, c)
  for (const c of incoming) seen.set(c.id, c)
  return [...seen.values()]
}

export function ConversationList({
  conversations, initialNextCursor = null, organizationId, currentUserId, role, onNewConversation,
}: {
  conversations: ConversationListEntry[]
  initialNextCursor?: string | null
  organizationId?: string
  currentUserId: string
  role: InboxRole
  onNewConversation: () => void
}) {
  const [filter, setFilter] = useState<InboxFilter>(() => defaultInboxFilter(role))
  const [items, setItems] = useState(conversations)
  const [nextCursor, setNextCursor] = useState(initialNextCursor)
  const [loadingMore, setLoadingMore] = useState(false)
  const pathname = usePathname()
  const visible = filterConversations(items, { filter, currentUserId })
  const unread = totalUnread(visible)

  async function loadMore() {
    if (!nextCursor || !organizationId || loadingMore) return
    setLoadingMore(true)
    const result = await listMoreConversations(organizationId, nextCursor)
    setLoadingMore(false)
    if (!result.ok) return
    setItems((prev) => mergeById(prev, result.data.entries))
    setNextCursor(result.data.nextCursor)
  }

  return (
    <div className="flex h-full flex-col border-r border-gray-200">
      <div className="flex items-center justify-between gap-2 border-b border-gray-200 p-3">
        <h1 className="text-sm font-semibold text-gray-900">
          Conversas{unread > 0 && <span className="ml-1 rounded-full bg-accent px-1.5 text-xs text-white">{unread}</span>}
        </h1>
        <button
          type="button" onClick={onNewConversation}
          className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50"
        >
          <Plus className="h-3 w-3" /> Nova conversa
        </button>
      </div>
      <div className="flex gap-1 border-b border-gray-200 p-2">
        {FILTERS.map((f) => (
          <button
            key={f.key} type="button" onClick={() => setFilter(f.key)}
            className={`rounded-md px-2 py-1 text-xs ${filter === f.key ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto">
        {visible.length === 0 ? (
          <p className="p-4 text-center text-xs text-gray-400">Nenhuma conversa neste filtro.</p>
        ) : (
          visible.map((c) => (
            <ConversationListItem
              key={c.id} data={c} href={`/conversations/${c.id}`} active={pathname === `/conversations/${c.id}`}
            />
          ))
        )}
        {nextCursor && (
          <button
            type="button" onClick={loadMore} disabled={loadingMore}
            className="w-full p-3 text-center text-xs text-gray-500 hover:bg-gray-50 disabled:opacity-50"
          >
            {loadingMore ? 'Carregando…' : 'Carregar mais'}
          </button>
        )}
      </div>
    </div>
  )
}
