'use client'

import { useState } from 'react'
import { setTheme } from '@/server/theme.actions'
import type { Theme } from '@/lib/theme/theme'

const OPTIONS: { value: Theme; label: string }[] = [
  { value: 'dark', label: 'Escuro' },
  { value: 'light', label: 'Claro' },
]

export function ThemeToggle({ initialTheme }: { initialTheme: Theme }) {
  const [theme, setCurrent] = useState<Theme>(initialTheme)
  const [error, setError] = useState('')

  async function choose(next: Theme) {
    if (next === theme) return
    const previous = theme
    setCurrent(next)
    setError('')
    document.documentElement.dataset.theme = next
    const result = await setTheme(next)
    if (!result.ok) {
      setCurrent(previous)
      document.documentElement.dataset.theme = previous
      setError(result.message)
    }
  }

  return (
    <div>
      <div role="radiogroup" aria-label="Tema da interface" className="inline-flex border border-linha-forte">
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={theme === option.value}
            onClick={() => choose(option.value)}
            className={
              theme === option.value
                ? 'bg-destaque px-3 py-1.5 text-sm font-bold text-sobre-destaque'
                : 'px-3 py-1.5 text-sm font-semibold text-texto-suave hover:text-texto-forte'
            }
          >
            {option.label}
          </button>
        ))}
      </div>
      {error && <p className="mt-1 text-xs text-alerta">{error}</p>}
    </div>
  )
}
