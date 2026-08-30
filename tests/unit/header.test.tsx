// tests/unit/header.test.tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Header } from '@/components/layout/header'

describe('Header', () => {
  it('mostra o nome da organizacao e a busca global', () => {
    render(<Header userEmail="ana@empresa.com" organizationName="Steel Fit Academias" />)
    expect(screen.getByText('Steel Fit Academias')).toBeInTheDocument()
    expect(screen.getByLabelText(/busca global/i)).toBeInTheDocument()
  })

  it('lista as opcoes de entidade no menu Criar', async () => {
    render(<Header userEmail="ana@empresa.com" organizationName="Steel Fit Academias" />)
    await userEvent.click(screen.getByRole('button', { name: /criar/i }))
    expect(screen.getByRole('menuitem', { name: 'Lead' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Negócio' })).toBeInTheDocument()
  })

  it('mostra estado vazio no popover de notificacoes', async () => {
    render(<Header userEmail="ana@empresa.com" organizationName="Steel Fit Academias" />)
    await userEvent.click(screen.getByLabelText(/notificações/i))
    expect(screen.getByText(/nenhuma notificação/i)).toBeInTheDocument()
  })
})
