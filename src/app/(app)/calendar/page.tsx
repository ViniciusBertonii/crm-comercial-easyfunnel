import { createClient } from '@/lib/supabase/server'
import { CalendarClient } from './calendar-client'

function todayISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default async function CalendarPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const { data: eventsRaw } = await supabase
    .from('calendar_events').select('id, task_id, title, type, starts_at').eq('organization_id', organizationId).order('starts_at')
  const events = (eventsRaw ?? []).map((event) => ({
    id: event.id, taskId: event.task_id, title: event.title, type: event.type, startsAt: String(event.starts_at),
  }))

  const { data: tasksRaw } = await supabase
    .from('tasks').select('id, title, type, priority, owner_id').eq('organization_id', organizationId).not('due_time', 'is', null)
  const tasksById = Object.fromEntries((tasksRaw ?? []).map((task) => [task.id, {
    title: task.title, type: task.type, priority: task.priority, owner_id: task.owner_id,
  }]))

  const { data: members } = await supabase
    .from('memberships').select('user_id, profiles(id, full_name, email)').eq('organization_id', organizationId)
  const owners = (members ?? []).map((m) => {
    const profile = m.profiles as unknown as { id: string; full_name: string | null; email: string }
    return { id: profile.id, name: profile.full_name ?? profile.email }
  })

  return (
    <CalendarClient
      organizationId={organizationId}
      events={events as never}
      tasksById={tasksById as never}
      owners={owners}
      initialReferenceDate={todayISO()}
    />
  )
}
