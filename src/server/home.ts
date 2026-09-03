// src/server/home.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { getLocalDateISO, addLocalDays } from '@/lib/dates'
import { bucketizeTasks } from '@/lib/task-buckets'
import { rankDealsNeedingAttention, summarizePersonalStats, type AttentionReason, type PersonalStats } from '@/lib/home'
import { describeActivity, type ActivityLogItem } from '@/lib/activity-log'

export type HomeRole = 'admin' | 'gestor' | 'vendedor' | 'sdr' | 'visualizador'

export type HomeTaskItem = {
  id: string
  title: string
  type: 'call' | 'whatsapp' | 'email' | 'meeting' | 'follow_up' | 'general' | 'other'
  dueDate: string | null
  dueTime: string | null
  relatedLabel: string | null
}

export type HomeDealAttentionItem = { id: string; title: string; value: number | null; reasons: AttentionReason[] }
export type HomeLeadItem = { id: string; name: string; source: string | null; createdAt: string }
export type HomeAgendaItem = { id: string; title: string; type: string; startsAt: string }
export type HomeActivityItem = {
  id: string; description: string; createdAt: string
  recordType: 'lead' | 'contact' | 'company' | 'deal'; recordId: string
}

export type HomeTasksToday = {
  overdue: HomeTaskItem[]; today: HomeTaskItem[]; upcoming: HomeTaskItem[]
  overdueTotal: number; todayTotal: number; upcomingTotal: number
}

export type HomeData = {
  role: HomeRole
  tasksToday: HomeTasksToday
  dealsNeedingAttention: HomeDealAttentionItem[]
  recentLeads: HomeLeadItem[]
  agenda: HomeAgendaItem[]
  personalStats: PersonalStats
  recentActivity: HomeActivityItem[]
}

function isOrgWideRole(role: HomeRole): boolean {
  return role === 'admin' || role === 'gestor' || role === 'visualizador'
}

function relatedLabel(row: {
  contacts: { name: string } | null; companies: { name: string } | null
  deals: { title: string } | null; leads: { name: string } | null
}): string | null {
  return row.contacts?.name ?? row.companies?.name ?? row.deals?.title ?? row.leads?.name ?? null
}

async function fetchTasksToday(supabase: SupabaseClient<Database>, organizationId: string, viewerId: string): Promise<HomeTasksToday> {
  const { data, error } = await supabase
    .from('tasks')
    .select('id, title, type, due_date, due_time, contacts(name), companies(name), deals(title), leads(name)')
    .eq('organization_id', organizationId)
    .eq('owner_id', viewerId)
    .eq('status', 'pending')
    .order('due_date', { ascending: true, nullsFirst: false })
  if (error) console.error('[home] fetchTasksToday falhou:', error)

  const rows = data ?? []
  const items: HomeTaskItem[] = rows.map((t) => ({
    id: t.id, title: t.title, type: t.type, dueDate: t.due_date, dueTime: t.due_time,
    relatedLabel: relatedLabel(t as never),
  }))

  const byId = new Map(items.map((t) => [t.id, t]))
  const buckets = bucketizeTasks(rows.map((t) => ({ id: t.id, due_date: t.due_date, status: 'pending' as const })))
  const upcomingAll = [...buckets.tomorrow, ...buckets.this_week, ...buckets.later]

  return {
    overdue: buckets.overdue.map((t) => byId.get(t.id)!).slice(0, 5),
    overdueTotal: buckets.overdue.length,
    today: buckets.today.map((t) => byId.get(t.id)!).slice(0, 5),
    todayTotal: buckets.today.length,
    upcoming: upcomingAll.map((t) => byId.get(t.id)!).slice(0, 5),
    upcomingTotal: upcomingAll.length,
  }
}

async function fetchDealsNeedingAttention(
  supabase: SupabaseClient<Database>, organizationId: string, viewerId: string, orgWide: boolean
): Promise<HomeDealAttentionItem[]> {
  let query = supabase
    .from('deals')
    .select('id, title, value, expected_close_date, stage_entered_at, owner_id, pipeline_stages(stage_type)')
    .eq('organization_id', organizationId)
  if (!orgWide) query = query.eq('owner_id', viewerId)
  const { data: dealsRaw, error: dealsError } = await query
  if (dealsError) console.error('[home] fetchDealsNeedingAttention falhou:', dealsError)

  const openDeals = (dealsRaw ?? []).filter((d) => (d.pipeline_stages as { stage_type: string } | null)?.stage_type === 'open')
  if (openDeals.length === 0) return []

  const dealIds = openDeals.map((d) => d.id)

  const { data: activitiesRaw, error: activitiesError } = await supabase
    .from('activities').select('deal_id, occurred_at').in('deal_id', dealIds).order('occurred_at', { ascending: false })
  if (activitiesError) console.error('[home] fetchDealsNeedingAttention falhou:', activitiesError)
  const latestActivityByDeal = new Map<string, string>()
  for (const a of activitiesRaw ?? []) {
    if (a.deal_id && !latestActivityByDeal.has(a.deal_id)) latestActivityByDeal.set(a.deal_id, a.occurred_at)
  }

  const { data: tasksRaw, error: tasksError } = await supabase
    .from('tasks').select('deal_id, due_date').in('deal_id', dealIds).eq('status', 'pending')
  if (tasksError) console.error('[home] fetchDealsNeedingAttention falhou:', tasksError)
  const today = getLocalDateISO()
  const overdueDealIds = new Set(
    (tasksRaw ?? []).filter((t) => t.deal_id && t.due_date && t.due_date < today).map((t) => t.deal_id as string)
  )
  const upcomingDealIds = new Set(
    (tasksRaw ?? []).filter((t) => t.deal_id && t.due_date && t.due_date >= today).map((t) => t.deal_id as string)
  )

  const dealsForAttention = openDeals.map((d) => ({
    id: d.id, title: d.title, value: d.value, ownerId: d.owner_id,
    expectedCloseDate: d.expected_close_date, stageEnteredAt: d.stage_entered_at,
    latestActivityAt: latestActivityByDeal.get(d.id) ?? null,
    hasOverdueTask: overdueDealIds.has(d.id),
    hasUpcomingTask: upcomingDealIds.has(d.id),
  }))

  return rankDealsNeedingAttention(dealsForAttention)
    .slice(0, 10)
    .map((r) => ({ id: r.deal.id, title: r.deal.title, value: r.deal.value, reasons: r.reasons }))
}

