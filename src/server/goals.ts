import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { GoalMetric, ReportPeriod, ReportRole } from '@/lib/reports/shared'
import {
  bucketByDay,
  bucketByMonth,
  bucketByWeek,
  chooseBucket,
  conversionRate,
  isOrgWideReportRole,
} from '@/lib/reports/shared'
import { resolveTeamMemberIdsWithClient } from '@/server/teams'
import { resolveViewerVisibilityScopeWithClient } from '@/server/permissions'
import { fetchAllRows } from '@/server/reports/pagination'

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

export type GoalInput = {
  organizationId: string
  metric: GoalMetric
  targetValue: number
  periodStart: string // YYYY-MM-DD
  periodEnd: string // YYYY-MM-DD
  scopeType: GoalScope
  teamId?: string | null
  userId?: string | null
}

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
  /**
   * Valor acumulado da métrica ao longo do período da meta, bucketizado
   * (dia/semana/mês conforme a duração). O último ponto ≈ `current`.
   */
  series: { label: string; value: number }[]
}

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
 * Metas visíveis para o viewer, segundo o escopo configurado em `role_visibility_settings`
 * (§39) — a mesma fonte da RLS e dos relatórios.
 * - escopo `all` (sempre o caso de `admin`) → todas as metas da organização.
 * - escopo `team`/`own` → metas `scope_type='organization'` ∪ `scope_type='user'` com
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

  // Teto por papel (vendedor/sdr nunca veem metas alheias) composto com §39, que pode
  // estreitar — mesma composição de `resolveReportFilters`. §39 nunca amplia o teto.
  if (isOrgWideReportRole(ctx.role)) {
    const scope = await resolveViewerVisibilityScopeWithClient(supabase, ctx.organizationId, ctx.role)
    if (scope === 'all') return rows
  }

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

/**
 * Metas de escopo `user` ativas numa data (usadas pro indicador "% da meta" no relatório de
 * vendedores — Sub-fase 8.3, §87). "Ativa" = `period_start <= today <= period_end`.
 */
export async function listActiveUserGoalsWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  today: string,
): Promise<GoalRow[]> {
  const { data, error } = await supabase
    .from('goals')
    .select(GOAL_SELECT)
    .eq('organization_id', organizationId)
    .eq('scope_type', 'user')
    .lte('period_start', today)
    .gte('period_end', today)
    .order('created_at')
  if (error) throw new Error('Não foi possível carregar as metas ativas.')
  return (data ?? []).map((row) => mapGoalRow(row as never))
}

async function resolveGoalOwnerIds(
  supabase: SupabaseClient<Database>,
  goal: GoalRow,
  preloadedTeamMemberIds?: Map<string, string[]>,
): Promise<string[] | null> {
  if (goal.scopeType === 'user') return goal.userId ? [goal.userId] : []
  if (goal.scopeType === 'team') {
    if (!goal.teamId) return []
    if (preloadedTeamMemberIds) return preloadedTeamMemberIds.get(goal.teamId) ?? []
    return resolveTeamMemberIdsWithClient(supabase, goal.teamId)
  }
  return null
}

/**
 * Resolve os membros de TODOS os times distintos referenciados por metas de escopo
 * `team` numa única query (Fase 8.2 — Item 3). Sem isto, `resolveGoalOwnerIds`
 * chamaria `resolveTeamMemberIdsWithClient` uma vez por meta, repetindo a mesma
 * consulta quando várias metas apontam para o mesmo time (ex.: mês/trimestre/ano).
 */
export async function resolveTeamMemberIdsForGoals(
  supabase: SupabaseClient<Database>,
  goals: GoalRow[],
): Promise<Map<string, string[]>> {
  const teamIds = [
    ...new Set(goals.filter((g) => g.scopeType === 'team' && g.teamId).map((g) => g.teamId as string)),
  ]
  return resolveTeamMemberIdsWithClient(supabase, teamIds)
}

/** Um evento datado que conta para a métrica: `value` é a receita (revenue_won) ou 1. */
type MetricEvent = { at: string; value: number }

