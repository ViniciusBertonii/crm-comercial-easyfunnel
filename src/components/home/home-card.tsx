import Link from 'next/link'
import type { ReactNode } from 'react'

export function HomeCard({
  title, viewAllHref, viewAllLabel = 'Ver todos', children,
}: {
  title: string
  viewAllHref?: string
  viewAllLabel?: string
  children: ReactNode
}) {
  return (
    <section className="rounded-lg border border-linha bg-superficie p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-texto-forte">{title}</h2>
        {viewAllHref && (
          <Link href={viewAllHref} className="text-xs font-medium text-destaque hover:text-destaque/80">
            {viewAllLabel}
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}
