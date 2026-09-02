import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { GoalMetric, ReportRole } from '@/lib/reports/shared'
import { conversionRate } from '@/lib/reports/shared'
import { resolveTeamMemberIdsWithClient } from '@/server/teams'

/**
 * Camada de servidor de metas (Fase 7). Funções puras `*WithClient` — sem
 * `'use server'`, podem `throw`. As Server Actions vivem em `goals.actions.ts`
 * (Task 12).
 *
 * Fronteira de período: `period_start`/`period_end` são colunas `date`. Para
 * comparar com timestamps (`closed_at`/`created_at`/`occurred_at`), tratamos o
 * intervalo como `[period_start 00:00 local, period_end 23:59:59.999 local]`.
 */

export type GoalScope = 'organization' | 'team' | 'user'

export type GoalRow = {
  id: string
  organizationId: string
  metric: GoalMetric
  targetValue: number
  periodStart: string
  periodEnd: string
  scopeType: GoalScope
  teamId: string | null
  userId: string | null
  teamName: string | null
  userName: string | null
}

export type GoalProgress = {
  current: number
  target: number
  pct: number
  pace: number
  onTrack: boolean
}

const ORG_WIDE_ROLES: ReportRole[] = ['admin', 'gestor', 'visualizador']

const GOAL_SELECT =
  'id, organization_id, metric, target_value, period_start, period_end, scope_type, team_id, user_id, teams(name), profiles!goals_user_id_fkey(full_name)'

function localDayMs(dateISO: string, offsetDays = 0): number {
  const [year, month, day] = dateISO.slice(0, 10).split('-').map(Number)
  return new Date(year, month - 1, day + offsetDays).getTime()
}

function mapGoalRow(row: {
  id: string
  organization_id: string
  metric: GoalMetric
  target_value: number
  period_start: string
  period_end: string
  scope_type: string
  team_id: string | null
  user_id: string | null
  teams: { name: string } | { name: string }[] | null
  profiles: { full_name: string | null } | { full_name: string | null }[] | null
}): GoalRow {
  const team = Array.isArray(row.teams) ? row.teams[0] : row.teams
  const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles
  return {
    id: row.id,
    organizationId: row.organization_id,
    metric: row.metric,
    targetValue: Number(row.target_value),
    periodStart: row.period_start,
    periodEnd: row.period_end,
    scopeType: row.scope_type as GoalScope,
    teamId: row.team_id,
    userId: row.user_id,
    teamName: team?.name ?? null,
    userName: profile?.full_name ?? null,
  }
}

/**
 * Metas visíveis para o viewer.
 * - `admin`/`gestor`/`visualizador` → todas as metas da organização.
 * - `vendedor`/`sdr` → metas `scope_type='organization'` ∪ `scope_type='user'` com
 *   `user_id = viewerId` ∪ `scope_type='team'` cujo time contém o viewer.
 *
 * A RLS de `goals` já libera SELECT de qualquer meta da org para qualquer membro —
 * o recorte abaixo é decisão de produto (o que mostrar), não de segurança.
 */
export async function listGoalsForViewerWithClient(
  supabase: SupabaseClient<Database>,
  ctx: { organizationId: string; viewerId: string; role: ReportRole },
): Promise<GoalRow[]> {
  const { data, error } = await supabase
    .from('goals')
    .select(GOAL_SELECT)
    .eq('organization_id', ctx.organizationId)
    .order('period_start', { ascending: false })
  if (error) throw new Error('Não foi possível carregar as metas.')

  const rows = (data ?? []).map((r) => mapGoalRow(r as never))

  if (ORG_WIDE_ROLES.includes(ctx.role)) return rows

  const { data: teamRows, error: teamError } = await supabase
    .from('team_members')
    .select('team_id')
    .eq('user_id', ctx.viewerId)
  if (teamError) throw new Error('Não foi possível carregar as equipes do usuário.')
  const viewerTeamIds = new Set((teamRows ?? []).map((r) => r.team_id))

  return rows.filter(
    (g) =>
      g.scopeType === 'organization' ||
      (g.scopeType === 'user' && g.userId === ctx.viewerId) ||
      (g.scopeType === 'team' && g.teamId !== null && viewerTeamIds.has(g.teamId)),
  )
}