async function fetchRecentLeads(
  supabase: SupabaseClient<Database>, organizationId: string, viewerId: string, orgWide: boolean
): Promise<HomeLeadItem[]> {
  let query = supabase
    .from('leads').select('id, name, source, created_at').eq('organization_id', organizationId)
    .order('created_at', { ascending: false }).limit(5)
  if (!orgWide) query = query.eq('owner_id', viewerId)
  const { data, error } = await query
  if (error) console.error('[home] fetchRecentLeads falhou:', error)
  return (data ?? []).map((l) => ({ id: l.id, name: l.name, source: l.source, createdAt: l.created_at }))
}

async function fetchAgenda(supabase: SupabaseClient<Database>, organizationId: string, viewerId: string): Promise<HomeAgendaItem[]> {
  const { data, error } = await supabase
    .from('calendar_events').select('id, title, type, starts_at')
    .eq('organization_id', organizationId).eq('owner_id', viewerId).order('starts_at')
  if (error) console.error('[home] fetchAgenda falhou:', error)

  const startISO = getLocalDateISO()
  const endISO = addLocalDays(startISO, 2)

  return (data ?? [])
    .filter((e) => {
      const day = String(e.starts_at).slice(0, 10)
      return day >= startISO && day <= endISO
    })
    .map((e) => ({ id: e.id, title: e.title, type: e.type, startsAt: String(e.starts_at) }))
}

async function fetchPersonalStats(supabase: SupabaseClient<Database>, organizationId: string, viewerId: string): Promise<PersonalStats> {
  const { data: dealsRaw, error: dealsError } = await supabase
    .from('deals').select('value, closed_at, pipeline_stages(stage_type)')
    .eq('organization_id', organizationId).eq('owner_id', viewerId)
  if (dealsError) console.error('[home] fetchPersonalStats falhou:', dealsError)

  const rows = dealsRaw ?? []
  const openDeals = rows.filter((d) => (d.pipeline_stages as { stage_type: string } | null)?.stage_type === 'open')
  const wonDeals = rows.filter((d) => (d.pipeline_stages as { stage_type: string } | null)?.stage_type === 'won' && d.closed_at)

  const { data: completedTasksRaw, error: tasksError } = await supabase
    .from('tasks').select('completed_at')
    .eq('organization_id', organizationId).eq('owner_id', viewerId).eq('status', 'completed').not('completed_at', 'is', null)
  if (tasksError) console.error('[home] fetchPersonalStats falhou:', tasksError)

  return summarizePersonalStats({
    openDeals: openDeals.map((d) => ({ value: d.value })),
    wonDeals: wonDeals.map((d) => ({ closedAt: d.closed_at as string })),
    completedTasks: (completedTasksRaw ?? []).map((t) => ({ completedAt: t.completed_at as string })),
  })
}

async function fetchRecentActivity(
  supabase: SupabaseClient<Database>, organizationId: string, viewerId: string, orgWide: boolean
): Promise<HomeActivityItem[]> {
  let query = supabase
    .from('activity_log').select('id, record_type, record_id, event_type, payload, created_at')
    .eq('organization_id', organizationId).order('created_at', { ascending: false }).limit(15)
  if (!orgWide) query = query.filter('payload->>actor_id', 'eq', viewerId)
  const { data, error } = await query
  if (error) console.error('[home] fetchRecentActivity falhou:', error)

  return (data ?? []).map((a) => ({
    id: a.id, description: describeActivity(a as ActivityLogItem), createdAt: a.created_at,
    recordType: a.record_type, recordId: a.record_id,
  }))
}

export async function getHomeDataWithClient(
  supabase: SupabaseClient<Database>, organizationId: string, viewerId: string, role: HomeRole
): Promise<HomeData> {
  const orgWide = isOrgWideRole(role)

  const [tasksToday, dealsNeedingAttention, recentLeads, agenda, personalStats, recentActivity] = await Promise.all([
    fetchTasksToday(supabase, organizationId, viewerId),
    fetchDealsNeedingAttention(supabase, organizationId, viewerId, orgWide),
    fetchRecentLeads(supabase, organizationId, viewerId, orgWide),
    fetchAgenda(supabase, organizationId, viewerId),
    fetchPersonalStats(supabase, organizationId, viewerId),
    fetchRecentActivity(supabase, organizationId, viewerId, orgWide),
  ])

  return { role, tasksToday, dealsNeedingAttention, recentLeads, agenda, personalStats, recentActivity }
}
