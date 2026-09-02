'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command'
import { NAV_ITEMS, SETTINGS_ITEM } from './nav-items'

const CREATE_ACTIONS = [
  { label: 'Criar lead', href: '/leads?new=1' },
  { label: 'Criar contato', href: '/contacts?new=1' },
  { label: 'Criar empresa', href: '/companies?new=1' },
  { label: 'Criar negócio', href: '/deals?new=1' },
  { label: 'Criar tarefa', href: '/tasks?new=1' },
  { label: 'Criar meta', href: '/goals?new=1' },
  { label: 'Criar automação', href: '/automations/new' },
]

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const router = useRouter()

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setOpen((value) => !value)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  function navigateTo(href: string) {
    setOpen(false)
    router.push(href)
  }

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Para onde você quer ir?" />
      <CommandList>
        <CommandEmpty>Nenhum resultado encontrado.</CommandEmpty>
        <CommandGroup heading="Criar">
          {CREATE_ACTIONS.map((action) => (
            <CommandItem key={action.href} onSelect={() => navigateTo(action.href)}>
              <Plus className="mr-2 h-4 w-4" />
              {action.label}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Navegar">
          {[...NAV_ITEMS, SETTINGS_ITEM].map((item) => (
            <CommandItem key={item.href} onSelect={() => navigateTo(item.href)}>
              <item.icon className="mr-2 h-4 w-4" />
              {item.label}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
