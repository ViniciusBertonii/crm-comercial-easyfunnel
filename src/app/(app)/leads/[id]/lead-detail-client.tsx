'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { Timeline, type TimelineMessageItem } from '@/components/timeline/timeline'
import { CustomFieldsPanel } from '@/components/custom-fields/custom-fields-panel'
import { TagPicker } from '@/components/tags/tag-picker'
import { CompanyCombobox } from '@/components/companies/company-combobox'
import { convertLeadToContact, updateLead } from '@/server/leads.actions'
import { createCompany } from '@/server/companies.actions'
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
type Lead = {
  id: string; name: string; email: string | null; phone: string | null
  company: { id: string; name: string } | null
  status: string; temperature: string; converted_contact_id: string | null; tags: Tag[]
}
type LeadOpenTask = EntityOpenTask & { priority: 'low' | 'medium' | 'high'; owner_id: string | null }

export function LeadDetailClient({
  organizationId, lead, availableTags, availableCompanies,
  activityLog, notes, customFieldDefinitions, customFieldValues,
  openTasks, owners, timelineMessages,
}: {
  organizationId: string
  lead: Lead
  availableTags: Tag[]
  availableCompanies: { id: string; name: string }[]
  activityLog: { id: string; event_type: string; payload: Record<string, unknown>; created_at: string }[]
  notes: { id: string; content: string; author_name: string; pinned: boolean; created_at: string }[]
  customFieldDefinitions: (CustomFieldDefinitionLike & { id: string })[]
  customFieldValues: { definition_id: string; value: unknown }[]
  openTasks: LeadOpenTask[]
  owners: { id: string; name: string }[]
  timelineMessages: TimelineMessageItem[]
}) {
  const router = useRouter()
  const [convertOpen, setConvertOpen] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [name, setName] = useState(lead.name)
  const [email, setEmail] = useState(lead.email ?? '')
  const [phone, setPhone] = useState(lead.phone ?? '')
  const [companyId, setCompanyId] = useState<string | null>(lead.company?.id ?? null)
  const [actionError, setActionError] = useState('')
  const [taskDialogOpen, setTaskDialogOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<LeadOpenTask | null>(null)
  const [prefilledType, setPrefilledType] = useState<TaskType>('general')
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null)
  const [activityDialogOpen, setActivityDialogOpen] = useState(false)

  async function handleConvert() {
    const result = await convertLeadToContact(lead.id)
    setConvertOpen(false)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.push(`/contacts/${result.data.id}`)
  }

  async function handleSaveEdit() {
    const result = await updateLead(lead.id, {
      name, email: email || undefined, phone: phone || undefined, company_id: companyId,
    })
    if (!result.ok) { setActionError(result.message); return }
    setIsEditing(false)
    setActionError('')
    router.refresh()
  }

  async function handleCreateCompany(companyName: string) {
    const result = await createCompany(organizationId, { name: companyName })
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
          lead_id: lead.id,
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
    const result = await createActivity(organizationId, { ...values, lead_id: lead.id })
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
                <label htmlFor="edit-name" className="block text-xs text-texto-suave">Nome</label>
                <input id="edit-name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-md border border-linha px-2 py-1 text-lg font-semibold" />
                <label htmlFor="edit-email" className="block text-xs text-texto-suave">E-mail</label>
                <input id="edit-email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-md border border-linha px-2 py-1 text-sm" />
                <label htmlFor="edit-phone" className="block text-xs text-texto-suave">Telefone</label>
                <input id="edit-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-md border border-linha px-2 py-1 text-sm" />
                <span className="block text-xs text-texto-suave">Empresa</span>
                <CompanyCombobox
                  availableCompanies={availableCompanies}
                  selectedCompanyId={companyId}
                  onSelect={setCompanyId}
                  onCreateCompany={handleCreateCompany}
                />
                <button type="button" onClick={handleSaveEdit} className="rounded-md bg-destaque px-3 py-1 text-sm font-medium text-sobre-destaque">Salvar</button>
              </div>
            ) : (
              <>
                <h1 className="text-lg font-semibold text-texto-forte">{lead.name}</h1>
                {lead.company && (
                  <Link href={`/companies/${lead.company.id}`} className="text-sm text-texto-suave hover:underline">{lead.company.name}</Link>
                )}
                <p className="text-sm text-texto-suave">{lead.email} · {lead.phone}</p>
              </>
            )}
            <div className="mt-2">
              <TagPicker
                availableTags={availableTags}
                attachedTagIds={lead.tags.map((t) => t.id)}
                onAttach={async (tagId) => {
                  const result = await attachTag('lead', lead.id, tagId)
                  if (!result.ok) { setActionError(result.message); return }
                  setActionError('')
                  router.refresh()
                }}
                onDetach={async (tagId) => {
                  const result = await detachTag('lead', lead.id, tagId)
                  if (!result.ok) { setActionError(result.message); return }
                  setActionError('')
                  router.refresh()
                }}
                onCreateTag={handleCreateTagAndAttach}
              />
            </div>
            {actionError && <p className="mt-1 text-xs text-alerta">{actionError}</p>}
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={() => openTaskDialog('call')} className="rounded-md border border-linha px-3 py-1.5 text-sm text-texto hover:bg-superficie-2">Ligar</button>
            <button type="button" onClick={() => openTaskDialog('meeting')} className="rounded-md border border-linha px-3 py-1.5 text-sm text-texto hover:bg-superficie-2">Agendar</button>
            <button type="button" onClick={() => setIsEditing((v) => !v)} className="rounded-md border border-linha px-3 py-1.5 text-sm text-texto hover:bg-superficie-2">
              {isEditing ? 'Cancelar' : 'Editar'}
            </button>
            {lead.converted_contact_id ? (
              <Link href={`/contacts/${lead.converted_contact_id}`} className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90">
                Ver contato convertido
              </Link>
            ) : (
              <button type="button" onClick={() => setConvertOpen(true)} className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90">
                Converter em contato
              </button>
            )}
          </div>
        </div>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-texto">Negócios</h2>
          <p className="rounded-lg border border-dashed border-linha p-6 text-center text-sm text-texto-suave">Nenhum negócio ainda.</p>
        </section>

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
              const result = await createNote(organizationId, 'lead', lead.id, content)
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
              const result = await upsertCustomFieldValue(organizationId, definitionId, lead.id, value)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onCreateDefinition={async (input) => {
              const result = await createCustomFieldDefinition(organizationId, { entity_type: 'lead', ...input })
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onDelete={async (definitionId) => {
              const result = await deleteCustomFieldValue(definitionId, lead.id)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
          />
        </section>
      </div>

      <Dialog open={convertOpen} onOpenChange={setConvertOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Converter {lead.name} em contato?</DialogTitle>
            <DialogDescription>O lead fica marcado como convertido e um novo contato é criado com os mesmos dados.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button type="button" onClick={handleConvert} className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90">
              Confirmar conversão
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/*
        Desvio deliberado do brief da Task 18 (mesma classe de bug já corrigida nas Tasks 14 e
        16): sem `key`, o `useState` interno de <TaskFormDialog> só inicializa na primeira
        montagem, então alternar entre "Ligar" (call) → "Agendar" (meeting) → editar uma tarefa
        existente não atualizaria o formulário para o alvo/tipo atual. <TaskCompleteDialog> tem o
        mesmo problema (mais uma condição de corrida se fechado com uma conclusão pendente).
        `key={editingTask?.id ?? 'new-<tipo>'}` / `key={completingTaskId ?? 'none'}` força uma
        remontagem completa a cada alvo diferente.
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
