import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

type AutomationRow = Database['public']['Tables']['automations']['Row']

export async function enqueueDealIdleJobs(supabase: SupabaseClient<Database>): Promise<number> {
  const { data: automations, error } = await supabase
    .from('automations')
    .select('id, organization_id, trigger_config')
    .eq('trigger_type', 'deal_idle')
    .eq('is_active', true)
  if (error) throw new Error('Não foi possível carregar automações deal_idle.')

  let enqueued = 0
  for (const automation of (automations ?? []) as Pick<AutomationRow, 'id' | 'organization_id' | 'trigger_config'>[]) {
    const idleDays = Number((automation.trigger_config as { idle_days?: number } | null)?.idle_days ?? 0)
    if (!idleDays) continue

    const cutoff = new Date(Date.now() - idleDays * 86_400_000).toISOString()
    const { data: deals } = await supabase
      .from('deals')
      .select('id, stage_entered_at')
      .eq('organization_id', automation.organization_id)
      .lt('stage_entered_at', cutoff)

    for (const deal of deals ?? []) {
      const { data: existing } = await supabase
        .from('automation_jobs')
        .select('id')
        .eq('automation_id', automation.id)
        .eq('record_id', deal.id)
        .eq('trigger_payload->>stage_entered_at' as never, deal.stage_entered_at as never)
        .limit(1)
      if (existing && existing.length > 0) continue

      const { error: insertError } = await supabase.from('automation_jobs').insert({
        organization_id: automation.organization_id,
        automation_id: automation.id,
        record_type: 'deal',
        record_id: deal.id,
        trigger_payload: { stage_entered_at: deal.stage_entered_at },
        root_event_id: crypto.randomUUID(),
      })
      if (!insertError) enqueued++
    }
  }
  return enqueued
}

export async function enqueueTaskDueNotifications(supabase: SupabaseClient<Database>): Promise<number> {
  const today = new Date().toISOString().slice(0, 10)
  const { data: tasks, error } = await supabase
    .from('tasks')
    .select('id, organization_id, title, owner_id')
    .eq('due_date', today)
    .eq('status', 'pending')
    .not('owner_id', 'is', null)
  if (error) throw new Error('Não foi possível carregar tarefas vencendo hoje.')

  let created = 0
  for (const task of tasks ?? []) {
    const { data: existing } = await supabase
      .from('notifications')
      .select('id')
      .eq('link_record_id', task.id)
      .eq('type', 'task_due')
      .limit(1)
    if (existing && existing.length > 0) continue

    const { error: insertError } = await supabase.from('notifications').insert({
      organization_id: task.organization_id,
      recipient_id: task.owner_id as string,
      type: 'task_due',
      title: `Tarefa vencendo hoje: ${task.title}`,
      link_record_id: task.id,
    })
    if (!insertError) created++
  }
  return created
}
