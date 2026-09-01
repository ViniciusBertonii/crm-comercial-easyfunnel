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
        {/* key={id} força o remount completo ao trocar de conversa — Next.js reusa a instância
            deste componente entre navegações [id] dentro do mesmo layout, então sem isto o
            composer manteria rascunho digitado para a conversa anterior (achado 3 da revisão
            final). É o mecanismo primário; o guard interno de trackedConversationId no
            ConversationThread vira só um belt-and-suspenders redundante. */}
        <ConversationThread
          key={id}
          conversationId={id}
          channel={thread.channel}
          initialMessages={thread.messages}
        />
      </div>
      {/* key={id} pelo mesmo motivo: sem isto, o <select> de responsável e o estado de erro
          deste painel sobreviveriam à troca de conversa com os valores da conversa anterior. */}
      <ConversationSidePanel key={id} data={thread.sidePanel} />
    </div>
  )
}
