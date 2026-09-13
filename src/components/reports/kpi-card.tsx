import { ArrowDown, ArrowUp } from 'lucide-react'
import { cn } from '@/lib/utils'

export function KpiCard({
  title,
  value,
  delta,
  hint,
}: {
  title: string
  value: string | number
  delta?: number | null
  hint?: string
}) {
  const hasDelta = delta !== undefined
  const positive = typeof delta === 'number' && delta > 0
  const negative = typeof delta === 'number' && delta < 0

  return (
    <div className="flex flex-col gap-1 rounded-lg border border-linha p-4">
      <span className="text-xs font-medium text-texto-suave">{title}</span>
      <span className="text-2xl font-semibold text-texto-forte">{value}</span>

      {hasDelta && (
        <span
          className={cn(
            'flex items-center gap-0.5 text-xs font-medium',
            positive && 'text-destaque',
            negative && 'text-alerta',
            !positive && !negative && 'text-texto-suave',
          )}
        >
          {delta === null ? (
            '—'
          ) : (
            <>
              {positive && <ArrowUp className="h-3 w-3" />}
              {negative && <ArrowDown className="h-3 w-3" />}
              {positive ? '+' : ''}
              {delta}%
            </>
          )}
        </span>
      )}

      {hint && <span className="text-xs text-texto-suave">{hint}</span>}
    </div>
  )
}
