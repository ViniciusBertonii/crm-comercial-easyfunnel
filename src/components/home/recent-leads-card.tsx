import Link from 'next/link'
import { HomeCard } from './home-card'
import type { HomeLeadItem } from '@/server/home'

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
}

export function RecentLeadsCard({ leads }: { leads: HomeLeadItem[] }) {
  return (
    <HomeCard title="Leads recentes" viewAllHref="/leads">
      {leads.length === 0 ? (
        <p className="text-sm text-texto-suave">Nenhum lead recente.</p>
      ) : (
        <ul className="divide-y divide-linha">
          {leads.map((lead) => (
            <li key={lead.id} className="flex items-center justify-between py-1.5 text-sm">
              <Link href={`/leads/${lead.id}`} className="text-texto-forte hover:text-destaque">{lead.name}</Link>
              <span className="text-xs text-texto-suave">{lead.source ?? '—'} · {formatDate(lead.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </HomeCard>
  )
}
