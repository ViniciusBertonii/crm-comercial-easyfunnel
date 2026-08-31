import Link from 'next/link'
import { HomeCard } from './home-card'
import type { HomeActivityItem } from '@/server/home'

const RECORD_ROUTES: Record<HomeActivityItem['recordType'], string> = {
  lead: '/leads', contact: '/contacts', company: '/companies', deal: '/deals',
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

export function RecentActivityCard({ items }: { items: HomeActivityItem[] }) {
  return (
    <HomeCard title="Atividade recente">
      {items.length === 0 ? (
        <p className="text-sm text-gray-500">Nenhuma atividade recente.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.id} className="text-sm">
              <Link href={`${RECORD_ROUTES[item.recordType]}/${item.recordId}`} className="text-gray-700 hover:text-accent">
                {item.description}
              </Link>
              <span className="ml-2 text-xs text-gray-400">{formatDate(item.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </HomeCard>
  )
}