async function aggregateMetricEvents(
  supabase: SupabaseClient<Database>,
  goal: GoalRow,
  ownerIds: string[] | null,
): Promise<MetricEvent[]> {
  const startTs = new Date(localDayMs(goal.periodStart)).toISOString()
  const endTs = new Date(localDayMs(goal.periodEnd, 1) - 1).toISOString()

  if (goal.metric === 'revenue_won' || goal.metric === 'deals_won') {
    const rows = await fetchAllRows(() => {
      let query = supabase
        .from('deals')
        .select('value, closed_at, pipeline_stages(stage_type)')
        .eq('organization_id', goal.organizationId)
        .gte('closed_at', startTs)
        .lte('closed_at', endTs)
        .order('id', { ascending: true })
      if (ownerIds !== null) query = query.in('owner_id', ownerIds)
      return query
    })
    return rows
      .filter((d) => (d.pipeline_stages as { stage_type: string } | null)?.stage_type === 'won')
      .map((d) => ({
        at: String(d.closed_at),
        value: goal.metric === 'revenue_won' ? (d.value ?? 0) : 1,
      }))
  }

  if (goal.metric === 'deals_created') {
    const rows = await fetchAllRows(() => {
      let query = supabase
        .from('deals')
        .select('created_at')
        .eq('organization_id', goal.organizationId)
        .gte('created_at', startTs)
        .lte('created_at', endTs)
        .order('id', { ascending: true })
      if (ownerIds !== null) query = query.in('owner_id', ownerIds)
      return query
    })
    return rows.map((d) => ({ at: String(d.created_at), value: 1 }))
  }

  // meetings_held / activities_logged
  const rows = await fetchAllRows(() => {
    let query = supabase
      .from('activities')
      .select('occurred_at')
      .eq('organization_id', goal.organizationId)
      .gte('occurred_at', startTs)
      .lte('occurred_at', endTs)
      .order('id', { ascending: true })
    if (goal.metric === 'meetings_held') query = query.eq('type', 'meeting')
    if (ownerIds !== null) query = query.in('owner_id', ownerIds)
    return query
  })
  return rows.map((a) => ({ at: String(a.occurred_at), value: 1 }))
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Série acumulada da métrica ao longo do período, bucketizada pela duração. */
function buildCumulativeSeries(
  events: MetricEvent[],
  periodStart: string,
  periodEnd: string,
): { label: string; value: number }[] {
  const range: ReportPeriod = {
    start: new Date(localDayMs(periodStart)),
    end: new Date(localDayMs(periodEnd)),
  }
  const bucket = chooseBucket(range)
  const bucketOf =
    bucket === 'day' ? bucketByDay : bucket === 'week' ? bucketByWeek : bucketByMonth
  const buckets = bucketOf<MetricEvent>(events, (e) => e.at, range)

  let running = 0
  return buckets.map((bucket) => {
    running += bucket.items.reduce((sum, e) => sum + e.value, 0)
    return { label: bucket.label, value: round2(running) }
  })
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
  preloadedTeamMemberIds?: Map<string, string[]>,
): Promise<GoalProgress> {
  const ownerIds = await resolveGoalOwnerIds(supabase, goal, preloadedTeamMemberIds)
  const events = await aggregateMetricEvents(supabase, goal, ownerIds)
  const current = round2(events.reduce((sum, e) => sum + e.value, 0))
  const series = buildCumulativeSeries(events, goal.periodStart, goal.periodEnd)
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
    series,
  }
}

/**
 * Valida o formato da meta ANTES de tocar o banco. Só checa os campos presentes
 * (para `updateGoalWithClient` parcial). A coerência escopo↔team/user só é
 * checada quando `scopeType` está presente.
 */
