// src/app/(app)/calendar/calendar-client.tsx
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarView, type CalendarEvent, type CalendarViewMode } from '@/components/calendar/calendar-view'
import { TaskFormDialog, type TaskFormValues, type TaskType, type TaskPriority } from '@/components/tasks/task-form-dialog'
import { createTask, updateTask } from '@/server/tasks.actions'

type TaskSummary = { title: string; type: TaskType; priority: TaskPriority; owner_id: string | null }

function toISO(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function shiftDate(view: CalendarViewMode, dateISO: string, direction: 1 | -1): string {
  const [year, month, day] = dateISO.split('-').map(Number)
  if (view === 'day') return toISO(new Date(year, month - 1, day + direction))
  if (view === 'week') return toISO(new Date(year, month - 1, day + direction * 7))
  return toISO(new Date(year, month - 1 + direction, 1))
}

const VIEW_LABELS: { mode: CalendarViewMode; label: string }[] = [
  { mode: 'day', label: 'Dia' }, { mode: 'week', label: 'Semana' }, { mode: 'month', label: 'Mês' },
]

export function CalendarClient({
  organizationId, events, tasksById, owners, initialReferenceDate,
}: {
  organizationId: string
  events: CalendarEvent[]
  tasksById: Record<string, TaskSummary>
  owners: { id: string; name: string }[]
  initialReferenceDate: string
}) {
  const router = useRouter()
  const [view, setView] = useState<CalendarViewMode>('month')
  const [referenceDate, setReferenceDate] = useState(initialReferenceDate)
  const [createPrefill, setCreatePrefill] = useState<{ dueDate: string; dueTime: string } | null>(null)
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null)

  // Achado 5 da revisão final da Fase 3: `initialReferenceDate` vem de `todayISO()` calculado no
  // Server Component (`calendar/page.tsx`), que roda em UTC em produção — depois de ~21h no
  // horário de Brasília o servidor já "virou o dia" e a Agenda abriria no dia errado. Só o
  // navegador conhece o fuso horário real do usuário, então corrigimos `referenceDate` para o
  // "hoje" local assim que o componente monta no cliente. O valor do servidor continua servindo
  // de melhor palpite para o primeiro paint (SSR), evitando qualquer flash visual na maioria dos
  // casos — só diverge do valor corrigido perto da virada do dia.
  useEffect(() => {
    setReferenceDate(toISO(new Date()))
  }, [])

  function handleSlotClick(dateISO: string, timeHHMM: string) {
    setEditingTaskId(null)
    setCreatePrefill({ dueDate: dateISO, dueTime: timeHHMM })
  }

  function handleEventClick(event: CalendarEvent) {
    setCreatePrefill(null)
    setEditingTaskId(event.taskId)
  }

  async function handleSubmit(values: TaskFormValues) {
    if (editingTaskId) {
      const result = await updateTask(editingTaskId, {
        title: values.title, type: values.type, priority: values.priority, owner_id: values.ownerId,
        description: values.description || undefined,
      })
      if (!result.ok) return { ok: false as const, message: result.message }
      router.refresh()
      return { ok: true as const }
    }

    const result = await createTask(organizationId, {
      title: values.title, type: values.type, priority: values.priority, owner_id: values.ownerId,
      description: values.description || undefined, due_date: values.dueDate, due_time: values.dueTime,
    })
    if (!result.ok) return { ok: false as const, message: result.message }
    router.refresh()
    return { ok: true as const }
  }

  const dialogOpen = createPrefill !== null || editingTaskId !== null
  const editingSummary = editingTaskId ? tasksById[editingTaskId] : null
  // starts_at é wall-clock local sem fuso (ver 20260831130300_calendar_events.sql) — fatiar a
  // string ISO direto (sem passar por `new Date(...)`) evita qualquer conversão de fuso horário.
  const editingEvent = editingTaskId ? events.find((event) => event.taskId === editingTaskId) ?? null : null

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setReferenceDate(shiftDate(view, referenceDate, -1))} className="rounded-md border border-linha px-2 py-1 text-sm text-texto hover:bg-superficie-2">
            ← Anterior
          </button>
          <button type="button" onClick={() => setReferenceDate(toISO(new Date()))} className="rounded-md border border-linha px-2 py-1 text-sm text-texto hover:bg-superficie-2">
            Hoje
          </button>
          <button type="button" onClick={() => setReferenceDate(shiftDate(view, referenceDate, 1))} className="rounded-md border border-linha px-2 py-1 text-sm text-texto hover:bg-superficie-2">
            Próximo →
          </button>
        </div>
        <div className="flex items-center gap-1">
          {VIEW_LABELS.map(({ mode, label }) => (
            <button
              key={mode} type="button" aria-pressed={view === mode} onClick={() => setView(mode)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${view === mode ? 'bg-destaque text-sobre-destaque' : 'border border-linha text-texto hover:bg-superficie-2'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <CalendarView view={view} referenceDate={referenceDate} events={events} onSlotClick={handleSlotClick} onEventClick={handleEventClick} />

      {/*
        A prop `key` abaixo é um desvio deliberado em relação ao código literal do brief da
        Task 16 (mesma classe de bug já identificada e corrigida na Task 14): `<TaskFormDialog>`
        mantém seu próprio `useState` interno inicializado só na primeira montagem. Sem `key`,
        alternar `editingTaskId`/`createPrefill` NÃO remonta o diálogo — então clicar num slot
        vazio (dia 15) e depois em outro slot (dia 20) ou em um evento diferente mostraria os
        dados do primeiro clique, não do alvo atual. `key` muda sempre que o alvo muda
        (`editingTaskId` quando editando, ou a combinação data/hora do prefill quando criando),
        forçando uma remontagem completa a cada alvo diferente.
      */}
      <TaskFormDialog
        key={editingTaskId ?? (createPrefill ? `${createPrefill.dueDate}-${createPrefill.dueTime}` : 'new')}
        open={dialogOpen}
        onOpenChange={(open) => { if (!open) { setCreatePrefill(null); setEditingTaskId(null) } }}
        owners={owners}
        title={editingTaskId ? 'Editar tarefa' : 'Novo evento'}
        initialValues={editingTaskId && editingSummary
          ? {
              title: editingSummary.title, type: editingSummary.type, priority: editingSummary.priority, ownerId: editingSummary.owner_id,
              dueDate: editingEvent ? editingEvent.startsAt.slice(0, 10) : '', dueTime: editingEvent ? editingEvent.startsAt.slice(11, 16) : '',
            }
          : createPrefill
            ? { dueDate: createPrefill.dueDate, dueTime: createPrefill.dueTime }
            : undefined}
        dueFieldsDisabled={editingTaskId !== null}
        onSubmit={handleSubmit}
      />
    </div>
  )
}
