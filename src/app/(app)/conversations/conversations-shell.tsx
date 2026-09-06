'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ConversationList, type ConversationListEntry } from '@/components/conversations/conversation-list'
import { NewConversationDialog, type NewConversationSubject } from '@/components/conversations/new-conversation-dialog'
import { createConversation } from '@/server/conversations.actions'
import type { InboxRole } from '@/lib/conversations'

export function ConversationsShell({
  organizationId, conversations, nextCursor, role, currentUserId, subjects,
}: {
  organizationId: string
  conversations: ConversationListEntry[]
  nextCursor: string | null
  role: InboxRole
  currentUserId: string
  subjects: NewConversationSubject[]
}) {
  const router = useRouter()
  const [dialogOpen, setDialogOpen] = useState(false)

  return (
    <>
      <ConversationList
        conversations={conversations} initialNextCursor={nextCursor}
        organizationId={organizationId} currentUserId={currentUserId} role={role}
        onNewConversation={() => setDialogOpen(true)}
      />
      <NewConversationDialog
        open={dialogOpen} onOpenChange={setDialogOpen} subjects={subjects}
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
