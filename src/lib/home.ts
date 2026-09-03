import { getLocalDateISO, addLocalDays } from './dates'

export type AttentionReason = 'no_recent_activity' | 'stuck_in_stage' | 'closing_soon' | 'overdue_task' | 'high_value' | 'no_upcoming_task'

export type DealForAttention = {
  id: string
  title: string
  value: number | null
  ownerId: string | null
  expectedCloseDate: string | null
  stageEnteredAt: string
  latestActivityAt: string | null
  hasOverdueTask: boolean
  hasUpcomingTask: boolean
}

export type DealAttention = { deal: DealForAttention; reasons: AttentionReason[] }

const DAY_MS = 86_400_000

function evaluateDealAttention(
  deal: DealForAttention, now: Date, avgOpenValue: number | null, today: string, closingSoonLimit: string
): AttentionReason[] {
  const reasons: AttentionReason[] = []

  const activityAgeMs = deal.latestActivityAt ? now.getTime() - new Date(deal.latestActivityAt).getTime() : Infinity
  if (activityAgeMs > 7 * DAY_MS) reasons.push('no_recent_activity')

  const stageAgeMs = now.getTime() - new Date(deal.stageEnteredAt).getTime()
  if (stageAgeMs > 10 * DAY_MS) reasons.push('stuck_in_stage')

  if (deal.expectedCloseDate && deal.expectedCloseDate >= today && deal.expectedCloseDate <= closingSoonLimit) {
    reasons.push('closing_soon')
  }

  if (deal.hasOverdueTask) reasons.push('overdue_task')

  if (!deal.hasUpcomingTask) reasons.push('no_upcoming_task')

  if (avgOpenValue != null && deal.value != null && deal.value >= avgOpenValue * 1.5) {
    reasons.push('high_value')
  }

  return reasons
}

export function rankDealsNeedingAttention(deals: DealForAttention[], now: Date = new Date()): DealAttention[] {
  const withValue = deals.filter((d) => d.value != null)
  const avgOpenValue = withValue.length >= 3
    ? withValue.reduce((sum, d) => sum + (d.value as number), 0) / withValue.length
    : null

  const today = getLocalDateISO(now)
  const closingSoonLimit = addLocalDays(today, 3)

  return deals
    .map((deal) => ({ deal, reasons: evaluateDealAttention(deal, now, avgOpenValue, today, closingSoonLimit) }))
    .filter((entry) => entry.reasons.length > 0)
    .sort((a, b) => {
      if (b.reasons.length !== a.reasons.length) return b.reasons.length - a.reasons.length
      const aValue = a.deal.value ?? -Infinity
      const bValue = b.deal.value ?? -Infinity
      return bValue - aValue
    })
}

export type PersonalStatsInput = {
  openDeals: { value: number | null }[]
  wonDeals: { closedAt: string }[]
  completedTasks: { completedAt: string }[]
}

export type PersonalStats = {
  openPipelineValue: number
  openDealsCount: number
  wonThisMonth: number
  completedThisWeek: number
}

function getLocalWeekRange(now: Date): { start: string; end: string } {
  const day = now.getDay() // 0 = domingo .. 6 = sábado
  const diffToMonday = day === 0 ? -6 : 1 - day
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday)
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6)
  return { start: getLocalDateISO(monday), end: getLocalDateISO(sunday) }
}

export function summarizePersonalStats(input: PersonalStatsInput, now: Date = new Date()): PersonalStats {
  const openPipelineValue = input.openDeals.reduce((sum, d) => sum + (d.value ?? 0), 0)
  const openDealsCount = input.openDeals.length

  const currentMonth = getLocalDateISO(now).slice(0, 7)
  const wonThisMonth = input.wonDeals.filter((d) => getLocalDateISO(new Date(d.closedAt)).slice(0, 7) === currentMonth).length

  const { start, end } = getLocalWeekRange(now)
  const completedThisWeek = input.completedTasks.filter((t) => {
    const day = getLocalDateISO(new Date(t.completedAt))
    return day >= start && day <= end
  }).length

  return { openPipelineValue, openDealsCount, wonThisMonth, completedThisWeek }
}
