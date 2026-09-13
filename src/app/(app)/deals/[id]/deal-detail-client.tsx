'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Timeline, type TimelineMessageItem } from '@/components/timeline/timeline'
import { CustomFieldsPanel } from '@/components/custom-fields/custom-fields-panel'
import { TagPicker } from '@/components/tags/tag-picker'
import { CompanyCombobox } from '@/components/companies/company-combobox'
import { ContactCombobox } from '@/components/contacts/contact-combobox'
import { updateDeal } from '@/server/deals.actions'
import { createCompany } from '@/server/companies.actions'
import { createContact } from '@/server/contacts.actions'
import { createNote, deleteNote, togglePinNote } from '@/server/notes.actions'
import {
  upsertCustomFieldValue, createCustomFieldDefinition, deleteCustomFieldValue,
} from '@/server/custom-fields.actions'
import { createTag, attachTag, detachTag } from '@/server/tags.actions'
import type { CustomFieldDefinitionLike } from '@/components/custom-fields/custom-field-input'
import { EntityTasksPanel, type EntityOpenTask } from '@/components/tasks/entity-tasks-panel'
import { ActivityFormDialog } from '@/components/tasks/activity-form-dialog'
import { TaskFormDialog, type TaskFormValues, type TaskType } from '@/components/tasks/task-form-dialog'
import { TaskCompleteDialog } from '@/components/tasks/task-complete-dialog'
import { createTask, updateTask, completeTask } from '@/server/tasks.actions'
import { createActivity } from '@/server/activities.actions'
import { daysInStageLabel } from '@/lib/deals'

type Tag = { id: string; name: string; color: string }
type Deal = {
  id: string; title: string; value: number | null; stage_name: string; stage_entered_at: string
  contact: { id: string; name: string } | null
  company: { id: string; name: string } | null
  expected_close_date: string | null
  probability: number | null
  tags: Tag[]
}
type DealOpenTask = EntityOpenTask & { priority: 'low' | 'medium' | 'high'; owner_id: string | null }

