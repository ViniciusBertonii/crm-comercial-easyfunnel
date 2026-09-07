import { getLocalDateISO } from '@/lib/dates'

const DAY_MS = 86_400_000

/**
 * Tipos e helpers puros compartilhados por todos os relatórios (Fase 7).
 * Módulo sem I/O — totalmente testável em unidade.
 */

export type ReportPeriod = { start: Date; end: Date }

export type ReportRole = 'admin' | 'gestor' | 'vendedor' | 'sdr' | 'visualizador'

export type ReportFilters = {
  period: ReportPeriod
  previousPeriod: ReportPeriod // mesmo tamanho, imediatamente antes
  ownerIds: string[] | null // null = sem filtro de dono (org toda); [] nunca ocorre
  pipelineId: string | null
  orgWide: boolean // false para vendedor/sdr
}

/**
 * TETO de visibilidade dos relatórios por papel. `vendedor`/`sdr` nunca veem além dos próprios
 * dados num relatório, independentemente do que `role_visibility_settings` (§39) permita — é
 * decisão de produto do CRM, mais restritiva de propósito do que a RLS.
 *
 * §39 entra por cima disto podendo apenas ESTREITAR, nunca ampliar (ver
 * `resolveReportFilters`): um gestor configurado como `own`/`team` deixa de ser org-wide, mas um
 * vendedor numa organização configurada como `all` continua restrito aos próprios números.
 *
 * Antes da Fase 8.4 esta lista era a ÚNICA regra, e por isso divergia da RLS na outra direção:
 * um gestor restrito a `own` via 5 de 14 negócios enquanto o relatório rotulava os números como
 * "organização toda". A composição das duas regras resolve isso sem afrouxar nada.
 *
 * Allow-list e não deny-list: papel novo/desconhecido falha FECHADO (só os próprios dados).
 */
const ORG_WIDE_REPORT_ROLES: readonly ReportRole[] = ['admin', 'gestor', 'visualizador']

export function isOrgWideReportRole(role: ReportRole): boolean {
  return ORG_WIDE_REPORT_ROLES.includes(role)
}

export type GoalMetric =
  | 'revenue_won'
  | 'deals_won'
  | 'deals_created'
  | 'meetings_held'
  | 'activities_logged'

export type ReportBucket<T> = { label: string; date: string; items: T[] }

/** Variação percentual entre dois valores. `null` quando `previous === 0` (evita Infinity/NaN). */
export function percentDelta(current: number, previous: number): number | null {
  if (previous === 0) return null
  return Math.round(((current - previous) / previous) * 1000) / 10
}

/** Proporção 0–100 (pode passar de 100). `0` quando o denominador é zero — sem divisão por zero. */
export function conversionRate(numerator: number, denominator: number): number {
  if (denominator === 0) return 0
  return Math.round((numerator / denominator) * 1000) / 10
}

/** Probabilidade do negócio quando definida (0 é válido); senão a da etapa; senão `null`. */
export function effectiveProbability(
  dealProbability: number | null,
  stageProbability: number | null,
): number | null {
  if (dealProbability !== null) return dealProbability
  if (stageProbability !== null) return stageProbability
  return null
}

/** Média (em dias inteiros) entre criação e fechamento. Ignora negócios sem `closedAt`. `0` se vazio. */
export function averageCycleDays(
  closedDeals: { createdAt: string; closedAt: string | null }[],
): number {
  const spans = closedDeals
    .filter((d) => d.closedAt !== null)
    .map(
      (d) =>
        (new Date(d.closedAt as string).getTime() - new Date(d.createdAt).getTime()) / DAY_MS,
    )
  if (spans.length === 0) return 0
  return Math.round(spans.reduce((sum, n) => sum + n, 0) / spans.length)
}

/** Granularidade do eixo temporal: `<=31d` dia, `<=120d` semana, senão mês. */
export function chooseBucket(range: ReportPeriod): 'day' | 'week' | 'month' {
  const days = Math.round((range.end.getTime() - range.start.getTime()) / DAY_MS)
  if (days <= 31) return 'day'
  if (days <= 120) return 'week'
  return 'month'
}

const PT_MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

/** Segunda-feira da semana local de `date` (mesma convenção de `summarizePersonalStats`). */
function mondayOfLocalWeek(date: Date): Date {
  const day = date.getDay() // 0 = domingo .. 6 = sábado
  const diffToMonday = day === 0 ? -6 : 1 - day
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + diffToMonday)
}

function ddmm(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0')
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  return `${dd}/${mm}`
}

function localDateFromISO(iso: string): Date {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number)
  return new Date(year, month - 1, day)
}

function distribute<T>(
  rows: T[],
  dateKey: (r: T) => string,
  buckets: ReportBucket<T>[],
  keyOf: (localISO: string) => string,
): ReportBucket<T>[] {
  const index = new Map<string, ReportBucket<T>>()
  for (const bucket of buckets) index.set(bucket.date, bucket)
  for (const row of rows) {
    const localISO = getLocalDateISO(new Date(dateKey(row)))
    const bucket = index.get(keyOf(localISO))
    if (bucket) bucket.items.push(row)
  }
  return buckets
}

/** Agrupa por dia local; emite todos os dias do range, inclusive vazios. `label` = `dd/mm`. */
export function bucketByDay<T>(
  rows: T[],
  dateKey: (r: T) => string,
  range: ReportPeriod,
): ReportBucket<T>[] {
  const buckets: ReportBucket<T>[] = []
  let cursor = startOfLocalDay(range.start)
  const end = startOfLocalDay(range.end)
  while (cursor.getTime() <= end.getTime()) {
    buckets.push({ label: ddmm(cursor), date: getLocalDateISO(cursor), items: [] })
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1)
  }
  return distribute(rows, dateKey, buckets, (iso) => iso)
}

/** Agrupa por semana (segunda a domingo); emite todas as semanas do range. `label` = `Sem. dd/mm`. */
export function bucketByWeek<T>(
  rows: T[],
  dateKey: (r: T) => string,
  range: ReportPeriod,
): ReportBucket<T>[] {
  const buckets: ReportBucket<T>[] = []
  let cursor = mondayOfLocalWeek(range.start)
  const end = mondayOfLocalWeek(range.end)
  while (cursor.getTime() <= end.getTime()) {
    buckets.push({ label: `Sem. ${ddmm(cursor)}`, date: getLocalDateISO(cursor), items: [] })
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 7)
  }
  return distribute(rows, dateKey, buckets, (iso) =>
    getLocalDateISO(mondayOfLocalWeek(localDateFromISO(iso))),
  )
}

/** Agrupa por mês local; emite todos os meses do range. `label` = `mmm/aa` (pt-BR). */
export function bucketByMonth<T>(
  rows: T[],
  dateKey: (r: T) => string,
  range: ReportPeriod,
): ReportBucket<T>[] {
  const buckets: ReportBucket<T>[] = []
  let cursor = new Date(range.start.getFullYear(), range.start.getMonth(), 1)
  const end = new Date(range.end.getFullYear(), range.end.getMonth(), 1)
  while (cursor.getTime() <= end.getTime()) {
    const label = `${PT_MONTHS[cursor.getMonth()]}/${String(cursor.getFullYear()).slice(-2)}`
    buckets.push({ label, date: getLocalDateISO(cursor), items: [] })
    cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1)
  }
  return distribute(rows, dateKey, buckets, (iso) => `${iso.slice(0, 7)}-01`)
}
