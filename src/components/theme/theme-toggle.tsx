'use client'

import type { Theme } from '@/lib/theme/theme'
import { useTheme } from './theme-provider'

const OPTIONS: { value: Theme; label: string }[] = [
  { value: 'dark', label: 'Escuro' },
  { value: 'light', label: 'Claro' },
]

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque'

export function ThemeToggle() {
  const { theme, pending, error, choose } = useTheme()

  return (
    <div>
      <div role="group" aria-label="Tema da interface" className="inline-flex border border-linha-forte">
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={theme === option.value}
            // Sem `disabled` nativo durante o salvamento: ele joga o foco do teclado para o body.
            // A guarda real é o retorno antecipado de `choose`.
            aria-disabled={pending ? 'true' : undefined}
            onClick={() => choose(option.value)}
            className={
              theme === option.value
                ? `bg-destaque px-3 py-1.5 text-sm font-bold text-sobre-destaque ${FOCUS}`
                : `px-3 py-1.5 text-sm font-semibold text-texto-suave hover:text-texto-forte ${FOCUS}`
            }
          >
            {option.label}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mt-1 text-xs text-alerta">{error}</p>}
    </div>
  )
}
