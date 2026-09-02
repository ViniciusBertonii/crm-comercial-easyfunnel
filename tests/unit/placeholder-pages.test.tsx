// tests/unit/placeholder-pages.test.tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import ProductsPage from '@/app/(app)/products/page'

// `/reports` deixou de ser placeholder na Fase 7 (Task 17): virou o dashboard comercial
// real, um Server Component async que este `render()` síncrono nem consegue montar.
// Sobrou só `/products` como página de placeholder de verdade.
const pages = [{ Component: ProductsPage, heading: /nenhum produto cadastrado/i }]

describe('Paginas placeholder', () => {
  it.each(pages)('renderiza um estado vazio informativo', ({ Component, heading }) => {
    render(<Component />)
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
  })
})
