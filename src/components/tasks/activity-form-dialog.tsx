'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'

export type ActivityType = 'call' | 'meeting' | 'message' | 'email' | 'note' | 'follow_up' | 'custom'

const ACTIVITY_TYPE_LABELS: Record<ActivityType, string> = {
  call: 'Ligação', meeting: 'Reunião', message: 'Mensagem', email: 'E-mail', note: 'Nota', follow_up: 'Follow-up', custom: 'Personalizada',
}

export function ActivityFormDialog({
  open, onOpenChange, onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (values: { type: ActivityType; result: string; observations: string }) => Promise<{ ok: true } | { ok: false; message: string }>
}) {
  const [type, setType] = useState<ActivityType>('call')
  const [result, setResult] = useState('')
  const [observations, setObservations] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    const outcome = await onSubmit({ type, result, observations })
    setSubmitting(false)
    if (!outcome.ok) { setError(outcome.message); return }
    setError('')
    setType('call'); setResult(''); setObservations('')
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Registrar atividade</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="activity-type" className="block text-xs text-texto-suave">Tipo</label>
            <select id="activity-type" value={type} onChange={(e) => setType(e.target.value as ActivityType)} className="w-full rounded-md border border-linha px-2 py-1.5 text-sm">
              {Object.entries(ACTIVITY_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="activity-result" className="block text-xs text-texto-suave">Resultado</label>
            <input id="activity-result" value={result} onChange={(e) => setResult(e.target.value)} className="w-full rounded-md border border-linha px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label htmlFor="activity-observations" className="block text-xs text-texto-suave">Observações</label>
            <textarea id="activity-observations" value={observations} onChange={(e) => setObservations(e.target.value)} rows={2} className="w-full rounded-md border border-linha px-3 py-1.5 text-sm" />
          </div>
          {error && <p className="text-xs text-alerta">{error}</p>}
          <DialogFooter>
            <button type="submit" disabled={submitting} className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50">
              {submitting ? 'Salvando...' : 'Registrar'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
