'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { AUTOMATION_TRIGGER_LABELS, type AutomationTriggerType } from '@/lib/automation-graph'

const TRIGGER_ORDER: AutomationTriggerType[] = [
  'lead_created', 'deal_created', 'deal_stage_changed', 'deal_won', 'deal_lost',
  'tag_added', 'field_changed', 'task_completed', 'deal_idle',
]

export function TriggerPickerDialog({
  open, onOpenChange, onCreate,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreate: (input: {
    name: string; triggerType: AutomationTriggerType; triggerConfig: Record<string, unknown>
  }) => Promise<{ ok: true; id: string } | { ok: false; message: string }>
}) {
  const [name, setName] = useState('')
  const [triggerType, setTriggerType] = useState<AutomationTriggerType>('lead_created')
  const [idleDays, setIdleDays] = useState(7)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim()) { setError('Dê um nome pra automação.'); return }
    setSubmitting(true)
    const triggerConfig = triggerType === 'deal_idle' ? { idle_days: idleDays } : {}
    const result = await onCreate({ name: name.trim(), triggerType, triggerConfig })
    setSubmitting(false)
    if (!result.ok) { setError(result.message); return }
    setError('')
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Nova automação</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="ap-name" className="block text-xs text-texto-suave">Nome</label>
            <input
              id="ap-name" value={name} onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ap-trigger" className="block text-xs text-texto-suave">Gatilho</label>
            <select
              id="ap-trigger" value={triggerType}
              onChange={(e) => setTriggerType(e.target.value as AutomationTriggerType)}
              className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
            >
              {TRIGGER_ORDER.map((t) => <option key={t} value={t}>{AUTOMATION_TRIGGER_LABELS[t]}</option>)}
            </select>
          </div>
          {triggerType === 'deal_idle' && (
            <div>
              <label htmlFor="ap-idle-days" className="block text-xs text-texto-suave">Dias parado</label>
              <input
                id="ap-idle-days" type="number" min={1} value={idleDays}
                onChange={(e) => setIdleDays(Number(e.target.value))}
                className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
              />
            </div>
          )}
          {error && <p className="text-xs text-alerta">{error}</p>}
          <DialogFooter>
            <button
              type="submit" disabled={submitting}
              className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50"
            >
              {submitting ? 'Criando…' : 'Criar'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
