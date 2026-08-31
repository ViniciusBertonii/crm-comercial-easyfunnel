// src/app/(app)/tasks/tasks-list-client.tsx
'use client'

import { useEffect, useMemo, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { createTask, updateTask, deleteTask, completeTask, rescheduleTask } from '@/server/tasks.actions'
import { TaskFormDialog, type TaskFormValues, type TaskType } from '@/components/tasks/task-form-dialog'
import { TaskCompleteDialog } from '@/components/tasks/task-complete-dialog'
import { bucketizeTasks, type TaskBucket } from '@/lib/task-buckets'

type RelatedTo = { leadId?: string | null; contactId?: string | null; companyId?: string | null; dealId?: string | null }
type TaskRow = {
  id: string
  title: string
  type: 'call' | 'whatsapp' | 'email' | 'meeting' | 'follow_up' | 'general' | 'other'
  priority: 'low' | 'medium' | 'high'
  status: 'pending' | 'completed'
  due_date: string | null
  due_time: string | null
  owner_id: string | null
  contact: { id: string; name: string } | null
  company: { id: string; name: string } | null
  deal: { id: string; title: string; pipeline_id: string } | null
  lead: { id: string; name: string } | null
}

const BUCKET_LABELS: Record<TaskBucket, string> = {
  overdue: 'Atrasadas', today: 'Hoje', tomorrow: 'Amanhã', this_week: 'Esta semana', later: 'Futuras', completed: 'Concluídas',
}
const BUCKET_ORDER: TaskBucket[] = ['overdue', 'today', 'tomorrow', 'this_week', 'later', 'completed']

const TYPE_LABELS: Record<TaskRow['type'], string> = {
  call: 'Ligação', whatsapp: 'WhatsApp', email: 'E-mail', meeting: 'Reunião', follow_up: 'Follow-up', general: 'Tarefa geral', other: 'Outro',
}
const PRIORITY_LABELS: Record<TaskRow['priority'], string> = { low: 'Baixa', medium: 'Média', high: 'Alta' }

function relatedLabel(task: TaskRow): string | null {
  return task.contact?.name ?? task.company?.name ?? task.deal?.title ?? task.lead?.name ?? null
}

export function TasksListClient({
  organizationId, tasks, owners, pipelines,
}: {
  organizationId: string
  tasks: TaskRow[]
  owners: { id: string; name: string }[]
  pipelines: { id: string; name: string }[]
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [ownerFilter, setOwnerFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('')
  const [pipelineFilter, setPipelineFilter] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<TaskRow | null>(null)
  const [pendingRelatedTo, setPendingRelatedTo] = useState<RelatedTo>({})
  const [prefilledType, setPrefilledType] = useState<TaskType>('general')
  const [completingTask, setCompletingTask] = useState<TaskRow | null>(null)
  const [reschedulingId, setReschedulingId] = useState<string | null>(null)
  const [rescheduleDate, setRescheduleDate] = useState('')
  const [rescheduleTime, setRescheduleTime] = useState('')
  const [actionError, setActionError] = useState('')

  const newParam = searchParams.get('new')
  const [seenNewParam, setSeenNewParam] = useState<string | null | undefined>(undefined)
  if (newParam !== seenNewParam) {
    setSeenNewParam(newParam)
    if (newParam === '1') openCreateDialog()
  }

  useEffect(() => {
    if (newParam !== '1') return
    const params = new URLSearchParams(searchParams.toString())
    params.delete('new')
    const query = params.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [newParam, searchParams, pathname, router])

  const filtered = tasks.filter((task) => {
    if (ownerFilter && task.owner_id !== ownerFilter) return false
    if (typeFilter && task.type !== typeFilter) return false
    if (priorityFilter && task.priority !== priorityFilter) return false
    if (pipelineFilter && task.deal?.pipeline_id !== pipelineFilter) return false
    return true
  })

  const buckets = useMemo(() => bucketizeTasks(filtered), [filtered])

  function openCreateDialog(relatedTo: RelatedTo = {}, type: TaskType = 'general') {
    setEditingTask(null)
    setPendingRelatedTo(relatedTo)
    setPrefilledType(type)
    setDialogOpen(true)
  }

  function openEditDialog(task: TaskRow) {
    setEditingTask(task)
    setPendingRelatedTo({})
    setDialogOpen(true)
  }

  async function handleSubmit(values: TaskFormValues) {
    const input = {
      title: values.title, type: values.type, priority: values.priority,
      owner_id: values.ownerId, description: values.description || undefined,
      due_date: values.dueDate || undefined, due_time: values.dueTime || undefined,
      lead_id: pendingRelatedTo.leadId, contact_id: pendingRelatedTo.contactId,
      company_id: pendingRelatedTo.companyId, deal_id: pendingRelatedTo.dealId,
    }
    const result = editingTask
      ? await updateTask(editingTask.id, { title: input.title, type: input.type, priority: input.priority, owner_id: input.owner_id, description: input.description })
      : await createTask(organizationId, input)
    if (!result.ok) return { ok: false as const, message: result.message }
    router.refresh()
    return { ok: true as const }
  }

  async function handleComplete(result: string, observations: string) {
    if (!completingTask) return { ok: false as const, message: 'Nenhuma tarefa selecionada.' }
    const outcome = await completeTask(completingTask.id, result, observations)
    if (!outcome.ok) return { ok: false as const, message: outcome.message }
    router.refresh()
    return { ok: true as const }
  }

  function handleCreateNextFromCompleted() {
    if (!completingTask) return
    openCreateDialog({
      leadId: completingTask.lead?.id, contactId: completingTask.contact?.id,
      companyId: completingTask.company?.id, dealId: completingTask.deal?.id,
    }, 'follow_up')
  }

  async function handleDelete(taskId: string) {
    if (!window.confirm('Excluir esta tarefa?')) return
    const result = await deleteTask(taskId)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  async function handleReschedule(taskId: string) {
    if (!rescheduleDate) return
    const result = await rescheduleTask(taskId, rescheduleDate, rescheduleTime || undefined)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    setReschedulingId(null)
    router.refresh()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <select aria-label="Filtrar por responsável" value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1.5 text-sm">
            <option value="">Todos os responsáveis</option>
            {owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.name}</option>)}
          </select>
          <select aria-label="Filtrar por tipo" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1.5 text-sm">
            <option value="">Todos os tipos</option>
            {Object.entries(TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="Filtrar por prioridade" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1.5 text-sm">
            <option value="">Todas as prioridades</option>
            {Object.entries(PRIORITY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="Filtrar por pipeline" value={pipelineFilter} onChange={(e) => setPipelineFilter(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1.5 text-sm">
            <option value="">Todos os pipelines</option>
            {pipelines.map((pipeline) => <option key={pipeline.id} value={pipeline.id}>{pipeline.name}</option>)}
          </select>
        </div>
        <button type="button" onClick={() => openCreateDialog()} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
          + Nova tarefa
        </button>
      </div>

      {actionError && <p className="text-xs text-danger-600">{actionError}</p>}

      {BUCKET_ORDER.map((bucket) => (
        <section key={bucket}>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">{BUCKET_LABELS[bucket]}</h2>
          {buckets[bucket].length === 0 ? (
            <p className="rounded-lg border border-dashed border-gray-200 p-4 text-center text-xs text-gray-400">Nenhuma tarefa.</p>
          ) : (
            <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
              {buckets[bucket].map((task) => (
                <li key={task.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                  <div>
                    <p className="font-medium text-gray-900">{task.title}</p>
                    <p className="text-xs text-gray-500">
                      {TYPE_LABELS[task.type]} · {PRIORITY_LABELS[task.priority]}
                      {task.due_date && ` · ${task.due_date}${task.due_time ? ` ${task.due_time.slice(0, 5)}` : ''}`}
                      {relatedLabel(task) && ` · ${relatedLabel(task)}`}
                    </p>
                    {reschedulingId === task.id && (
                      <div className="mt-2 flex items-center gap-2">
                        <input type="date" aria-label="Nova data" value={rescheduleDate} onChange={(e) => setRescheduleDate(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1 text-xs" />
                        <input type="time" aria-label="Novo horário" value={rescheduleTime} onChange={(e) => setRescheduleTime(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1 text-xs" />
                        <button type="button" onClick={() => handleReschedule(task.id)} className="rounded-md bg-accent px-2 py-1 text-xs font-medium text-white">Salvar</button>
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {task.status === 'pending' && (
                      <>
                        <button type="button" onClick={() => setCompletingTask(task)} className="rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50">Concluir</button>
                        <button type="button" onClick={() => setReschedulingId(reschedulingId === task.id ? null : task.id)} className="rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50">Reagendar</button>
                        <button type="button" onClick={() => openEditDialog(task)} className="rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50">Editar</button>
                      </>
                    )}
                    <button type="button" onClick={() => handleDelete(task.id)} className="rounded-md border border-gray-200 px-2 py-1 text-xs text-danger-600 hover:bg-danger-50">Excluir</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      {/*
        As duas props `key` abaixo são um desvio deliberado em relação ao código literal do
        brief da Task 14: `<TaskFormDialog>`/`<TaskCompleteDialog>` mantêm seu próprio `useState`
        interno inicializado só na primeira montagem. Sem `key`, alternar `editingTask`/
        `completingTask` NÃO remonta o diálogo (só o Radix Dialog interno esconde/mostra o
        conteúdo) — então editar a Tarefa A e depois a Tarefa B mostraria os dados da primeira
        edição, nunca os da tarefa atual. `key={editingTask?.id ?? \`new-${prefilledType}\`}` /
        `key={completingTask?.id ?? 'none'}` força uma remontagem completa a cada tarefa
        diferente (ou modo "criar nova", incluindo a troca de `prefilledType` ao usar "Criar
        próximo follow-up" a partir de `<TaskCompleteDialog>` — achado 4 da revisão final da
        Fase 3), o que também evita uma condição de corrida em `TaskCompleteDialog`: fechar o
        diálogo enquanto uma conclusão anterior ainda está pendente e a promise resolver depois,
        contaminando a próxima tarefa.
      */}
      <TaskFormDialog
        key={editingTask?.id ?? `new-${prefilledType}`}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        owners={owners}
        title={editingTask ? 'Editar tarefa' : 'Nova tarefa'}
        initialValues={editingTask ? {
          title: editingTask.title, type: editingTask.type, priority: editingTask.priority, ownerId: editingTask.owner_id,
          dueDate: editingTask.due_date ?? '', dueTime: editingTask.due_time ? editingTask.due_time.slice(0, 5) : '',
        } : { type: prefilledType }}
        dueFieldsDisabled={!!editingTask}
        onSubmit={handleSubmit}
      />

      <TaskCompleteDialog
        key={completingTask?.id ?? 'none'}
        open={completingTask !== null}
        onOpenChange={(open) => !open && setCompletingTask(null)}
        onComplete={handleComplete}
        onCreateNext={handleCreateNextFromCompleted}
      />
    </div>
  )
}
