'use client'

import { createContext, useContext, useState } from 'react'
import { setTheme } from '@/server/theme.actions'
import type { Theme } from '@/lib/theme/theme'
import { applyThemeToDocument } from '@/lib/theme/apply'
import { ThemeSync } from './theme-sync'

export type ThemeContextValue = {
  theme: Theme
  pending: boolean
  error: string
  choose: (next: Theme) => Promise<void>
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

/**
 * Fonte única do tema na área autenticada. Os dois pontos de troca (menu do perfil no Header e
 * o seletor em Configurações) consomem este contexto, então nunca divergem entre si. O Header
 * continua montado entre navegações; por isso a guarda de concorrência vive aqui e não no item
 * do menu (que o Radix desmonta ao fechar).
 */
export function ThemeProvider({ initialTheme, children }: { initialTheme: Theme; children: React.ReactNode }) {
  const [theme, setCurrent] = useState<Theme>(initialTheme)
  const [lastInitial, setLastInitial] = useState<Theme>(initialTheme)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  // O layout re-renderiza com o tema do perfil depois que a action grava o cookie (ou em outra
  // aba/dispositivo). Ajuste durante o render (padrão da doc do React), não setState em efeito.
  if (initialTheme !== lastInitial) {
    setLastInitial(initialTheme)
    setCurrent(initialTheme)
  }

  async function choose(next: Theme) {
    if (pending || next === theme) return
    const previous = theme
    setPending(true)
    setCurrent(next)
    setError('')
    applyThemeToDocument(next)
    const result = await setTheme(next)
    if (!result.ok) {
      setCurrent(previous)
      applyThemeToDocument(previous)
      setError(result.message)
    }
    setPending(false)
  }

  return (
    <ThemeContext.Provider value={{ theme, pending, error, choose }}>
      {/* Sincroniza DOM/cookie com o tema confirmado do PERFIL (prop do servidor), não com o
          estado otimista — assim não disputa com a reversão de uma troca que falhou. */}
      <ThemeSync theme={initialTheme} />
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext)
  if (!value) throw new Error('useTheme precisa estar dentro de <ThemeProvider>.')
  return value
}
