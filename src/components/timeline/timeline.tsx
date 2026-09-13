'use client'

import { useState } from 'react'
import { Pin, Trash2 } from 'lucide-react'
import { describeActivity, type ActivityLogItem } from '@/lib/activity-log'
import { CHANNEL_LABELS } from '@/lib/conversations'
import type { TimelineMessageItem } from '@/lib/conversation-types'

export type { TimelineMessageItem }

type NoteItem = { id: string; content: string; author_name: string; pinned: boolean; created_at: string }

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function Timeline({
  activityLog, notes, messages = [], onAddNote, onDeleteNote, onTogglePin,
}: {
  activityLog: ActivityLogItem[]
  notes: NoteItem[]
  messages?: TimelineMessageItem[]
  // Os três manipuladores de nota são opcionais: quem só quer mostrar o histórico em modo
  // leitura (a aba "Histórico" do painel lateral do negócio, spec C.4/Task 10) não passa
  // nenhum dos três, e os controles de escrita (form de nova nota, fixar, excluir) somem da
  // tela em vez de ficarem clicáveis sem efeito — um controle que não responde é pior do que
  // um controle ausente.
  onAddNote?: (content: string) => Promise<void>
  onDeleteNote?: (noteId: string) => void
  onTogglePin?: (noteId: string, pinned: boolean) => void
}) {
  const [draft, setDraft] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Notas fixadas primeiro, depois todo o resto por data decrescente — mesma ordenação que
  // `listNotesWithClient` já faz no servidor (`.order('pinned', desc).order('created_at', desc)`).
  // Sem isso o botão de fixar gravava o estado mas não tinha nenhum efeito visível.
  const merged = [
    ...activityLog.map((a) => ({ kind: 'activity' as const, timestamp: a.created_at, pinned: false, data: a })),
    ...notes.map((n) => ({ kind: 'note' as const, timestamp: n.created_at, pinned: n.pinned, data: n })),
    ...messages.map((m) => ({ kind: 'message' as const, timestamp: m.sent_at, pinned: false, data: m })),
  ].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  })

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!draft.trim() || !onAddNote) return
    setIsSubmitting(true)
    await onAddNote(draft.trim())
    setDraft('')
    setIsSubmitting(false)
  }

  return (
    <div className="space-y-4">
      {onAddNote ? (
        <form onSubmit={handleSubmit} className="space-y-2">
          <label htmlFor="new-note" className="text-xs text-texto-suave">Nova nota</label>
          <textarea
            id="new-note" value={draft} onChange={(e) => setDraft(e.target.value)}
            className="w-full rounded-md border border-linha px-3 py-1.5 text-sm" rows={2}
          />
          <button type="submit" disabled={isSubmitting} className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50">
            {isSubmitting ? 'Adicionando...' : 'Adicionar nota'}
          </button>
        </form>
      ) : null}

      <ul className="space-y-3">
        {merged.map((item) => (
          <li key={`${item.kind}-${item.data.id}`} className="rounded-lg border border-linha p-3 text-sm">
            <div className="mb-1 text-xs text-texto-suave">{formatDate(item.timestamp)}</div>
            {item.kind === 'activity' ? (
              <p className="text-texto-suave">{describeActivity(item.data)}</p>
            ) : item.kind === 'message' ? (
              <p className="text-texto-suave">
                {item.data.direction === 'outbound' ? '→' : '←'} {CHANNEL_LABELS[item.data.channel]}: &ldquo;{item.data.body}&rdquo;
              </p>
            ) : (
              <div>
                <p className="text-texto-forte">{item.data.content}</p>
                <div className="mt-1 flex items-center gap-3 text-xs text-texto-suave">
                  <span>{item.data.author_name}</span>
                  {onTogglePin ? (
                    <button type="button" aria-label="Fixar nota" onClick={() => onTogglePin(item.data.id, !item.data.pinned)}>
                      <Pin className={`h-3 w-3 ${item.data.pinned ? 'fill-destaque text-destaque' : ''}`} />
                    </button>
                  ) : null}
                  {onDeleteNote ? (
                    <button type="button" aria-label="Excluir nota" onClick={() => onDeleteNote(item.data.id)}>
                      <Trash2 className="h-3 w-3 hover:text-alerta" />
                    </button>
                  ) : null}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
