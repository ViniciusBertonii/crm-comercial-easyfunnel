import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { ReportFilters, ReportPeriod, ReportRole } from '@/lib/reports/shared'
import { isOrgWideReportRole } from '@/lib/reports/shared'
import { resolveTeamMemberIdsWithClient, resolveTeammateIdsWithClient } from '@/server/teams'
import { resolveViewerVisibilityScopeWithClient } from '@/server/permissions'

/**
 * Resolve os filtros de um relatório a partir dos search params da URL.
 *
 * Não é uma Server Action — é um helper de servidor puro o suficiente para teste
 * de unidade, mas com I/O (expansão de equipe). Pode `throw` em erro interno,
 * como qualquer função `*WithClient`.
 *
 * Semântica de fronteira de período (documentada):
 * - `7d` / `30d` / `90d`: janela deslizante — `end = now`, `start = now - Ndias`.
 * - `month`: `start` = 1º dia do mês corrente 00:00 local; `end = now`.
 * - `quarter`: `start` = 1º dia do trimestre corrente 00:00 local; `end = now`.
 * - `custom`: `start` = `from` 00:00 local, `end` = `to` 23:59:59.999 local (inclusivo).
 *   Se `from`/`to` ausentes, malformados ou `from > to`, cai para `30d`.
 * - `previousPeriod`: mesmo tamanho em ms, terminando 1ms antes de `period.start`.
 * - equipe sem membros → `ownerIds = NO_MATCH_OWNER_IDS` (nil UUID) para o filtro falhar fechado.
 */

export type RawReportSearchParams = Record<string, string | string[] | undefined>

const DAY_MS = 86_400_000
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Sentinela para "equipe sem membros": nil UUID. `owner_id` é coluna `uuid`, então
 * um sentinela textual (`'__none__'`) faz o PostgREST devolver 400 no `.in('owner_id', ...)`.
 * O nil UUID é sintaxe válida e nunca casa um id real (`gen_random_uuid()`) — o filtro
 * continua "fechado".
 */
const NO_MATCH_OWNER_IDS = ['00000000-0000-0000-0000-000000000000']

function first(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0]
  return value
}

function slidingWindow(now: Date, days: number): ReportPeriod {
  return { start: new Date(now.getTime() - days * DAY_MS), end: new Date(now.getTime()) }
}

function parseLocalDate(iso: string): Date | null {
  if (!DATE_RE.test(iso)) return null
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null
  }
  return date
}

function resolvePeriod(params: RawReportSearchParams, now: Date): ReportPeriod {
  const preset = first(params.period) ?? '30d'

  switch (preset) {
    case '7d':
      return slidingWindow(now, 7)
    case '90d':
      return slidingWindow(now, 90)
    case 'month':
      return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: new Date(now.getTime()) }
    case 'quarter': {
      const quarterStartMonth = Math.floor(now.getMonth() / 3) * 3
      return {
        start: new Date(now.getFullYear(), quarterStartMonth, 1),
        end: new Date(now.getTime()),
      }
    }
    case 'custom': {
      const from = parseLocalDate(first(params.from) ?? '')
      const toDay = parseLocalDate(first(params.to) ?? '')
      if (!from || !toDay || from.getTime() > toDay.getTime()) return slidingWindow(now, 30)
      const end = new Date(
        toDay.getFullYear(),
        toDay.getMonth(),
        toDay.getDate(),
        23,
        59,
        59,
        999,
      )
      return { start: from, end }
    }
    case '30d':
    default:
      return slidingWindow(now, 30)
  }
}

/**
 * Defesa em profundidade — não substitui RLS. A `pipeline_id` na querystring pode ser
 * de qualquer organização; `.eq('organization_id')` já impediria o RLS de expor dados
 * de outra org (o relatório simplesmente voltaria vazio), mas validar aqui explicita a
 * suposição e evita que um relatório futuro herde um `pipelineId` de outra org sem notar.
 */
async function resolvePipelineId(
  supabase: SupabaseClient<Database>,
  rawPipelineId: string | null,
  organizationId: string,
): Promise<string | null> {
  if (!rawPipelineId) return null

  const { data } = await supabase
    .from('pipelines')
    .select('id')
    .eq('id', rawPipelineId)
    .eq('organization_id', organizationId)
    .maybeSingle()

  return data?.id ?? null
}

function previousOf(period: ReportPeriod): ReportPeriod {
  const durationMs = period.end.getTime() - period.start.getTime()
  const end = new Date(period.start.getTime() - 1)
  return { start: new Date(end.getTime() - durationMs), end }
}

export async function resolveReportFilters(
  supabase: SupabaseClient<Database>,
  searchParams: RawReportSearchParams,
  ctx: { viewerId: string; role: ReportRole; organizationId: string },
  now: Date = new Date(),
): Promise<ReportFilters> {
  const period = resolvePeriod(searchParams, now)
  const previousPeriod = previousOf(period)
  const rawPipelineId = first(searchParams.pipeline) ?? null
  const pipelineId = await resolvePipelineId(supabase, rawPipelineId, ctx.organizationId)

  // Duas regras COMPOSTAS, nunca uma só:
  //
  // 1. `isOrgWideReportRole` é o teto por papel — `vendedor`/`sdr` jamais veem além dos próprios
  //    números num relatório, mesmo que a RLS permita. Decisão de produto, deliberadamente mais
  //    restritiva que §39, e codificada em 7 arquivos de teste desde a Fase 7.
  // 2. `role_visibility_settings` (§39) — a mesma fonte da RLS — pode ESTREITAR esse teto.
  //
  // Só a regra 1 existia até aqui, e por isso um gestor restrito a 'own' via 5 de 14 negócios
  // enquanto o relatório rotulava os números como "organização toda": número certo (a RLS já
  // filtrava), rótulo e filtros errados. Compor as duas corrige o rótulo sem afrouxar nada —
  // §39 nunca promove ninguém acima do teto do papel.
  if (!isOrgWideReportRole(ctx.role)) {
    return { period, previousPeriod, ownerIds: [ctx.viewerId], pipelineId, orgWide: false }
  }

  const scope = await resolveViewerVisibilityScopeWithClient(supabase, ctx.organizationId, ctx.role)
  if (scope === 'own') {
    return { period, previousPeriod, ownerIds: [ctx.viewerId], pipelineId, orgWide: false }
  }
  if (scope === 'team') {
    const teammateIds = await resolveTeammateIdsWithClient(supabase, ctx.viewerId)
    return { period, previousPeriod, ownerIds: teammateIds, pipelineId, orgWide: false }
  }

  const ownerParam = first(searchParams.owner)
  const teamParam = first(searchParams.team)

  let ownerIds: string[] | null = null
  if (ownerParam) {
    ownerIds = [ownerParam]
  } else if (teamParam) {
    const memberIds = await resolveTeamMemberIdsWithClient(supabase, teamParam)
    ownerIds = memberIds.length > 0 ? memberIds : NO_MATCH_OWNER_IDS
  }

  return { period, previousPeriod, ownerIds, pipelineId, orgWide: true }
}
