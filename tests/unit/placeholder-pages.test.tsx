// tests/unit/placeholder-pages.test.tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import HomePage from '@/app/(app)/page'
import LeadsPage from '@/app/(app)/leads/page'
import ContactsPage from '@/app/(app)/contacts/page'
import CompaniesPage from '@/app/(app)/companies/page'
import DealsPage from '@/app/(app)/deals/page'
import PipelinePage from '@/app/(app)/pipeline/page'
import TasksPage from '@/app/(app)/tasks/page'
import CalendarPage from '@/app/(app)/calendar/page'
import ConversationsPage from '@/app/(app)/conversations/page'
import ReportsPage from '@/app/(app)/reports/page'
import AutomationsPage from '@/app/(app)/automations/page'
import ProductsPage from '@/app/(app)/products/page'

const pages = [
  { Component: HomePage, heading: /sua central de trabalho/i },
  { Component: LeadsPage, heading: /você ainda não tem leads/i },
  { Component: ContactsPage, heading: /você ainda não tem contatos/i },
  { Component: CompaniesPage, heading: /você ainda não tem empresas/i },
  { Component: DealsPage, heading: /você ainda não tem negócios/i },
  { Component: PipelinePage, heading: /nenhum pipeline configurado/i },
  { Component: TasksPage, heading: /você não tem tarefas/i },
  { Component: CalendarPage, heading: /sua agenda está vazia/i },
  { Component: ConversationsPage, heading: /nenhuma conversa/i },
  { Component: ReportsPage, heading: /seus relatórios vão aparecer aqui/i },
  { Component: AutomationsPage, heading: /nenhuma automação criada/i },
  { Component: ProductsPage, heading: /nenhum produto cadastrado/i },
]

describe('Paginas placeholder', () => {
  it.each(pages)('renderiza um estado vazio informativo', ({ Component, heading }) => {
    render(<Component />)
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
  })
})
