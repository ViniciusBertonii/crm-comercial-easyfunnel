'use client'

import { useCallback, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ConversationList, type ConversationListEntry } from '@/components/conversations/conversation-list'
import { NewConversationDialog } from '@/components/conversations/new-conversation-dialog'
import { createConversation, searchInboxSubjects } from '@/server/conversations.actions'
import type { InboxRole } from '@/lib/conversations'

export function ConversationsShell({
  organizationId, conversations, nextCursor, initialUnreadTotal, role, currentUserId,
}: {
  organizationId: string
  conversations: ConversationListEntry[]
  nextCursor: string | null
  initialUnreadTotal: number
  role: InboxRole
  currentUserId: string
}) {
  const router = useRouter()
  const [dialogOpen, setDialogOpen] = useState(false)

  // Achado 4 da fix wave final da 8.4: `onSearch` estabilizado com `useCallback` — antes, uma
  // arrow nova a cada render entrava nas deps do efeito de busca em `NewConversationDialog`,
  // reiniciando o debounce de 300ms a cada re-render do shell (ex.: qualquer atualização de
  // `conversations` via `router.refresh()`).
  const handleSearch = useCallback(
    (query: string) => searchInboxSubjects(organizationId, query),
    [organizationId],
  )

  return (
    <>
      <ConversationList
        conversations={conversations} initialNextCursor={nextCursor}
        initialUnreadTotal={initialUnreadTotal}
        organizationId={organizationId} currentUserId={currentUserId} role={role}
        onNewConversation={() => setDialogOpen(true)}
      />
      <NewConversationDialog
        open={dialogOpen} onOpenChange={setDialogOpen}
        onSearch={handleSearch}
        onCreate={async (input) => {
          const result = await createConversation(organizationId, input)
          if (!result.ok) return { ok: false as const, message: result.message }
          router.refresh()
          router.push(`/conversations/${result.data.id}`)
          return { ok: true as const, id: result.data.id }
        }}
      />
    </>
  )
}
