'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { ChevronsLeft, ChevronsRight } from 'lucide-react'
import { NAV_GROUPS, SETTINGS_ITEM, type NavItem } from './nav-items'
import type { NavCounters } from '@/server/nav-counters'
import { cn } from '@/lib/utils'

const COLLAPSE_KEY = 'ef_sidebar_collapsed'

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join('')
}

function counterLabel(item: NavItem, counters?: NavCounters): string | null {
  if (!item.counter || !counters) return null
  const value = counters[item.counter]
  if (value <= 0) return null
  return item.counter === 'tasksToday' ? `${value} hoje` : String(value)
}

export function Sidebar({
  organizationName, memberCount, counters,
}: { organizationName: string; memberCount: number; counters?: NavCounters }) {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    try {
      if (window.localStorage.getItem(COLLAPSE_KEY) === '1') setCollapsed(true) // eslint-disable-line react-hooks/set-state-in-effect -- leitura única de preferência do navegador na montagem
    } catch { /* armazenamento indisponível: fica expandido */ }
  }, [])

  function toggle() {
    setCollapsed((value) => {
      try { window.localStorage.setItem(COLLAPSE_KEY, value ? '0' : '1') } catch { /* ignora */ }
      return !value
    })
  }

  function renderItem(item: NavItem) {
    const isActive = item.href === '/' ? pathname === '/' : pathname === item.href || pathname.startsWith(`${item.href}/`)
    const counter = counterLabel(item, counters)
    return (
      <Link
        key={item.href}
        href={item.href}
        data-active={isActive}
        aria-current={isActive ? 'page' : undefined}
        title={collapsed ? item.label : undefined}
        className={cn(
          'flex h-[31px] items-center gap-3 px-5 text-[13px] font-semibold text-texto-suave hover:text-texto-forte focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-destaque',
          isActive && 'bg-superficie text-texto-forte shadow-[inset_3px_0_0_var(--destaque)] [&>svg]:text-destaque',
          collapsed && 'justify-center px-0',
        )}
      >
        <item.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.7} aria-hidden />
        {!collapsed && <span>{item.label}</span>}
        {!collapsed && counter && (
          <span
            className={cn(
              'ml-auto font-mono text-[11px] tabular-nums',
              item.counter === 'unreadConversations' ? 'bg-destaque px-1.5 font-bold text-sobre-destaque' : 'text-texto-suave',
            )}
          >
            {counter}
          </span>
        )}
      </Link>
    )
  }

  return (
    <aside
      data-testid="sidebar"
      className={cn('flex h-full flex-col border-r border-linha bg-navegacao py-3 transition-[width]', collapsed ? 'w-16' : 'w-56')}
    >
      <div className={cn('mx-3 mb-2 flex h-10 items-center gap-2 border border-linha-forte px-2', collapsed && 'mx-2 justify-center px-0')}>
        <span className="grid h-6 w-6 shrink-0 place-items-center bg-destaque text-[11px] font-extrabold text-sobre-destaque">
          {initials(organizationName) || 'EF'}
        </span>
        {!collapsed && (
          <div className="min-w-0">
            <div className="truncate text-[13px] font-extrabold leading-tight text-texto-forte">{organizationName}</div>
            <div className="text-[11px] text-texto-suave">
              <span className="font-mono tabular-nums">{memberCount}</span> {memberCount === 1 ? 'usuário' : 'usuários'}
            </div>
          </div>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} role="group" aria-label={group.label}>
            {!collapsed && (
              <div className="px-5 pb-1 pt-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-texto-apagado">
                {group.label}
              </div>
            )}
            {group.items.map(renderItem)}
          </div>
        ))}
      </nav>

      <div className="border-t border-linha pt-1.5">
        {renderItem(SETTINGS_ITEM)}
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
          className="mt-1 flex w-full items-center justify-center p-2 text-texto-apagado hover:text-texto-forte focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque"
        >
          {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
        </button>
      </div>
    </aside>
  )
}
