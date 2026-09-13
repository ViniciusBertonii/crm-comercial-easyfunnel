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
import type { Theme } from '@/lib/theme/theme'
import { UserMenuTheme } from './user-menu-theme'
import { setTheme as saveTheme } from '@/server/theme.actions'
import { applyThemeToDocument } from '@/lib/theme/apply'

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
  userEmail, organizationId, initialNotifications = [], initialUnreadCount, theme: initialTheme,
}: {
  userEmail: string
  organizationId: string
  initialNotifications?: NotificationRow[]
  initialUnreadCount?: number
  theme: Theme
}) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [searchOpen, setSearchOpen] = useState(false)
  const [notifications, setNotifications] = useState(initialNotifications)
  const [unread, setUnread] = useState(initialUnreadCount ?? unreadCount(initialNotifications))
  // O estado do tema fica aqui, e não no item do menu: o Radix desmonta o conteúdo do menu ao
  // fechar, então uma guarda local se perderia se o menu fosse reaberto com a troca em voo.
  const [theme, setCurrentTheme] = useState<Theme>(initialTheme)
  const [themePending, setThemePending] = useState(false)

  async function toggleTheme() {
    if (themePending) return
    const previous = theme
    const next: Theme = previous === 'dark' ? 'light' : 'dark'
    setThemePending(true)
    setCurrentTheme(next)
    applyThemeToDocument(next)
    const result = await saveTheme(next)
    if (!result.ok) {
      setCurrentTheme(previous)
      applyThemeToDocument(previous)
      window.alert(result.message)
    }
    setThemePending(false)
  }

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
    <header className="flex h-[52px] items-center gap-3 border-b border-linha bg-fundo px-5">
      <Popover open={searchOpen} onOpenChange={setSearchOpen}>
        <PopoverTrigger asChild>
          <div className="flex h-8 w-[420px] max-w-full items-center gap-2 border border-linha-forte bg-superficie px-2.5 text-texto-apagado">
            <Search className="h-4 w-4 shrink-0" strokeWidth={1.7} />
            <input
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder="Buscar cliente, negócio ou ação…"
              aria-label="Busca global"
              className="min-w-0 flex-1 bg-transparent text-[13px] text-texto-forte outline-none placeholder:text-texto-apagado"
            />
            <kbd className="border border-linha-forte px-1.5 font-mono text-[10.5px] text-texto-suave">⌘K</kbd>
          </div>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80" onOpenAutoFocus={(e) => e.preventDefault()}>
          {results.length === 0 ? (
            <p className="text-sm text-texto-suave">Nenhum resultado encontrado.</p>
          ) : (
            <ul className="space-y-1">
              {results.map((result) => (
                <li key={`${result.type}-${result.id}`}>
                  <button
                    type="button" onClick={() => goToResult(result)}
                    className="flex w-full flex-col items-start rounded px-2 py-1 text-left hover:bg-superficie-2"
                  >
                    <span className="text-sm text-texto-forte">{result.name}</span>
                    {result.subtitle && <span className="text-xs text-texto-suave">{result.subtitle}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </PopoverContent>
      </Popover>

      <div className="flex-1" />

      <div className="flex items-center gap-2">

        <DropdownMenu>
          <DropdownMenuTrigger className="flex h-8 items-center gap-1.5 bg-destaque px-3 text-[12.5px] font-extrabold text-sobre-destaque hover:bg-destaque/90">
            <Plus className="h-4 w-4" />
            Novo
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
          <PopoverTrigger aria-label="Notificações" className="relative rounded-md p-2 hover:bg-superficie-2">
            <Bell className="h-4 w-4 text-texto-suave" />
            {unread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center bg-alerta px-1 text-[10px] font-medium text-sobre-destaque">
                {unread}
              </span>
            )}
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72">
            {notifications.length === 0 ? (
              <p className="text-sm text-texto-suave">Nenhuma notificação por enquanto.</p>
            ) : (
              <>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-texto-suave">Notificações</span>
                  {unread > 0 && (
                    <button type="button" onClick={handleMarkAllRead} className="text-xs text-destaque hover:underline">
                      Marcar todas como lidas
                    </button>
                  )}
                </div>
                <ul className="max-h-72 space-y-1 overflow-y-auto">
                  {notifications.slice(0, 10).map((n) => (
                    <li key={n.id}>
                      <button
                        type="button" onClick={() => handleNotificationClick(n)}
                        className={`block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-superficie-2 ${n.is_read ? 'text-texto-suave' : 'font-medium text-texto-forte'}`}
                      >
                        {n.title}
                      </button>
                    </li>
                  ))}
                </ul>
                <Link href="/notifications" className="mt-2 block text-center text-xs text-destaque hover:underline">
                  Ver todas
                </Link>
              </>
            )}
          </PopoverContent>
        </Popover>

        <DropdownMenu>
          <DropdownMenuTrigger aria-label="Menu do perfil" className="grid h-7 w-7 place-items-center bg-superficie-2 text-[11px] font-extrabold text-texto-forte">
            {userEmail.slice(0, 2).toUpperCase()}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled>{userEmail}</DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/settings">Configurações</Link>
            </DropdownMenuItem>
            <UserMenuTheme theme={theme} pending={themePending} onToggle={toggleTheme} />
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
