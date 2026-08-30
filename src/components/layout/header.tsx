'use client'

import { useState } from 'react'
import Link from 'next/link'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Bell, Plus, Search } from 'lucide-react'

const CREATE_OPTIONS = [
  { label: 'Lead', href: '/leads?new=1' },
  { label: 'Contato', href: '/contacts?new=1' },
  { label: 'Empresa', href: '/companies?new=1' },
  { label: 'Negócio', href: '/deals?new=1' },
  { label: 'Tarefa', href: '/tasks?new=1' },
]

export function Header({ userEmail, organizationName }: { userEmail: string; organizationName: string }) {
  const [query, setQuery] = useState('')

  return (
    <header className="flex h-14 items-center justify-between border-b border-gray-200 bg-white px-4">
      <div className="flex items-center gap-2 text-sm text-gray-500">
        <Search className="h-4 w-4" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar contatos, negócios, empresas..."
          aria-label="Busca global"
          className="w-72 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400"
        />
      </div>

      <div className="flex items-center gap-2">
        <span className="text-sm text-gray-500">{organizationName}</span>

        <DropdownMenu>
          <DropdownMenuTrigger className="flex items-center gap-1 rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
            <Plus className="h-4 w-4" />
            Criar
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {CREATE_OPTIONS.map((option) => (
              <DropdownMenuItem key={option.href} asChild>
                <Link href={option.href}>{option.label}</Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <Popover>
          <PopoverTrigger aria-label="Notificações" className="rounded-md p-2 hover:bg-gray-50">
            <Bell className="h-4 w-4 text-gray-600" />
          </PopoverTrigger>
          <PopoverContent align="end" className="text-sm text-gray-500">
            Nenhuma notificação por enquanto.
          </PopoverContent>
        </Popover>

        <DropdownMenu>
          <DropdownMenuTrigger aria-label="Menu do perfil" className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-700">
            {userEmail.slice(0, 2).toUpperCase()}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled>{userEmail}</DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/settings">Configurações</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <form action="/api/auth/sign-out" method="post">
                <button type="submit" className="w-full text-left">Sair</button>
              </form>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
