'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { ChevronsLeft, ChevronsRight } from 'lucide-react'
import { NAV_ITEMS, SETTINGS_ITEM } from './nav-items'
import { cn } from '@/lib/utils'

export function Sidebar() {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(false)

  return (
    <aside
      data-testid="sidebar"
      className={cn(
        'flex h-full flex-col border-r border-gray-200 bg-white transition-all',
        collapsed ? 'w-16' : 'w-60'
      )}
    >
      <nav className="flex-1 space-y-1 p-2">
        {NAV_ITEMS.map((item) => {
          const isActive = pathname === item.href
          return (
            <Link
              key={item.href}
              href={item.href}
              data-active={isActive}
              className={cn(
                'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50',
                isActive && 'bg-accent-soft text-accent'
              )}
            >
              <item.icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span>{item.label}</span>}
            </Link>
          )
        })}
      </nav>

      <div className="border-t border-gray-200 p-2">
        <Link
          href={SETTINGS_ITEM.href}
          data-active={pathname === SETTINGS_ITEM.href}
          className={cn(
            'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50',
            pathname === SETTINGS_ITEM.href && 'bg-accent-soft text-accent'
          )}
        >
          <SETTINGS_ITEM.icon className="h-4 w-4 shrink-0" />
          {!collapsed && <span>{SETTINGS_ITEM.label}</span>}
        </Link>
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
          className="mt-1 flex w-full items-center justify-center rounded-md p-2 text-gray-500 hover:bg-gray-50"
        >
          {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
        </button>
      </div>
    </aside>
  )
}
