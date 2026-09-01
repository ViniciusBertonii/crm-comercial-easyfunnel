'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { CHANNEL_ORDER, CHANNEL_LABELS, type ConversationChannel } from '@/lib/conversations'

export type NewConversationSubject = { type: 'lead' | 'contact'; id: string; name: string }

export function NewConversationDialog({
  open, onOpenChange, subjects, onCreate,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  subjects: NewConversationSubject[]
  onCreate: (input: {
    subjectType: 'lead' | 'contact'; subjectId: string; channel: ConversationChannel
  }) => Promise<{ ok: true; id: string } | { ok: false; message: string }>
}) {
  const [subjectKey, setSubjectKey] = useState('')
  const [channel, setChannel] = useState<ConversationChannel>('whatsapp')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!subjectKey) { setError('Escolha um contato ou lead.'); return }
    const [type, id] = subjectKey.split(':') as ['lead' | 'contact', string]
    setSubmitting(true)
    const result = await onCreate({ subjectType: type, subjectId: id, channel })
    setSubmitting(false)
    if (!result.ok) { setError(result.message); return }
    setError('')
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Nova conversa</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="nc-subject" className="block text-xs text-gray-500">Contato ou lead</label>
            <select
              id="nc-subject" value={subjectKey} onChange={(e) => setSubjectKey(e.target.value)}
              className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
            >
              <option value="">Selecione…</option>
              {subjects.map((s) => (
                <option key={`${s.type}:${s.id}`} value={`${s.type}:${s.id}`}>
                  {s.name} {s.type === 'lead' ? '(lead)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="nc-channel" className="block text-xs text-gray-500">Canal</label>
            <select
              id="nc-channel" value={channel} onChange={(e) => setChannel(e.target.value as ConversationChannel)}
              className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
            >
              {CHANNEL_ORDER.map((ch) => <option key={ch} value={ch}>{CHANNEL_LABELS[ch]}</option>)}
            </select>
          </div>
          {error && <p className="text-xs text-danger-600">{error}</p>}
          <DialogFooter>
            <button
              type="submit" disabled={submitting}
              className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {submitting ? 'Criando…' : 'Iniciar conversa'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
