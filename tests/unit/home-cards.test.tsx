import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TodayTasksCard } from '@/components/home/today-tasks-card'
import type { HomeTaskItem } from '@/server/home'
import { DealsAttentionCard } from '@/components/home/deals-attention-card'
import { RecentLeadsCard } from '@/components/home/recent-leads-card'
import { AgendaPreviewCard } from '@/components/home/agenda-preview-card'
import { PersonalSummaryCard } from '@/components/home/personal-summary-card'
import { RecentActivityCard } from '@/components/home/recent-activity-card'

describe('widgets da Home — estados vazios', () => {
  it('TodayTasksCard vazio', () => {
    render(<TodayTasksCard tasks={{ overdue: [], today: [], upcoming: [] }} />)
    expect(screen.getByText(/nenhuma tarefa por aqui/i)).toBeInTheDocument()
  })

  it('DealsAttentionCard vazio', () => {
    render(<DealsAttentionCard deals={[]} />)
    expect(screen.getByText(/nenhum negócio precisando de atenção/i)).toBeInTheDocument()
  })

  it('RecentLeadsCard vazio', () => {
    render(<RecentLeadsCard leads={[]} />)
    expect(screen.getByText(/nenhum lead recente/i)).toBeInTheDocument()
  })

  it('AgendaPreviewCard vazio', () => {
    render(<AgendaPreviewCard events={[]} />)
    expect(screen.getByText(/nada agendado/i)).toBeInTheDocument()
  })

  it('RecentActivityCard vazio', () => {
    render(<RecentActivityCard items={[]} />)
    expect(screen.getByText(/nenhuma atividade recente/i)).toBeInTheDocument()
  })
})

describe('widgets da Home — contagem de itens cortados', () => {
  it('TodayTasksCard mostra "+N" quando o grupo tem mais itens do que os exibidos', () => {
    const task = (id: string, title: string): HomeTaskItem => ({
      id, title, type: 'call', dueDate: '2026-08-31', dueTime: null, relatedLabel: null,
    })
    render(
      <TodayTasksCard
        tasks={{
          overdue: [task('1', 'Tarefa 1')], overdueTotal: 1,
          today: [task('2', 'Tarefa 2')], todayTotal: 3,
          upcoming: [], upcomingTotal: 0,
        }}
      />
    )
    expect(screen.getByText('+2 tarefas')).toBeInTheDocument()
  })
})

describe('widgets da Home — com dados', () => {
  it('DealsAttentionCard mostra as badges de cada critério disparado', () => {
    render(<DealsAttentionCard deals={[{ id: '1', title: 'Negócio X', value: 5000, reasons: ['stuck_in_stage', 'high_value'] }]} />)
    expect(screen.getByText('Negócio X')).toBeInTheDocument()
    expect(screen.getByText('Parado na etapa')).toBeInTheDocument()
    expect(screen.getByText('Alto valor')).toBeInTheDocument()
  })

  it('PersonalSummaryCard mostra os quatro números', () => {
    render(<PersonalSummaryCard stats={{ openPipelineValue: 15000, openDealsCount: 3, wonThisMonth: 2, completedThisWeek: 7 }} />)
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
    expect(screen.getByText('7')).toBeInTheDocument()
  })

  it('RecentActivityCard renderiza a descrição e linka para a entidade', () => {
    render(<RecentActivityCard items={[{ id: '1', description: 'Registro criado', createdAt: '2026-08-31T10:00:00Z', recordType: 'lead', recordId: 'lead-1' }]} />)
    const link = screen.getByRole('link', { name: /registro criado/i })
    expect(link).toHaveAttribute('href', '/leads/lead-1')
  })
})
