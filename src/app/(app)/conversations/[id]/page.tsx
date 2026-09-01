import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getConversationThreadWithClient } from '@/server/conversations'
import { ConversationThread } from '@/components/conversations/conversation-thread'
import { ConversationSidePanel } from '@/components/conversations/conversation-side-panel'

export default async function ConversationThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const thread = await getConversationThreadWithClient(supabase, id)
  if (!thread) notFound()

  return (
    <div className="flex h-full">
      <div className="min-w-0 flex-1">
        <ConversationThread
          conversationId={id}
          channel={thread.channel}
          initialMessages={thread.messages}
        />
      </div>
      <ConversationSidePanel data={thread.sidePanel} />
    </div>
  )
}