async function resolveGoalOwnerIds(
  supabase: SupabaseClient<Database>,
  goal: GoalRow,
): Promise<string[] | null> {
  if (goal.scopeType === 'user') return goal.userId ? [goal.userId] : []
  if (goal.scopeType === 'team') {
    return goal.teamId ? resolveTeamMemberIdsWithClient(supabase, goal.teamId) : []
  }
  return null
}

async function aggregateMetric(
  supabase: SupabaseClient<Database>,
  goal: GoalRow,
  ownerIds: string[] | null,
): Promise<number> {
  const startTs = new Date(localDayMs(goal.periodStart)).toISOString()
  const endTs = new Date(localDayMs(goal.periodEnd, 1) - 1).toISOString()

  if (goal.metric === 'revenue_won' || goal.metric === 'deals_won') {
    let query = supabase
      .from('deals')
      .select('value, pipeline_stages(stage_type)')
      .eq('organization_id', goal.organizationId)
      .gte('closed_at', startTs)
      .lte('closed_at', endTs)
    if (ownerIds !== null) query = query.in('owner_id', ownerIds)
    const { data, error } = await query
    if (error) throw new Error('Não foi possível calcular o progresso da meta.')
    const won = (data ?? []).filter(
      (d) => (d.pipeline_stages as { stage_type: string } | null)?.stage_type === 'won',
    )
    return goal.metric === 'revenue_won'
      ? won.reduce((sum, d) => sum + (d.value ?? 0), 0)
      : won.length
  }

  if (goal.metric === 'deals_created') {
    let query = supabase
      .from('deals')
      .select('id')
      .eq('organization_id', goal.organizationId)
      .gte('created_at', startTs)
      .lte('created_at', endTs)
    if (ownerIds !== null) query = query.in('owner_id', ownerIds)
    const { data, error } = await query
    if (error) throw new Error('Não foi possível calcular o progresso da meta.')
    return (data ?? []).length
  }

  // meetings_held / activities_logged
  let query = supabase
    .from('activities')
    .select('id')
    .eq('organization_id', goal.organizationId)
    .gte('occurred_at', startTs)
    .lte('occurred_at', endTs)
  if (goal.metric === 'meetings_held') query = query.eq('type', 'meeting')
  if (ownerIds !== null) query = query.in('owner_id', ownerIds)
  const { data, error } = await query
  if (error) throw new Error('Não foi possível calcular o progresso da meta.')
  return (data ?? []).length
}

/**
 * Progresso de uma meta: valor atual da métrica no período + ritmo esperado.
 *
 * `pace = target * min(1, decorrido / total)`, onde `total` = dias de
 * `period_start` a `period_end` (inclusivo) e `decorrido` = de `period_start`
 * até `min(now, fim do período)`. `onTrack = current >= pace`.
 * `pct = conversionRate(current, target)` — pode passar de 100 (a UI decide capar).
 */
export async function computeGoalProgressWithClient(
  supabase: SupabaseClient<Database>,
  goal: GoalRow,
  now: Date = new Date(),
): Promise<GoalProgress> {
  const ownerIds = await resolveGoalOwnerIds(supabase, goal)
  const current = await aggregateMetric(supabase, goal, ownerIds)
  const target = goal.targetValue

  const startMs = localDayMs(goal.periodStart)
  const endExclusiveMs = localDayMs(goal.periodEnd, 1)
  const totalMs = endExclusiveMs - startMs
  const elapsedMs = Math.min(now.getTime(), endExclusiveMs) - startMs
  const fraction = totalMs <= 0 ? 1 : Math.max(0, Math.min(1, elapsedMs / totalMs))
  const pace = Math.round(target * fraction * 100) / 100

  return {
    current,
    target,
    pct: conversionRate(current, target),
    pace,
    onTrack: current >= pace,
  }
}
