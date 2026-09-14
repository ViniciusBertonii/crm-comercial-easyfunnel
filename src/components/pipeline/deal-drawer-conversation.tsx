'use client'

import { useState } from 'react'
import { Lock } from 'lucide-react'
import { ConversationThread } from '@/components/conversations/conversation-thread'
import { Timeline } from '@/components/timeline/timeline'
import { createConversation } from '@/server/conversations.actions'
import { CHANNEL_LABELS, CHANNEL_ICONS, type ConversationChannel } from '@/lib/conversations'
import type { ActivityLogItem } from '@/lib/activity-log'
import type { ConversationRow } from '@/server/conversations'
import type { DealConversation } from '@/server/deal-conversations'
import type { DealDetail } from '@/server/deal-detail'

type ChannelTab = { kind: 'channel'; channel: ConversationChannel; conversation: DealConversation | null; locked: boolean }
type HistoryTab = { kind: 'history' }
type Tab = ChannelTab | HistoryTab

/**
 * Coluna da conversa do painel lateral do negócio (spec C.4, Task 10). Uma aba por canal —
 * E-mail e WhatsApp sempre presentes (WhatsApp com cadeado: o canal existe, só não está
 * conectado — não some da lista, que seria mais enganoso do que mostrar o cadeado), mais uma
 * aba por canal extra que já tenha conversa, mais Histórico.
 */
