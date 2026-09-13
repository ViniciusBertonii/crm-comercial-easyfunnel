import { HomeCard } from './home-card'
import type { HomeAgendaItem } from '@/server/home'

const TYPE_LABELS: Record<string, string> = {
  call: 'Ligação', whatsapp: 'WhatsApp', email: 'E-mail', meeting: 'Reunião', follow_up: 'Follow-up', general: 'Tarefa geral', other: 'Outro',
}

export function AgendaPreviewCard({ events }: { events: HomeAgendaItem[] }) {
  return (
    <HomeCard title="Agenda" viewAllHref="/calendar" viewAllLabel="Ver agenda completa">
      {events.length === 0 ? (
        <p className="text-sm text-texto-suave">Nada agendado para os próximos dias.</p>
      ) : (
        <ul className="divide-y divide-linha">
          {events.map((event) => (
            <li key={event.id} className="flex items-center justify-between py-1.5 text-sm">
              <span className="text-texto-forte">{event.title}</span>
              <span className="text-xs text-texto-suave">{event.startsAt.slice(8, 10)}/{event.startsAt.slice(5, 7)} {event.startsAt.slice(11, 16)} · {TYPE_LABELS[event.type] ?? event.type}</span>
            </li>
          ))}
        </ul>
      )}
    </HomeCard>
  )
}
