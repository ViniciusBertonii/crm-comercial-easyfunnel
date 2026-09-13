'use client'

import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import type { Theme } from '@/lib/theme/theme'

/**
 * Item de troca de tema do menu do perfil. Só apresentação: o estado e a guarda de concorrência
 * vivem no Header, que continua montado quando o menu fecha e desmonta este item.
 */
export function UserMenuTheme({ theme, pending, onToggle }: { theme: Theme; pending: boolean; onToggle: () => void }) {
  return (
    <DropdownMenuItem disabled={pending} onSelect={onToggle}>
      {theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}
    </DropdownMenuItem>
  )
}