export function DealDetailClient({
  organizationId, deal, availableTags, availableCompanies, availableContacts,
  activityLog, notes, customFieldDefinitions, customFieldValues,
  openTasks, owners, timelineMessages,
}: {
  organizationId: string
  deal: Deal
  availableTags: Tag[]
  availableCompanies: { id: string; name: string }[]
  availableContacts: { id: string; name: string }[]
  activityLog: { id: string; event_type: string; payload: Record<string, unknown>; created_at: string }[]
  notes: { id: string; content: string; author_name: string; pinned: boolean; created_at: string }[]
  customFieldDefinitions: (CustomFieldDefinitionLike & { id: string })[]
  customFieldValues: { definition_id: string; value: unknown }[]
  openTasks: DealOpenTask[]
  owners: { id: string; name: string }[]
  timelineMessages: TimelineMessageItem[]
}) {
  const router = useRouter()
  const [isEditing, setIsEditing] = useState(false)
  const [title, setTitle] = useState(deal.title)
  const [value, setValue] = useState(deal.value != null ? String(deal.value) : '')
  const [expectedCloseDate, setExpectedCloseDate] = useState(deal.expected_close_date ?? '')
  const [probability, setProbability] = useState(deal.probability != null ? String(deal.probability) : '')
  const [contactId, setContactId] = useState<string | null>(deal.contact?.id ?? null)
  const [companyId, setCompanyId] = useState<string | null>(deal.company?.id ?? null)
  const [actionError, setActionError] = useState('')
  const [taskDialogOpen, setTaskDialogOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<DealOpenTask | null>(null)
  const [prefilledType, setPrefilledType] = useState<TaskType>('general')
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null)
  const [activityDialogOpen, setActivityDialogOpen] = useState(false)

  async function handleSaveEdit() {
    if (!contactId && !companyId) { setActionError('Selecione um contato ou uma empresa.'); return }
    const result = await updateDeal(deal.id, {
      title,
      value: value ? Number(value) : null,
      expected_close_date: expectedCloseDate || null,
      probability: probability ? Number(probability) : null,
      contact_id: contactId,
      company_id: companyId,
    })
    if (!result.ok) { setActionError(result.message); return }
    setIsEditing(false)
    setActionError('')
    router.refresh()
  }

  async function handleCreateCompany(name: string) {
    const result = await createCompany(organizationId, { name })
    if (!result.ok) throw new Error(result.message)
    return { id: result.data.id, name: result.data.name }
  }

  async function handleCreateContact(name: string) {
    const result = await createContact(organizationId, { name })
    if (!result.ok) throw new Error(result.message)
    return { id: result.data.id, name: result.data.name }
  }

  async function handleCreateTagAndAttach(tagName: string) {
    const result = await createTag(organizationId, tagName)
    if (!result.ok) throw new Error(result.message)
    return result.data
  }

  function openTaskDialog(type: TaskType = 'general') {
    setEditingTask(null)
    setPrefilledType(type)
    setTaskDialogOpen(true)
  }

  function handleTaskClick(taskId: string) {
    const task = openTasks.find((t) => t.id === taskId)
    if (!task) return
    setEditingTask(task)
    setTaskDialogOpen(true)
  }

  async function handleTaskSubmit(values: TaskFormValues) {
    const result = editingTask
      ? await updateTask(editingTask.id, {
          title: values.title, type: values.type, priority: values.priority, owner_id: values.ownerId,
          description: values.description || undefined,
        })
      : await createTask(organizationId, {
          title: values.title, type: values.type, priority: values.priority, owner_id: values.ownerId,
          description: values.description || undefined, due_date: values.dueDate || undefined, due_time: values.dueTime || undefined,
          deal_id: deal.id,
        })
    if (!result.ok) return { ok: false as const, message: result.message }
    router.refresh()
    return { ok: true as const }
  }

  async function handleCompleteTask(result: string, observations: string) {
    if (!completingTaskId) return { ok: false as const, message: 'Nenhuma tarefa selecionada.' }
    const outcome = await completeTask(completingTaskId, result, observations)
    if (!outcome.ok) return { ok: false as const, message: outcome.message }
    router.refresh()
    return { ok: true as const }
  }

  async function handleActivitySubmit(values: { type: Parameters<typeof createActivity>[1]['type']; result: string; observations: string }) {
    const result = await createActivity(organizationId, { ...values, deal_id: deal.id })
    if (!result.ok) return { ok: false as const, message: result.message }
    router.refresh()
    return { ok: true as const }
  }

  return (
    <div className="grid grid-cols-3 gap-6">
      <div className="col-span-2 space-y-4">
        <div className="flex items-start justify-between">
          <div>
            {isEditing ? (
              <div className="space-y-2">
                <label htmlFor="edit-title" className="block text-xs text-texto-suave">Título</label>
                <input id="edit-title" value={title} onChange={(e) => setTitle(e.target.value)} className="rounded-md border border-linha px-2 py-1 text-lg font-semibold" />
                <label htmlFor="edit-value" className="block text-xs text-texto-suave">Valor</label>
                <input id="edit-value" type="number" value={value} onChange={(e) => setValue(e.target.value)} className="rounded-md border border-linha px-2 py-1 text-sm" />
                <label htmlFor="edit-expected-date" className="block text-xs text-texto-suave">Previsão de fechamento</label>
                <input id="edit-expected-date" type="date" value={expectedCloseDate} onChange={(e) => setExpectedCloseDate(e.target.value)} className="rounded-md border border-linha px-2 py-1 text-sm" />
                <label htmlFor="edit-probability" className="block text-xs text-texto-suave">Probabilidade (%)</label>
                <input id="edit-probability" type="number" min={0} max={100} value={probability} onChange={(e) => setProbability(e.target.value)} className="rounded-md border border-linha px-2 py-1 text-sm" />
                <span className="block text-xs text-texto-suave">Contato</span>
                <ContactCombobox availableContacts={availableContacts} selectedContactId={contactId} onSelect={setContactId} onCreateContact={handleCreateContact} />
                <span className="block text-xs text-texto-suave">Empresa</span>
                <CompanyCombobox availableCompanies={availableCompanies} selectedCompanyId={companyId} onSelect={setCompanyId} onCreateCompany={handleCreateCompany} />
                <button type="button" onClick={handleSaveEdit} className="rounded-md bg-destaque px-3 py-1 text-sm font-medium text-sobre-destaque">Salvar</button>
              </div>
            ) : (
              <>
                <h1 className="text-lg font-semibold text-texto-forte">{deal.title}</h1>
                <p className="text-sm text-texto-suave">
                  Etapa: {deal.stage_name}
                  {' · '}
                  <Link href="/pipeline" className="hover:underline">Ver no pipeline</Link>
                </p>
                <p className="text-xs text-texto-suave">{daysInStageLabel(deal.stage_entered_at)}</p>
                {deal.value !== null && <p className="text-sm text-texto">{deal.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</p>}
                {deal.company && <Link href={`/companies/${deal.company.id}`} className="text-sm text-texto-suave hover:underline">{deal.company.name}</Link>}
                {deal.contact && <Link href={`/contacts/${deal.contact.id}`} className="block text-sm text-texto-suave hover:underline">{deal.contact.name}</Link>}
              </>
            )}
            <div className="mt-2">
              <TagPicker
                availableTags={availableTags}
                attachedTagIds={deal.tags.map((t) => t.id)}
                onAttach={async (tagId) => {
                  const result = await attachTag('deal', deal.id, tagId)
                  if (!result.ok) { setActionError(result.message); return }
                  setActionError('')
                  router.refresh()
                }}
                onDetach={async (tagId) => {
                  const result = await detachTag('deal', deal.id, tagId)
                  if (!result.ok) { setActionError(result.message); return }
                  setActionError('')
                  router.refresh()
                }}
                onCreateTag={handleCreateTagAndAttach}
              />
            </div>
            {actionError && <p className="mt-1 text-xs text-alerta">{actionError}</p>}
          </div>

          <button type="button" onClick={() => setIsEditing((v) => !v)} className="rounded-md border border-linha px-3 py-1.5 text-sm text-texto hover:bg-superficie-2">
            {isEditing ? 'Cancelar' : 'Editar'}
          </button>
        </div>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-texto">Tarefas e atividades</h2>
          <EntityTasksPanel
            tasks={openTasks}
            onCreateTask={() => openTaskDialog('general')}
            onCreateActivity={() => setActivityDialogOpen(true)}
            onTaskClick={handleTaskClick}
            onCompleteTask={setCompletingTaskId}
          />
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-texto">Histórico</h2>
          <Timeline
            activityLog={activityLog}
            notes={notes}
            messages={timelineMessages}
            onAddNote={async (content) => {
              const result = await createNote(organizationId, 'deal', deal.id, content)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onDeleteNote={async (noteId) => {
              const result = await deleteNote(noteId)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onTogglePin={async (noteId, pinned) => {
              const result = await togglePinNote(noteId, pinned)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
          />
        </section>
      </div>

      <div className="space-y-4">
        <section>
          <h2 className="mb-2 text-sm font-semibold text-texto">Campos personalizados</h2>
          <CustomFieldsPanel
            definitions={customFieldDefinitions}
            values={customFieldValues}
            onSave={async (definitionId, value) => {
              const result = await upsertCustomFieldValue(organizationId, definitionId, deal.id, value)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onCreateDefinition={async (input) => {
              const result = await createCustomFieldDefinition(organizationId, { entity_type: 'deal', ...input })
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onDelete={async (definitionId) => {
              const result = await deleteCustomFieldValue(definitionId, deal.id)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
          />
        </section>
      </div>

      {/*
        Desvio deliberado do brief da Task 19 (mesma classe de bug já corrigida nas Tasks 14, 16
        e 18): sem `key`, o `useState` interno de <TaskFormDialog> só inicializa na primeira
        montagem, então alternar entre editar tarefas diferentes (ou entre editar e criar, ou
        entre "+ Tarefa" e "Criar próximo follow-up") não atualizaria o formulário para o alvo
        atual. <TaskCompleteDialog> tem o mesmo problema (mais uma condição de corrida se fechado
        com uma conclusão pendente). Negócio não tem os atalhos "Ligar"/"Agendar" da Task 18, mas
        `onCreateNext` pré-seleciona `follow_up` (achado 4 da revisão final da Fase 3) — por isso
        a key segue o mesmo padrão de `lead-detail-client.tsx`: `new-${prefilledType}`.
      */}
      <TaskFormDialog
        key={editingTask?.id ?? `new-${prefilledType}`}
        open={taskDialogOpen}
        onOpenChange={setTaskDialogOpen}
        owners={owners}
        title={editingTask ? 'Editar tarefa' : 'Nova tarefa'}
        initialValues={editingTask
          ? {
              title: editingTask.title, type: editingTask.type, priority: editingTask.priority, ownerId: editingTask.owner_id,
              dueDate: editingTask.due_date ?? '', dueTime: editingTask.due_time ? editingTask.due_time.slice(0, 5) : '',
            }
          : { type: prefilledType }}
        dueFieldsDisabled={!!editingTask}
        onSubmit={handleTaskSubmit}
      />
      <TaskCompleteDialog
        key={completingTaskId ?? 'none'}
        open={completingTaskId !== null}
        onOpenChange={(open) => !open && setCompletingTaskId(null)}
        onComplete={handleCompleteTask}
        onCreateNext={() => openTaskDialog('follow_up')}
      />
      <ActivityFormDialog open={activityDialogOpen} onOpenChange={setActivityDialogOpen} onSubmit={handleActivitySubmit} />
    </div>
  )
}
