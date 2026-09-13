import Link from 'next/link'
import { HomeCard } from './home-card'
import type { HomeDealAttentionItem } from '@/server/home'
import type { AttentionReason } from '@/lib/home'

const REASON_LABELS: Record<AttentionReason, string> = {
  no_recent_activity: 'Sem atividade recente', stuck_in_stage: 'Parado na etapa',
  closing_soon: 'Perto do fechamento', overdue_task: 'Tarefa atrasada', high_value: 'Alto valor',
  no_upcoming_task: 'Sem próxima atividade agendada',
}

function formatValue(value: number | null): string | null {
  if (value == null) return null
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export function DealsAttentionCard({ deals }: { deals: HomeDealAttentionItem[] }) {
  return (
    <HomeCard title="Negócios que precisam de atenção" viewAllHref="/pipeline" viewAllLabel="Ver pipeline">
      {deals.length === 0 ? (
        <p className="text-sm text-texto-suave">Nenhum negócio precisando de atenção agora.</p>
      ) : (
        <ul className="divide-y divide-linha">
          {deals.map((deal) => (
            <li key={deal.id} className="py-2">
              <div className="flex items-center justify-between">
                <Link href={`/deals/${deal.id}`} className="text-sm font-medium text-texto-forte hover:text-destaque">{deal.title}</Link>
                {formatValue(deal.value) && <span className="text-xs text-texto-suave">{formatValue(deal.value)}</span>}
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {deal.reasons.map((reason) => (
                  <span key={reason} className="rounded-sm bg-superficie-2 px-2 py-0.5 text-[11px] font-medium text-texto-suave">
                    {REASON_LABELS[reason]}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </HomeCard>
  )
}
