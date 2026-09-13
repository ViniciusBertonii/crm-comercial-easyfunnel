'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams, useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'
import { toggleFavorite } from '@/server/favorites.actions'

const TABS = [
  { label: 'Dashboard', href: '/reports' },
  { label: 'Funil', href: '/reports/funnel' },
  { label: 'Pipeline', href: '/reports/pipeline' },
  { label: 'Forecast', href: '/reports/forecast' },
  { label: 'Vendedores', href: '/reports/sellers' },
  { label: 'Origens', href: '/reports/sources' },
  { label: 'Perdas', href: '/reports/losses' },
] as const

export function ReportTabs({
  organizationId, userId, favoriteHrefs,
}: {
  organizationId: string
  userId: string
  favoriteHrefs: string[]
}) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const router = useRouter()
  const [actionError, setActionError] = useState('')
  const [, startTransition] = useTransition()
  const query = searchParams.toString()
  const suffix = query ? `?${query}` : ''

  const favoriteIndex = new Map(favoriteHrefs.map((href, i) => [href, i]))
  const favoriteSet = new Set(favoriteIndex.keys())
  const orderedTabs = [...TABS].sort((a, b) => {
    const aIdx = favoriteIndex.get(a.href) ?? Infinity
    const bIdx = favoriteIndex.get(b.href) ?? Infinity
    return aIdx - bIdx
  })

  function handleToggleFavorite(href: string, isFavorite: boolean) {
    startTransition(async () => {
      const result = await toggleFavorite(organizationId, userId, 'report', href, !isFavorite)
      if (!result.ok) { setActionError(result.message); return }
      setActionError('')
      router.refresh()
    })
  }

  return (
    <>
      <nav
        aria-label="Relatórios"
        className="flex gap-1 overflow-x-auto border-b border-linha"
      >
        {orderedTabs.map((tab) => {
          const isActive = pathname === tab.href
          const isFavorite = favoriteSet.has(tab.href)
          return (
            <div key={tab.href} className="flex shrink-0 items-center">
              <Link
                href={`${tab.href}${suffix}`}
                aria-current={isActive ? 'page' : undefined}
                data-active={isActive}
                className={cn(
                  '-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'border-destaque text-destaque'
                    : 'border-transparent text-texto-suave hover:text-texto',
                )}
              >
                {tab.label}
              </Link>
              <button
                type="button"
                aria-label={isFavorite ? `Desfavoritar ${tab.label}` : `Favoritar ${tab.label}`}
                aria-pressed={isFavorite}
                onClick={() => handleToggleFavorite(tab.href, isFavorite)}
                className={cn('px-1 text-sm', isFavorite ? 'text-destaque' : 'text-texto-apagado hover:text-texto-suave')}
              >
                ★
              </button>
            </div>
          )
        })}
      </nav>
      {actionError && <p className="text-xs text-alerta">{actionError}</p>}
    </>
  )
}
