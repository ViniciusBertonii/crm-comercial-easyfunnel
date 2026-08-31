'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Timeline } from '@/components/timeline/timeline'
import { CustomFieldsPanel } from '@/components/custom-fields/custom-fields-panel'
import { TagPicker } from '@/components/tags/tag-picker'
import { updateCompany } from '@/server/companies.actions'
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

type Tag = { id: string; name: string; color: string }
type Company = { id: string; name: string; domain: string | null; tags: Tag[] }
type ContactSummary = { id: string; name: string; email: string | null }
type CompanyOpenTask = EntityOpenTask & { priority: 'low' | 'medium' | 'high'; owner_id: string | null }

export function CompanyDetailClient({
  organizationId, company, contacts, deals, availableTags, activityLog, notes, customFieldDefinitions, customFieldValues,
  openTasks, owners,
}: {
  organizationId: string
  company: Company
  contacts: ContactSummary[]
  deals: { id: string; title: string; stage_name: string }[]
  availableTags: Tag[]
  activityLog: { id: string; event_type: string; payload: Record<string, unknown>; created_at: string }[]
  notes: { id: string; content: string; author_name: string; pinned: boolean; created_at: string }[]
  customFieldDefinitions: (CustomFieldDefinitionLike & { id: string })[]
  customFieldValues: { definition_id: string; value: unknown }[]
  openTasks: CompanyOpenTask[]
  owners: { id: string; name: string }[]
}) {
  const router = useRouter()
  const [isEditing, setIsEditing] = useState(false)
  const [name, setName] = useState(company.name)
  const [domain, setDomain] = useState(company.domain ?? '')
  const [actionError, setActionError] = useState('')
  const [taskDialogOpen, setTaskDialogOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<CompanyOpenTask | null>(null)
  const [prefilledType, setPrefilledType] = useState<TaskType>('general')
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null)
  const [activityDialogOpen, setActivityDialogOpen] = useState(false)

  async function handleSaveEdit() {
    const result = await updateCompany(company.id, { name, domain: domain || undefined })
    if (!result.ok) { setActionError(result.message); return }
    setIsEditing(false)
    setActionError('')
    router.refresh()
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
          company_id: company.id,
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
    const result = await createActivity(organizationId, { ...values, company_id: company.id })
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
                <label htmlFor="edit-name" className="block text-xs text-gray-500">Nome</label>
                <input id="edit-name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1 text-lg font-semibold" />
                <label htmlFor="edit-domain" className="block text-xs text-gray-500">Domínio</label>
                <input id="edit-domain" value={domain} onChange={(e) => setDomain(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1 text-sm" />
                <button type="button" onClick={handleSaveEdit} className="rounded-md bg-accent px-3 py-1 text-sm font-medium text-white">Salvar</button>
              </div>
            ) : (
              <>
                <h1 className="text-lg font-semibold text-gray-900">{company.name}</h1>
                {company.domain && <p className="text-sm text-gray-500">{company.domain}</p>}
              </>
            )}
            {actionError && <p className="mt-1 text-xs text-danger-600">{actionError}</p>}
            <div className="mt-2">
              <TagPicker
                availableTags={availableTags}
                attachedTagIds={company.tags.map((t) => t.id)}
                onAttach={async (tagId) => {
                  const result = await attachTag('company', company.id, tagId)
                  if (!result.ok) { setActionError(result.message); return }
                  setActionError('')
                  router.refresh()
                }}
                onDetach={async (tagId) => {
                  const result = await detachTag('company', company.id, tagId)
                  if (!result.ok) { setActionError(result.message); return }
                  setActionError('')
                  router.refresh()
                }}
                onCreateTag={handleCreateTagAndAttach}
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setIsEditing((v) => !v)} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
              {isEditing ? 'Cancelar' : 'Editar'}
            </button>
          </div>
        </div>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">Contatos</h2>
          {contacts.length === 0 ? (
            <p className="rounded-lg border border-dashed border-gray-200 p-6 text-center text-sm text-gray-400">Nenhum contato vinculado ainda.</p>
          ) : (
            <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
              {contacts.map((contact) => (
                <li key={contact.id} className="p-3 text-sm">
                  <Link href={`/contacts/${contact.id}`} className="font-medium text-gray-900 hover:underline">{contact.name}</Link>
                  <span className="ml-2 text-gray-500">{contact.email}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">Negócios</h2>
          {deals.length === 0 ? (
            <p className="rounded-lg border border-dashed border-gray-200 p-6 text-center text-sm text-gray-400">Nenhum negócio ainda.</p>
          ) : (
            <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
              {deals.map((deal) => (
                <li key={deal.id} className="p-3 text-sm">
                  <Link href={`/deals/${deal.id}`} className="font-medium text-gray-900 hover:underline">{deal.title}</Link>
                  <span className="ml-2 text-gray-500">{deal.stage_name}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">Tarefas e atividades</h2>
          <EntityTasksPanel
            tasks={openTasks}
            onCreateTask={() => openTaskDialog('general')}
            onCreateActivity={() => setActivityDialogOpen(true)}
            onTaskClick={handleTaskClick}
            onCompleteTask={setCompletingTaskId}
          />
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">Histórico</h2>
          <Timeline
            activityLog={activityLog}
            notes={notes}
            onAddNote={async (content) => {
              const result = await createNote(organizationId, 'company', company.id, content)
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
          <h2 className="mb-2 text-sm font-semibold text-gray-700">Campos personalizados</h2>
          <CustomFieldsPanel
            definitions={customFieldDefinitions}
            values={customFieldValues}
            onSave={async (definitionId, value) => {
              const result = await upsertCustomFieldValue(organizationId, definitionId, company.id, value)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onCreateDefinition={async (input) => {
              const result = await createCustomFieldDefinition(organizationId, { entity_type: 'company', ...input })
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onDelete={async (definitionId) => {
              const result = await deleteCustomFieldValue(definitionId, company.id)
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
        com uma conclusão pendente). Empresa não tem os atalhos "Ligar"/"Agendar" da Task 18, mas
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
