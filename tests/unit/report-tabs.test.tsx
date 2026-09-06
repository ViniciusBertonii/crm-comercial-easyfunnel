import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const mockNav = {
  pathname: '/reports',
  params: new URLSearchParams(),
}
const routerRefresh = vi.fn()
const routerPush = vi.fn()
vi.mock('next/navigation', () => ({
  usePathname: () => mockNav.pathname,
  useSearchParams: () => mockNav.params,
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
}))

import { ReportTabs } from '@/components/reports/report-tabs'

const baseProps = {
  organizationId: 'org-1',
  userId: 'user-1',
  favoriteHrefs: [] as string[],
}

const ROUTES = [
  '/reports',
  '/reports/funnel',
  '/reports/pipeline',
  '/reports/forecast',
  '/reports/sellers',
  '/reports/sources',
  '/reports/losses',
]

describe('ReportTabs', () => {
  it('renderiza os 7 links de relatório com os hrefs corretos', () => {
    mockNav.pathname = '/reports'
    mockNav.params = new URLSearchParams()
    render(<ReportTabs {...baseProps} />)

    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(7)
    expect(links.map((l) => l.getAttribute('href'))).toEqual(ROUTES)
  })

  it('marca a aba ativa conforme o usePathname()', () => {
    mockNav.pathname = '/reports/funnel'
    mockNav.params = new URLSearchParams()
    render(<ReportTabs {...baseProps} />)

    expect(screen.getByRole('link', { name: 'Funil' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current')
  })

  it('não marca nenhuma aba ativa numa sub-rota que não é aba', () => {
    mockNav.pathname = '/reports/funnel'
    mockNav.params = new URLSearchParams()
    render(<ReportTabs {...baseProps} />)

    // "Dashboard" (/reports) é prefixo de /reports/funnel — o destaque tem que
    // ser por igualdade exata, não por prefixo.
    expect(screen.getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current')
  })

  it('preserva a querystring atual em cada link', () => {
    mockNav.pathname = '/reports'
    mockNav.params = new URLSearchParams('period=90d&owner=u1')
    render(<ReportTabs {...baseProps} />)

    expect(screen.getByRole('link', { name: 'Funil' })).toHaveAttribute(
      'href',
      '/reports/funnel?period=90d&owner=u1',
    )
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'href',
      '/reports?period=90d&owner=u1',
    )
  })
})
