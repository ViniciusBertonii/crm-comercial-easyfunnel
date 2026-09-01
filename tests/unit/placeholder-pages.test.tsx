// tests/unit/placeholder-pages.test.tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import ReportsPage from '@/app/(app)/reports/page'
import AutomationsPage from '@/app/(app)/automations/page'
import ProductsPage from '@/app/(app)/products/page'

const pages = [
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
