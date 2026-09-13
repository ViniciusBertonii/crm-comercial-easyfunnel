'use client'

import { useState } from 'react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { setTheme } from '@/server/theme.actions'
import type { Theme } from '@/lib/theme/theme'

export function UserMenuTheme({ initialTheme }: { initialTheme: Theme }) {
  const [theme, setCurrent] = useState<Theme>(initialTheme)
  // Enquanto uma troca está em voo, novas seleções são ignoradas: duas chamadas sobrepostas a
  // setTheme poderiam terminar fora de ordem e deixar o tema salvo diferente do exibido.
  const [pending, setPending] = useState(false)
  const next: Theme = theme === 'dark' ? 'light' : 'dark'

  async function onSelect() {
    if (pending) return
    const previous = theme
    setPending(true)
    setCurrent(next)
    document.documentElement.dataset.theme = next
    const result = await setTheme(next)
    if (!result.ok) {
      setCurrent(previous)
      document.documentElement.dataset.theme = previous
      window.alert(result.message)
    }
    setPending(false)
  }

  return (
    <DropdownMenuItem onSelect={onSelect} disabled={pending}>
      {next === 'light' ? 'Usar tema claro' : 'Usar tema escuro'}
    </DropdownMenuItem>
  )
}
