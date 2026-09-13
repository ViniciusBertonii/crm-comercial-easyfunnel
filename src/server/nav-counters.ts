import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { getLocalDateISO } from '@/lib/dates'

export type NavCounters = {
  openLeads: number
  openDeals: number
  unreadConversations: number
  tasksToday: number
}

const OPEN_LEAD_STATUSES = ['novo', 'contatado', 'qualificado'] as const

/**
 * Contadores da barra lateral. Uma falha aqui NUNCA derruba a casca: loga e devolve 0, no mesmo
 * espírito de src/server/home.ts. Tudo passa pela RLS do usuário — nunca service role.
 */
export async function getNavCountersWithClient(
  supabase: SupabaseClient<Database>, organizationId: string, userId: string, now: Date = new Date(),
): Promise<NavCounters> {
  const today = getLocalDateISO(now)

  const [leads, deals, conversations, tasks] = await Promise.all([
    supabase.from('leads').select('id', { count: 'exact', head: true })
      .eq('organization_id', organizationId).in('status', [...OPEN_LEAD_STATUSES]),
    supabase.from('deals').select('id, pipeline_stages!inner(stage_type)', { count: 'exact', head: true })
      .eq('organization_id', organizationId).eq('pipeline_stages.stage_type', 'open'),
    supabase.from('conversations').select('unread_count')
      .eq('organization_id', organizationId).eq('assignee_id', userId).eq('status', 'open').gt('unread_count', 0),
    supabase.from('tasks').select('id', { count: 'exact', head: true })
      .eq('organization_id', organizationId).eq('owner_id', userId).eq('status', 'pending').eq('due_date', today),
  ])

  for (const [name, result] of [['leads', leads], ['deals', deals], ['conversations', conversations], ['tasks', tasks]] as const) {
    if (result.error) console.error(`[nav-counters] ${name} falhou:`, result.error)
  }

  return {
    openLeads: leads.count ?? 0,
    openDeals: deals.count ?? 0,
    unreadConversations: (conversations.data ?? []).reduce((sum, c) => sum + c.unread_count, 0),
    tasksToday: tasks.count ?? 0,
  }
}
