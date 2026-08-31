'use client'

import { useState } from 'react'
import { Pin, Trash2 } from 'lucide-react'

type ActivityItem = { id: string; event_type: string; payload: Record<string, unknown>; created_at: string }
type NoteItem = { id: string; content: string; author_name: string; pinned: boolean; created_at: string }

function describeActivity(item: ActivityItem): string {
  switch (item.event_type) {
    case 'created': return 'Registro criado'
    case 'owner_changed': return 'Responsável alterado'
    case 'status_changed': return `Registro mudou o status de "${item.payload.old_value}" para "${item.payload.new_value}"`
    case 'tag_added': return 'Tag adicionada'
    case 'tag_removed': return 'Tag removida'
    case 'converted': return 'Convertido em contato'
    case 'field_changed': return 'Campo atualizado'
    case 'stage_changed': return 'Negócio mudou de etapa'
    case 'task_created': {
      const due = item.payload.due_date ? ` — ${item.payload.due_date}${item.payload.due_time ? ` ${String(item.payload.due_time).slice(0, 5)}` : ''}` : ''
      return `Tarefa criada: "${item.payload.title}"${due}`
    }
    case 'task_completed': return `Tarefa concluída: "${item.payload.title}"`
    case 'activity_logged': return item.payload.result ? `Atividade registrada: ${item.payload.result}` : 'Atividade registrada'
    default: return 'Atividade registrada'
  }
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function Timeline({
  activityLog, notes, onAddNote, onDeleteNote, onTogglePin,
}: {
  activityLog: ActivityItem[]
  notes: NoteItem[]
  onAddNote: (content: string) => Promise<void>
  onDeleteNote: (noteId: string) => void
  onTogglePin: (noteId: string, pinned: boolean) => void
}) {
  const [draft, setDraft] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Notas fixadas primeiro, depois todo o resto por data decrescente — mesma ordenação que
  // `listNotesWithClient` já faz no servidor (`.order('pinned', desc).order('created_at', desc)`).
  // Sem isso o botão de fixar gravava o estado mas não tinha nenhum efeito visível.
  const merged = [
    ...activityLog.map((a) => ({ kind: 'activity' as const, timestamp: a.created_at, pinned: false, data: a })),
    ...notes.map((n) => ({ kind: 'note' as const, timestamp: n.created_at, pinned: n.pinned, data: n })),
  ].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  })

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!draft.trim()) return
    setIsSubmitting(true)
    await onAddNote(draft.trim())
    setDraft('')
    setIsSubmitting(false)
  }

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="space-y-2">
        <label htmlFor="new-note" className="text-xs text-gray-500">Nova nota</label>
        <textarea
          id="new-note" value={draft} onChange={(e) => setDraft(e.target.value)}
          className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm" rows={2}
        />
        <button type="submit" disabled={isSubmitting} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
          {isSubmitting ? 'Adicionando...' : 'Adicionar nota'}
        </button>
      </form>

      <ul className="space-y-3">
        {merged.map((item) => (
          <li key={`${item.kind}-${item.data.id}`} className="rounded-lg border border-gray-100 p-3 text-sm">
            <div className="mb-1 text-xs text-gray-400">{formatDate(item.timestamp)}</div>
            {item.kind === 'activity' ? (
              <p className="text-gray-600">{describeActivity(item.data)}</p>
            ) : (
              <div>
                <p className="text-gray-800">{item.data.content}</p>
                <div className="mt-1 flex items-center gap-3 text-xs text-gray-400">
                  <span>{item.data.author_name}</span>
                  <button type="button" aria-label="Fixar nota" onClick={() => onTogglePin(item.data.id, !item.data.pinned)}>
                    <Pin className={`h-3 w-3 ${item.data.pinned ? 'fill-accent text-accent' : ''}`} />
                  </button>
                  <button type="button" aria-label="Excluir nota" onClick={() => onDeleteNote(item.data.id)}>
                    <Trash2 className="h-3 w-3 hover:text-danger-600" />
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
