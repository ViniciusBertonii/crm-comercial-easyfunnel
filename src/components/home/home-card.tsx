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
    <section className="rounded-lg border border-gray-100 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
        {viewAllHref && (
          <Link href={viewAllHref} className="text-xs font-medium text-accent hover:text-accent-hover">
            {viewAllLabel}
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}
