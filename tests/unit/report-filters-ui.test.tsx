import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const mockNav = {
  push: vi.fn(),
  pathname: '/reports/funnel',
  params: new URLSearchParams(),
}
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockNav.push }),
  usePathname: () => mockNav.pathname,
  useSearchParams: () => mockNav.params,
}))

import { ReportFilters } from '@/components/reports/report-filters'

const SELLERS = [
  { id: 'u1', name: 'Ana' },
  { id: 'u2', name: 'Bruno' },
]
const TEAMS = [{ id: 't1', name: 'Closers' }]
const PIPELINES = [{ id: 'p1', name: 'Vendas' }]

// O componente deixou de derivar o escopo do papel: quem resolve é o servidor, lendo
// `role_visibility_settings` (§39), e o resultado chega como prop. 'gestor'/'vendedor' aqui
// viraram apenas rótulos do cenário org-wide e do cenário restrito.
function renderFilters(role: 'gestor' | 'vendedor') {
  const orgWide = role === 'gestor'
  return render(
    <ReportFilters orgWide={orgWide} sellers={SELLERS} teams={TEAMS} pipelines={PIPELINES} />,
  )
}

describe('ReportFilters', () => {
  beforeEach(() => {
    mockNav.push.mockReset()
    mockNav.pathname = '/reports/funnel'
    mockNav.params = new URLSearchParams()
  })

  it('papel org-wide (gestor) mostra os selects de vendedor, equipe e pipeline', () => {
    renderFilters('gestor')
    expect(screen.getByLabelText('Período')).toBeInTheDocument()
    expect(screen.getByLabelText('Vendedor')).toBeInTheDocument()
    expect(screen.getByLabelText('Equipe')).toBeInTheDocument()
    expect(screen.getByLabelText('Pipeline')).toBeInTheDocument()
  })

  it('papel vendedor mostra só o seletor de período', () => {
    renderFilters('vendedor')
    expect(screen.getByLabelText('Período')).toBeInTheDocument()
    expect(screen.queryByLabelText('Vendedor')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Equipe')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Pipeline')).not.toBeInTheDocument()
  })

  it('mudar o preset de período atualiza a querystring preservando o pathname', async () => {
    renderFilters('vendedor')
    await userEvent.selectOptions(screen.getByLabelText('Período'), '7d')
    expect(mockNav.push).toHaveBeenCalledWith('/reports/funnel?period=7d')
  })

  it('trocar o vendedor empurra o param owner', async () => {
    renderFilters('gestor')
    await userEvent.selectOptions(screen.getByLabelText('Vendedor'), 'u2')
    expect(mockNav.push).toHaveBeenCalledWith('/reports/funnel?owner=u2')
  })

  it('"custom" revela dois inputs de data', () => {
    mockNav.params = new URLSearchParams('period=custom')
    renderFilters('gestor')
    expect(screen.getByLabelText('De')).toBeInTheDocument()
    expect(screen.getByLabelText('Até')).toBeInTheDocument()
  })

  it('sem "custom" não mostra os inputs de data', () => {
    mockNav.params = new URLSearchParams('period=30d')
    renderFilters('gestor')
    expect(screen.queryByLabelText('De')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Até')).not.toBeInTheDocument()
  })

  it('sair de "custom" limpa os params from/to', async () => {
    mockNav.params = new URLSearchParams('period=custom&from=2026-01-01&to=2026-01-31')
    renderFilters('gestor')
    await userEvent.selectOptions(screen.getByLabelText('Período'), '30d')
    expect(mockNav.push).toHaveBeenCalledWith('/reports/funnel?period=30d')
  })
})
