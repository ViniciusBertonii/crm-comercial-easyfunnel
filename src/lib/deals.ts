const DAY_MS = 86_400_000

export function daysInStageLabel(stageEnteredAt: string, now: Date = new Date()): string {
  const days = Math.floor((now.getTime() - new Date(stageEnteredAt).getTime()) / DAY_MS)
  if (days <= 0) return 'Entrou nesta etapa hoje'
  return days === 1 ? '1 dia nesta etapa' : `${days} dias nesta etapa`
}
