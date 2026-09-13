import { HomeCard } from './home-card'
import type { PersonalStats } from '@/lib/home'

function formatCurrency(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export function PersonalSummaryCard({ stats }: { stats: PersonalStats }) {
  const items: { label: string; value: string }[] = [
    { label: 'Pipeline sob responsabilidade', value: formatCurrency(stats.openPipelineValue) },
    { label: 'Negócios abertos', value: String(stats.openDealsCount) },
    { label: 'Ganhos no mês', value: String(stats.wonThisMonth) },
    { label: 'Tarefas concluídas na semana', value: String(stats.completedThisWeek) },
  ]

  return (
    <HomeCard title="Resumo pessoal">
      <dl className="grid grid-cols-2 gap-3">
        {items.map((item) => (
          <div key={item.label}>
            <dt className="text-xs text-texto-suave">{item.label}</dt>
            <dd className="text-lg font-semibold text-texto-forte">{item.value}</dd>
          </div>
        ))}
      </dl>
    </HomeCard>
  )
}
