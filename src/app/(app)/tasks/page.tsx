import { createClient } from '@/lib/supabase/server'
import { TasksListClient } from './tasks-list-client'

export default async function TasksPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const { data: tasksRaw } = await supabase
    .from('tasks')
    .select('*, contacts(id, name), companies(id, name), deals(id, title, pipeline_id), leads(id, name)')
    .eq('organization_id', organizationId)
    .order('due_date', { ascending: true, nullsFirst: false })

  const tasks = (tasksRaw ?? []).map((task) => ({
    id: task.id, title: task.title, type: task.type, priority: task.priority, status: task.status,
    due_date: task.due_date, due_time: task.due_time, owner_id: task.owner_id,
    contact: task.contacts as { id: string; name: string } | null,
    company: task.companies as { id: string; name: string } | null,
    deal: task.deals as { id: string; title: string; pipeline_id: string } | null,
    lead: task.leads as { id: string; name: string } | null,
  }))

  const { data: members } = await supabase
    .from('memberships').select('user_id, profiles(id, full_name, email)').eq('organization_id', organizationId)
  const owners = (members ?? []).map((m) => {
    const profile = m.profiles as unknown as { id: string; full_name: string | null; email: string }
    return { id: profile.id, name: profile.full_name ?? profile.email }
  })

  const { data: pipelinesRaw } = await supabase
    .from('pipelines').select('id, name').eq('organization_id', organizationId).order('created_at')

  return <TasksListClient organizationId={organizationId} tasks={tasks as never} owners={owners} pipelines={pipelinesRaw ?? []} />
}