export function DealDrawerConversation({
  organizationId, contact, conversations, timelineMessages, activityLog, notes,
}: {
  organizationId: string
  contact: { id: string; name: string } | null
  conversations: DealConversation[]
  timelineMessages: DealDetail['timelineMessages']
  // `DealDetail['activityLog']` chega tipado como `unknown[]` (Task 8 não fixou o shape ali) —
  // mas em runtime é sempre o formato de `ActivityLogItem`, o mesmo que
  // `deal-detail-client.tsx` já assume ao passar para este mesmo `Timeline`. `notes`, por sua
  // vez, já é totalmente tipado em `DealDetail`, então usa o tipo de lá direto.
  activityLog: ActivityLogItem[]
  notes: DealDetail['notes']
}) {
  const byChannel = new Map(conversations.map((c) => [c.channel, c]))

  // Conversas criadas nesta sessão (via "Iniciar conversa"), que ainda não existem em
  // `conversations` porque essa prop só se atualiza quando o servidor recarrega o detalhe do
  // negócio. Guardadas por canal e mescladas por cima do que veio do carregamento.
  const [createdConversations, setCreatedConversations] = useState<Partial<Record<ConversationChannel, ConversationRow>>>({})
  const [creatingError, setCreatingError] = useState('')
  const [creatingChannel, setCreatingChannel] = useState<ConversationChannel | null>(null)

  function resolveConversation(channel: ConversationChannel): DealConversation | null {
    const created = createdConversations[channel]
    if (created) return { id: created.id, channel, unreadCount: 0, lastMessageAt: null, messages: [] }
    return byChannel.get(channel) ?? null
  }

  // Canais extras (fora e-mail/whatsapp) que já têm conversa real — um índice único por
  // (organização, contato, canal) no banco garante que cada canal aparece no máximo uma vez.
  const extraChannels = conversations.map((c) => c.channel).filter((ch) => ch !== 'email' && ch !== 'whatsapp')

  const channelTabs: ChannelTab[] = contact
    ? [
        ...extraChannels.map((channel) => ({ kind: 'channel' as const, channel, conversation: resolveConversation(channel), locked: false })),
        { kind: 'channel' as const, channel: 'email' as ConversationChannel, conversation: resolveConversation('email'), locked: false },
        // WhatsApp sempre com cadeado (honestidade obrigatória, spec C.4): o canal não está
        // conectado, não importa se já existe (hoje não existe) uma conversa registrada nele.
        { kind: 'channel' as const, channel: 'whatsapp' as ConversationChannel, conversation: resolveConversation('whatsapp'), locked: true },
      ]
    : []

  const tabs: Tab[] = contact ? [...channelTabs, { kind: 'history' }] : [{ kind: 'history' }]

  const [activeIndex, setActiveIndex] = useState(0)
  const active = tabs[Math.min(activeIndex, tabs.length - 1)]

  async function startConversation(channel: ConversationChannel) {
    if (!contact) return
    setCreatingChannel(channel)
    setCreatingError('')
    const result = await createConversation(organizationId, { subjectType: 'contact', subjectId: contact.id, channel })
    setCreatingChannel(null)
    if (!result.ok) { setCreatingError(result.message); return }
    // Sem `router.refresh()` aqui de propósito: a nova conversa já entra no estado local
    // (`createdConversations`), então a aba troca de "Iniciar conversa" para a thread na hora,
    // sem depender de um round-trip ao servidor. `ConversationThread`, por sua vez, tem seu
    // próprio `useRouter()` interno — que só é exercitado quando essa thread de fato monta.
    setCreatedConversations((prev) => ({ ...prev, [channel]: result.data }))
  }

  function tabLabel(tab: Tab): string {
    if (tab.kind === 'history') return 'Histórico'
    return CHANNEL_LABELS[tab.channel]
  }

  return (
    <div className="flex h-full flex-col gap-3">
      {!contact ? (
        <p className="text-[13px] text-texto-suave">Adicione um contato ao negócio para conversar.</p>
      ) : null}

      <div role="tablist" aria-label="Canais de conversa" className="flex flex-wrap gap-1 border-b border-linha pb-2">
        {tabs.map((tab, index) => {
          const isActive = index === activeIndex
          const isLocked = tab.kind === 'channel' && tab.locked
          const Icon = tab.kind === 'channel' ? CHANNEL_ICONS[tab.channel] : null
          return (
            <button
              key={tab.kind === 'history' ? 'history' : tab.channel}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-disabled={isLocked ? 'true' : undefined}
              onClick={() => setActiveIndex(index)}
              className={`flex items-center gap-1 rounded-sm border px-2.5 py-1 text-[12px] ${
                isActive ? 'border-destaque text-texto-forte' : 'border-linha text-texto-suave hover:text-texto'
              }`}
            >
              {Icon ? <Icon aria-hidden="true" strokeWidth={1.7} className="h-3 w-3" /> : null}
              {isLocked ? <Lock aria-hidden="true" strokeWidth={1.7} className="h-3 w-3" /> : null}
              {tabLabel(tab)}
            </button>
          )
        })}
      </div>

      <div role="tabpanel" className="min-h-0 flex-1">
        {active.kind === 'history' ? (
          // O Histórico é a linha do tempo de verdade do negócio — atividade, notas e
          // mensagens juntas — não só as mensagens. `activityLog`/`notes` já chegam prontos em
          // `DealDetail` (carregados pela Task 8), então entram aqui como vieram, sem esvaziar.
          // Os três manipuladores de nota ficam de fora (não passamos nenhum): editar nota é
          // fluxo da página cheia do negócio (`deal-detail-client.tsx`), não deste painel — e
          // `Timeline` esconde o formulário de nova nota e os botões de fixar/excluir quando o
          // manipulador correspondente não é passado, em vez de deixá-los clicáveis sem efeito.
          <Timeline activityLog={activityLog} notes={notes} messages={timelineMessages} />
        ) : active.locked ? (
          <p className="text-[13px] text-texto-suave">WhatsApp em breve — o canal ainda não está conectado.</p>
        ) : active.conversation ? (
          <div className="flex h-full flex-col gap-2">
            <p className="text-[11px] text-texto-suave">
              Enviar registra a mensagem no CRM — envio real a partir da 9.3
            </p>
            <div className="min-h-0 flex-1">
              <ConversationThread
                key={active.conversation.id}
                conversationId={active.conversation.id}
                channel={active.channel}
                initialMessages={active.conversation.messages}
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-start gap-2">
            <p className="text-[13px] text-texto-suave">Nenhuma conversa neste canal ainda.</p>
            <button
              type="button"
              disabled={creatingChannel === active.channel}
              onClick={() => void startConversation(active.channel)}
              className="rounded-sm bg-destaque px-2.5 py-1 text-[12px] font-medium text-sobre-destaque disabled:opacity-50"
            >
              Iniciar conversa por {CHANNEL_LABELS[active.channel].toLowerCase()}
            </button>
            {creatingError ? <p role="alert" className="text-[12px] text-alerta">{creatingError}</p> : null}
          </div>
        )}
      </div>
    </div>
  )
}
