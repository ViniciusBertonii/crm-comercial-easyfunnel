// tests/unit/not-found.test.tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import NotFound from '@/app/not-found'

describe('NotFound (root)', () => {
  it('mostra a mensagem temática e um link para o início', () => {
    render(<NotFound />)
    expect(screen.getByRole('heading', { name: 'Página não encontrada' })).toBeInTheDocument()
    expect(screen.getByText('O endereço pode estar errado, ou o registro foi removido.')).toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'Voltar ao início' })
    expect(link).toHaveAttribute('href', '/')
  })
})
