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
