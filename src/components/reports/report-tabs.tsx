'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { cn } from '@/lib/utils'

const TABS = [
  { label: 'Dashboard', href: '/reports' },
  { label: 'Funil', href: '/reports/funnel' },
  { label: 'Pipeline', href: '/reports/pipeline' },
  { label: 'Forecast', href: '/reports/forecast' },
  { label: 'Vendedores', href: '/reports/sellers' },
  { label: 'Origens', href: '/reports/sources' },
  { label: 'Perdas', href: '/reports/losses' },
] as const

export function ReportTabs() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const query = searchParams.toString()
  const suffix = query ? `?${query}` : ''

  return (
    <nav
      aria-label="Relatórios"
      className="flex gap-1 overflow-x-auto border-b border-gray-200"
    >
      {TABS.map((tab) => {
        const isActive = pathname === tab.href
        return (
          <Link
            key={tab.href}
            href={`${tab.href}${suffix}`}
            aria-current={isActive ? 'page' : undefined}
            data-active={isActive}
            className={cn(
              '-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition-colors',
              isActive
                ? 'border-accent text-accent'
                : 'border-transparent text-gray-500 hover:text-gray-700',
            )}
          >
            {tab.label}
          </Link>
        )
      })}
    </nav>
  )
}
