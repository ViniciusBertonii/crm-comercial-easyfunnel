'use client'

import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useTheme } from '@/components/theme/theme-provider'

/**
 * Item de troca de tema do menu do perfil. O estado e a guarda de concorrência vivem no
 * ThemeProvider, compartilhados com o seletor de Configurações.
 */
export function UserMenuTheme() {
  const { theme, pending, choose } = useTheme()
  return (
    <DropdownMenuItem disabled={pending} onSelect={() => choose(theme === 'dark' ? 'light' : 'dark')}>
      {theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}
    </DropdownMenuItem>
  )
}
