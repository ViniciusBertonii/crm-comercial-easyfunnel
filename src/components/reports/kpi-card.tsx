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
    <div className="flex flex-col gap-1 rounded-lg border border-gray-200 p-4">
      <span className="text-xs font-medium text-gray-500">{title}</span>
      <span className="text-2xl font-semibold text-gray-900">{value}</span>

      {hasDelta && (
        <span
          className={cn(
            'flex items-center gap-0.5 text-xs font-medium',
            positive && 'text-accent',
            negative && 'text-danger-600',
            !positive && !negative && 'text-gray-400',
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

      {hint && <span className="text-xs text-gray-400">{hint}</span>}
    </div>
  )
}
