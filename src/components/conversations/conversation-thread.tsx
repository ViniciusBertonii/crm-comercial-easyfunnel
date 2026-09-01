'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChannelBadge } from './channel-badge'
import { MessageComposer } from './message-composer'
import { sendMessage, logInboundMessage, markConversationRead } from '@/server/conversations.actions'
import { formatRelativeTime } from '@/lib/dates'
import type { ConversationChannel } from '@/lib/conversations'
import type { MessageRow } from '@/server/conversations'

export type ThreadMessage = {
  id: string
  direction: 'inbound' | 'outbound'
  body: string
  sentAt: string
  authorName: string | null
}

function toThreadMessage(row: MessageRow, authorName: string | null): ThreadMessage {
  return { id: row.id, direction: row.direction, body: row.body, sentAt: row.sent_at, authorName }
}

function dedupById(messages: ThreadMessage[]): ThreadMessage[] {
  const seen = new Map<string, ThreadMessage>()
  for (const m of messages) seen.set(m.id, m)
  return [...seen.values()].sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime())
}

export function ConversationThread({
  conversationId, channel, initialMessages,
}: {
  conversationId: string
  channel: ConversationChannel
  initialMessages: ThreadMessage[]
}) {
  const router = useRouter()
  const [appended, setAppended] = useState<ThreadMessage[]>([])
  const [trackedConversationId, setTrackedConversationId] = useState(conversationId)

  // Reset optimistically-appended messages when switching conversations. Done during render
  // (React's "adjusting state when a prop changes" pattern) rather than in the effect below,
  // because calling setState synchronously inside an effect body trips the
  // react-hooks/set-state-in-effect lint rule and causes an extra cascading render.
  // Redundante desde que page.tsx passou a usar key={id} neste componente (achado 3 da revisão
  // final: isso força um remount completo, que já zera este estado sozinho) — mantido como
  // belt-and-suspenders porque é inofensivo e barato; não remover um sem entender o outro.
  if (conversationId !== trackedConversationId) {
    setTrackedConversationId(conversationId)
    setAppended([])
  }

  useEffect(() => {
    markConversationRead(conversationId).then((result) => {
      // A lista de conversas vive no layout pai, que não re-renderiza em navegação [id] (Next.js
      // reusa o layout) — sem o refresh aqui o badge de não lidas na coluna esquerda fica preso
      // no valor anterior até algo mais disparar um router.refresh() (achado 2 da revisão final).
      if (result.ok) router.refresh()
    })
    // router é estável entre renders (identidade do useRouter() do Next.js não muda) — de
    // propósito fora do array de deps, só conversationId deve disparar isto de novo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId])

  // dedupById faz "quem vem depois vence" quando os ids colidem; colocar initialMessages
  // (a versão autoritativa do servidor) por último garante que ela prevaleça sobre um
  // apêndice local otimista para o mesmo id, uma vez que o router.refresh() traga os
  // dados reais (nome de autor resolvido no servidor etc.).
  const messages = dedupById([...appended, ...initialMessages])

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-gray-200 p-3">
        <ChannelBadge channel={channel} />
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-4">
        {messages.map((m) => (
          <div
            key={m.id} data-testid="message-bubble"
            className={`max-w-[70%] rounded-lg px-3 py-2 text-sm ${
              m.direction === 'outbound' ? 'ml-auto bg-accent text-white' : 'bg-gray-100 text-gray-800'
            }`}
          >
            <p>{m.body}</p>
            <p className={`mt-1 text-xs ${m.direction === 'outbound' ? 'text-white/70' : 'text-gray-400'}`}>
              {m.authorName ? `${m.authorName} · ` : ''}{formatRelativeTime(m.sentAt)}
            </p>
          </div>
        ))}
      </div>
      <MessageComposer
        onSend={async (text) => {
          const result = await sendMessage(conversationId, text)
          if (!result.ok) return { ok: false, message: result.message }
          setAppended((prev) => [...prev, toThreadMessage(result.data, 'Você')])
          router.refresh()
          return { ok: true }
        }}
        onLogInbound={async (text, sentAt) => {
          const result = await logInboundMessage(conversationId, text, sentAt)
          if (!result.ok) return { ok: false, message: result.message }
          setAppended((prev) => [...prev, toThreadMessage(result.data, null)])
          // O trigger de sincronização incrementa unread_count porque a mensagem é inbound, mas
          // ela foi registrada por quem já está vendo esta conversa — não é de fato "não lida"
          // para ele. Zera de novo para evitar o badge fantasma (achado 2 da revisão final).
          await markConversationRead(conversationId)
          router.refresh()
          return { ok: true }
        }}
      />
    </div>
  )
}
