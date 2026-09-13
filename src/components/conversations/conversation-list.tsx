'use client'

import { useEffect, useRef, useState } from 'react'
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
  conversations, initialNextCursor = null, initialUnreadTotal,
  organizationId, currentUserId, role, onNewConversation,
}: {
  conversations: ConversationListEntry[]
  initialNextCursor?: string | null
  // Achado 1 da fix wave final da 8.4: total de não lidas agregado NO SERVIDOR, sobre todas as
  // linhas do filtro ativo — não sobre o prefixo carregado. Opcional porque os testes de unidade
  // deste componente renderizam a lista completa sem paginação (sem `organizationId`), caso em
  // que somar localmente (`totalUnread`) já é exato.
  initialUnreadTotal?: number
  organizationId?: string
  currentUserId: string
  role: InboxRole
  onNewConversation: () => void
}) {
  const [filter, setFilter] = useState<InboxFilter>(() => defaultInboxFilter(role))
  const [items, setItems] = useState(conversations)
  const [nextCursor, setNextCursor] = useState(initialNextCursor)
  const [unreadOverride, setUnreadOverride] = useState<number | null>(initialUnreadTotal ?? null)
  const [loadingMore, setLoadingMore] = useState(false)
  const pathname = usePathname()
  const isFirstRender = useRef(true)

  // Achado 1 da fix wave final da 8.4: até aqui o filtro por papel era aplicado só aqui, no
  // cliente, sobre o prefixo (`INBOX_PAGE_SIZE`) já carregado org-wide pelo layout — então uma
  // organização com mais conversas do que cabe numa página escondia conversas reais (vendedor
  // com conversas atribuídas mais antigas que a página, aba "Arquivadas" praticamente sempre
  // vazia). O predicado do filtro agora mora na consulta (`applyInboxFilter` em
  // `src/server/conversations.ts`) — quando há `organizationId` (app real, não os testes de
  // unidade deste componente), trocar de aba dispara uma busca nova do zero no servidor,
  // reiniciando cursor e itens em vez de só refiltrar o que já tinha sido carregado sob o filtro
  // anterior. `filterConversations` continua sendo aplicado abaixo sobre o resultado — é
  // idempotente sobre dado já filtrado no servidor, e é a única filtragem que existe quando não
  // há `organizationId` (testes, que passam a lista completa como prop).
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }
    if (!organizationId) return
    let cancelled = false
    // Sem `setLoadingMore(true)` síncrono aqui de propósito: chamar setState diretamente no
    // corpo do efeito (fora de um callback assíncrono) dispara o lint `react-hooks/set-state-in-effect`.
    // `loadingMore` reflete só o estado da paginação manual (`loadMore` abaixo); a troca de aba
    // não precisa de indicador de carregamento próprio.
    listMoreConversations(organizationId, filter).then((result) => {
      if (cancelled) return
      if (!result.ok) return
      setItems(result.data.entries)
      setNextCursor(result.data.nextCursor)
      setUnreadOverride(result.data.unreadTotal)
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só a troca de `filter` deve reiniciar a busca.
  }, [filter])

  async function loadMore() {
    if (!nextCursor || !organizationId || loadingMore) return
    setLoadingMore(true)
    const result = await listMoreConversations(organizationId, filter, nextCursor)
    setLoadingMore(false)
    if (!result.ok) return
    setItems((prev) => mergeById(prev, result.data.entries))
    setNextCursor(result.data.nextCursor)
    setUnreadOverride(result.data.unreadTotal)
  }

  const visible = filterConversations(items, { filter, currentUserId })
  const unread = unreadOverride ?? totalUnread(visible)

  return (
    <div className="flex h-full flex-col border-r border-linha">
      <div className="flex items-center justify-between gap-2 border-b border-linha p-3">
        <h1 className="text-sm font-semibold text-texto-forte">
          Conversas{unread > 0 && <span className="ml-1 rounded-sm bg-destaque px-1.5 text-xs text-sobre-destaque">{unread}</span>}
        </h1>
        <button
          type="button" onClick={onNewConversation}
          className="inline-flex items-center gap-1 rounded-md border border-linha px-2 py-1 text-xs text-texto hover:bg-superficie-2"
        >
          <Plus className="h-3 w-3" /> Nova conversa
        </button>
      </div>
      <div className="flex gap-1 border-b border-linha p-2">
        {FILTERS.map((f) => (
          <button
            key={f.key} type="button" onClick={() => setFilter(f.key)}
            className={`rounded-md px-2 py-1 text-xs ${filter === f.key ? 'bg-destaque text-sobre-destaque' : 'text-texto-suave hover:bg-superficie-2'}`}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto">
        {visible.length === 0 ? (
          <p className="p-4 text-center text-xs text-texto-suave">Nenhuma conversa neste filtro.</p>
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
            className="w-full p-3 text-center text-xs text-texto-suave hover:bg-superficie-2 disabled:opacity-50"
          >
            {loadingMore ? 'Carregando…' : 'Carregar mais'}
          </button>
        )}
      </div>
    </div>
  )
}
