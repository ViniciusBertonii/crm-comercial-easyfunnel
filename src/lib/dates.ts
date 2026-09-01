export function getLocalDateISO(date: Date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function isBeforeLocalToday(dateISO: string, now: Date = new Date()): boolean {
  return dateISO.slice(0, 10) < getLocalDateISO(now)
}

export function addLocalDays(dateISO: string, days: number): string {
  const [year, month, day] = dateISO.split('-').map(Number)
  const date = new Date(year, month - 1, day + days)
  return getLocalDateISO(date)
}

export function formatRelativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso)
  const diffMs = now.getTime() - then.getTime()
  const min = Math.floor(diffMs / 60_000)
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const hours = Math.floor(min / 60)
  if (hours < 24) return `há ${hours} h`
  const days = Math.floor(hours / 24)
  if (days === 1) return 'ontem'
  if (days <= 7) return `há ${days} d`
  const dd = String(then.getDate()).padStart(2, '0')
  const mm = String(then.getMonth() + 1).padStart(2, '0')
  return `${dd}/${mm}`
}
