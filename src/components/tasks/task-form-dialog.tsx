'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'

export type TaskType = 'call' | 'whatsapp' | 'email' | 'meeting' | 'follow_up' | 'general' | 'other'
export type TaskPriority = 'low' | 'medium' | 'high'

export type TaskFormValues = {
  title: string
  type: TaskType
  ownerId: string | null
  dueDate: string
  dueTime: string
  priority: TaskPriority
  description: string
}

const TASK_TYPE_LABELS: Record<TaskType, string> = {
  call: 'Ligação', whatsapp: 'WhatsApp', email: 'E-mail', meeting: 'Reunião',
  follow_up: 'Follow-up', general: 'Tarefa geral', other: 'Outro',
}

const PRIORITY_LABELS: Record<TaskPriority, string> = { low: 'Baixa', medium: 'Média', high: 'Alta' }

const EMPTY_VALUES: TaskFormValues = {
  title: '', type: 'general', ownerId: null, dueDate: '', dueTime: '', priority: 'medium', description: '',
}

export function TaskFormDialog({
  open, onOpenChange, owners, initialValues, onSubmit, title = 'Nova tarefa', dueFieldsDisabled = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  owners: { id: string; name: string }[]
  initialValues?: Partial<TaskFormValues>
  onSubmit: (values: TaskFormValues) => Promise<{ ok: true } | { ok: false; message: string }>
  title?: string
  dueFieldsDisabled?: boolean
}) {
  const [values, setValues] = useState<TaskFormValues>({ ...EMPTY_VALUES, ...initialValues })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function update<K extends keyof TaskFormValues>(key: K, value: TaskFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }))
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!values.title.trim()) { setError('Informe um título.'); return }
    setSubmitting(true)
    const result = await onSubmit(values)
    setSubmitting(false)
    if (!result.ok) { setError(result.message); return }
    setError('')
    setValues(EMPTY_VALUES)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="task-title" className="block text-xs text-texto-suave">Título</label>
            <input
              id="task-title" value={values.title} onChange={(e) => update('title', e.target.value)}
              className="w-full rounded-md border border-linha px-3 py-1.5 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-type" className="block text-xs text-texto-suave">Tipo</label>
              <select
                id="task-type" value={values.type} onChange={(e) => update('type', e.target.value as TaskType)}
                className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
              >
                {Object.entries(TASK_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="task-priority" className="block text-xs text-texto-suave">Prioridade</label>
              <select
                id="task-priority" value={values.priority} onChange={(e) => update('priority', e.target.value as TaskPriority)}
                className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
              >
                {Object.entries(PRIORITY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-due-date" className="block text-xs text-texto-suave">Data</label>
              <input
                id="task-due-date" type="date" value={values.dueDate} onChange={(e) => update('dueDate', e.target.value)}
                disabled={dueFieldsDisabled}
                className="w-full rounded-md border border-linha px-2 py-1.5 text-sm disabled:bg-superficie-2 disabled:text-texto-suave"
              />
            </div>
            <div>
              <label htmlFor="task-due-time" className="block text-xs text-texto-suave">Horário</label>
              <input
                id="task-due-time" type="time" value={values.dueTime} onChange={(e) => update('dueTime', e.target.value)}
                disabled={dueFieldsDisabled}
                className="w-full rounded-md border border-linha px-2 py-1.5 text-sm disabled:bg-superficie-2 disabled:text-texto-suave"
              />
            </div>
          </div>
          {dueFieldsDisabled && (
            <p className="text-xs text-texto-suave">Para alterar data/horário, use a ação &quot;Reagendar&quot; na Central de Tarefas.</p>
          )}
          <div>
            <label htmlFor="task-owner" className="block text-xs text-texto-suave">Responsável</label>
            <select
              id="task-owner" value={values.ownerId ?? ''} onChange={(e) => update('ownerId', e.target.value || null)}
              className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
            >
              <option value="">Sem responsável</option>
              {owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="task-description" className="block text-xs text-texto-suave">Descrição</label>
            <textarea
              id="task-description" value={values.description} onChange={(e) => update('description', e.target.value)}
              rows={2} className="w-full rounded-md border border-linha px-3 py-1.5 text-sm"
            />
          </div>
          {error && <p className="text-xs text-alerta">{error}</p>}
          <DialogFooter>
            <button
              type="submit" disabled={submitting}
              className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50"
            >
              {submitting ? 'Salvando...' : 'Salvar tarefa'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