function validateGoalShape(input: Partial<GoalInput>): void {
  if (input.targetValue !== undefined && !(input.targetValue > 0)) {
    throw new Error('O valor da meta precisa ser maior que zero.')
  }
  if (
    input.periodStart !== undefined &&
    input.periodEnd !== undefined &&
    input.periodEnd < input.periodStart
  ) {
    throw new Error('A data final do período não pode ser anterior à data inicial.')
  }
  if (input.scopeType !== undefined) {
    const teamId = input.teamId ?? null
    const userId = input.userId ?? null
    if (input.scopeType === 'organization' && (teamId !== null || userId !== null)) {
      throw new Error('Meta de organização não pode ter equipe nem usuário.')
    }
    if (input.scopeType === 'team' && (teamId === null || userId !== null)) {
      throw new Error('Meta de equipe precisa de uma equipe e nenhum usuário.')
    }
    if (input.scopeType === 'user' && (userId === null || teamId !== null)) {
      throw new Error('Meta de usuário precisa de um usuário e nenhuma equipe.')
    }
  }
}

/**
 * Cria uma meta. Valida o shape antes do insert; erros do trigger
 * (`Apenas administradores e gestores...`, `Equipe não pertence...`,
 * `Usuário não pertence...`) propagam como `throw`.
 */
export async function createGoalWithClient(
  supabase: SupabaseClient<Database>,
  input: GoalInput,
  createdBy: string,
): Promise<{ id: string }> {
  validateGoalShape(input)

  const { data, error } = await supabase
    .from('goals')
    .insert({
      organization_id: input.organizationId,
      metric: input.metric,
      target_value: input.targetValue,
      period_start: input.periodStart,
      period_end: input.periodEnd,
      scope_type: input.scopeType,
      team_id: input.teamId ?? null,
      user_id: input.userId ?? null,
      created_by: createdBy,
    })
    .select('id')
    .single()
  if (error) throw new Error(error.message)
  return { id: data.id }
}

/**
 * Atualiza parcialmente uma meta. Se `scopeType` vier no payload, re-valida a
 * coerência escopo↔team/user. Sempre carimba `updated_at`.
 */
export async function updateGoalWithClient(
  supabase: SupabaseClient<Database>,
  goalId: string,
  input: Partial<GoalInput>,
): Promise<{ id: string }> {
  validateGoalShape(input)

  const hasPeriodStart = input.periodStart !== undefined
  const hasPeriodEnd = input.periodEnd !== undefined
  if (hasPeriodStart !== hasPeriodEnd) {
    // O patch traz só um lado do período — `validateGoalShape` não compara nesse caso (não tem
    // o outro lado pra comparar). Sem isto, um update parcial pode deixar `period_end <
    // period_start` no banco, batendo no CHECK do Postgres e vazando o erro dele em vez de uma
    // mensagem em português (débito da Task 12 da Fase 7).
    const { data: currentGoal, error: currentGoalError } = await supabase
      .from('goals')
      .select('period_start, period_end')
      .eq('id', goalId)
      .single()
    if (currentGoalError) throw new Error('Não foi possível carregar a meta atual.')
    const effectivePeriodStart = hasPeriodStart ? input.periodStart! : currentGoal.period_start
    const effectivePeriodEnd = hasPeriodEnd ? input.periodEnd! : currentGoal.period_end
    if (effectivePeriodEnd < effectivePeriodStart) {
      throw new Error('A data final do período não pode ser anterior à data inicial.')
    }
  }

  const patch: Database['public']['Tables']['goals']['Update'] = {
    updated_at: new Date().toISOString(),
  }
  if (input.metric !== undefined) patch.metric = input.metric
  if (input.targetValue !== undefined) patch.target_value = input.targetValue
  if (input.periodStart !== undefined) patch.period_start = input.periodStart
  if (input.periodEnd !== undefined) patch.period_end = input.periodEnd
  if (input.scopeType !== undefined) patch.scope_type = input.scopeType
  if (input.teamId !== undefined) patch.team_id = input.teamId
  if (input.userId !== undefined) patch.user_id = input.userId

  const { data, error } = await supabase
    .from('goals')
    .update(patch)
    .eq('id', goalId)
    .select('id')
    .single()
  if (error) throw new Error(error.message)
  return { id: data.id }
}

/** Exclui uma meta por id. */
export async function deleteGoalWithClient(
  supabase: SupabaseClient<Database>,
  goalId: string,
): Promise<void> {
  const { data, error } = await supabase.from('goals').delete().eq('id', goalId).select('id')
  if (error) throw new Error(error.message)
  if (!data || data.length === 0) throw new Error('Meta não encontrada.')
}
