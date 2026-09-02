'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Bell, Plus, Search } from 'lucide-react'
import { searchEntities, type SearchResult } from '@/server/search.actions'
import { markNotificationRead, markAllNotificationsRead } from '@/server/notifications.actions'
import { unreadCount, resolveNotificationHref } from '@/lib/notifications'
import type { NotificationRow } from '@/server/notifications'

const CREATE_OPTIONS = [
  { label: 'Lead', href: '/leads?new=1' },
  { label: 'Contato', href: '/contacts?new=1' },
  { label: 'Empresa', href: '/companies?new=1' },
  { label: 'Negócio', href: '/deals?new=1' },
  { label: 'Tarefa', href: '/tasks?new=1' },
]

const ROUTE_BY_TYPE: Record<SearchResult['type'], string> = {
  lead: '/leads', contact: '/contacts', company: '/companies', deal: '/deals',
}

export function Header({
  userEmail, organizationName, organizationId, initialNotifications = [], initialUnreadCount,
}: {
  userEmail: string
  organizationName: string
  organizationId: string
  initialNotifications?: NotificationRow[]
  initialUnreadCount?: number
}) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [searchOpen, setSearchOpen] = useState(false)
  const [notifications, setNotifications] = useState(initialNotifications)
  const [unread, setUnread] = useState(initialUnreadCount ?? unreadCount(initialNotifications))

  async function handleMarkRead(id: string) {
    const target = notifications.find((n) => n.id === id)
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)))
    if (target && !target.is_read) setUnread((prev) => Math.max(0, prev - 1))
    await markNotificationRead(id)
  }

  async function handleMarkAllRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
    setUnread(0)
    await markAllNotificationsRead()
  }

  async function handleNotificationClick(n: NotificationRow) {
    await handleMarkRead(n.id)
    const href = resolveNotificationHref(n)
    if (href) router.push(href)
  }

  async function handleQueryChange(value: string) {
    setQuery(value)
    if (!value.trim()) { setResults([]); setSearchOpen(false); return }
    const result = await searchEntities(organizationId, value)
    if (result.ok) {
      setResults(result.data)
      setSearchOpen(true)
    }
  }

  function goToResult(result: SearchResult) {
    setSearchOpen(false)
    setQuery('')
    router.push(`${ROUTE_BY_TYPE[result.type]}/${result.id}`)
  }

  return (
    <header className="flex h-14 items-center justify-between border-b border-gray-200 bg-white px-4">
      <Popover open={searchOpen} onOpenChange={setSearchOpen}>
        <PopoverTrigger asChild>
          <div className="flex items-center gap-2 text-sm text-gray-500">
            <Search className="h-4 w-4" />
            <input
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder="Buscar contatos, negócios, empresas..."
              aria-label="Busca global"
              className="w-72 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400"
            />
          </div>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80" onOpenAutoFocus={(e) => e.preventDefault()}>
          {results.length === 0 ? (
            <p className="text-sm text-gray-400">Nenhum resultado encontrado.</p>
          ) : (
            <ul className="space-y-1">
              {results.map((result) => (
                <li key={`${result.type}-${result.id}`}>
                  <button
                    type="button" onClick={() => goToResult(result)}
                    className="flex w-full flex-col items-start rounded px-2 py-1 text-left hover:bg-gray-50"
                  >
                    <span className="text-sm text-gray-900">{result.name}</span>
                    {result.subtitle && <span className="text-xs text-gray-400">{result.subtitle}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </PopoverContent>
      </Popover>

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
          <PopoverTrigger aria-label="Notificações" className="relative rounded-md p-2 hover:bg-gray-50">
            <Bell className="h-4 w-4 text-gray-600" />
            {unread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger-600 px-1 text-[10px] font-medium text-white">
                {unread}
              </span>
            )}
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72">
            {notifications.length === 0 ? (
              <p className="text-sm text-gray-500">Nenhuma notificação por enquanto.</p>
            ) : (
              <>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-gray-500">Notificações</span>
                  {unread > 0 && (
                    <button type="button" onClick={handleMarkAllRead} className="text-xs text-accent hover:underline">
                      Marcar todas como lidas
                    </button>
                  )}
                </div>
                <ul className="max-h-72 space-y-1 overflow-y-auto">
                  {notifications.slice(0, 10).map((n) => (
                    <li key={n.id}>
                      <button
                        type="button" onClick={() => handleNotificationClick(n)}
                        className={`block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-gray-50 ${n.is_read ? 'text-gray-400' : 'font-medium text-gray-900'}`}
                      >
                        {n.title}
                      </button>
                    </li>
                  ))}
                </ul>
                <Link href="/notifications" className="mt-2 block text-center text-xs text-accent hover:underline">
                  Ver todas
                </Link>
              </>
            )}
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
