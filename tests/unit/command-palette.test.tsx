// tests/unit/command-palette.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CommandPalette } from '@/components/layout/command-palette'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

describe('CommandPalette', () => {
  it('abre com Ctrl+K e filtra pelo texto digitado', async () => {
    render(<CommandPalette />)
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })

    const input = await screen.findByPlaceholderText(/para onde você quer ir/i)
    await userEvent.type(input, 'Tarefas')

    expect(screen.getByText('Tarefas')).toBeInTheDocument()
    expect(screen.queryByText('Conversas')).not.toBeInTheDocument()
  })

  it('navega para o item selecionado e fecha', async () => {
    render(<CommandPalette />)
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })

    const input = await screen.findByPlaceholderText(/para onde você quer ir/i)
    await userEvent.type(input, 'Tarefas')
    await userEvent.click(screen.getByText('Tarefas'))

    expect(push).toHaveBeenCalledWith('/tasks')
  })

  it('lista as ações de criar lead/contato/empresa e navega com o parâmetro new=1', async () => {
    render(<CommandPalette />)
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })

    const input = await screen.findByPlaceholderText(/para onde você quer ir/i)
    await userEvent.type(input, 'Criar lead')
    await userEvent.click(screen.getByText('Criar lead'))

    expect(push).toHaveBeenCalledWith('/leads?new=1')
  })

  it('lista a ação de criar negócio e navega com o parâmetro new=1', async () => {
    render(<CommandPalette />)
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })

    const input = await screen.findByPlaceholderText(/para onde você quer ir/i)
    await userEvent.type(input, 'Criar negócio')
    await userEvent.click(screen.getByText('Criar negócio'))

    expect(push).toHaveBeenCalledWith('/deals?new=1')
  })

  it('lista a ação de criar tarefa e navega com o parâmetro new=1', async () => {
    render(<CommandPalette />)
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })

    const input = await screen.findByPlaceholderText(/para onde você quer ir/i)
    await userEvent.type(input, 'Criar tarefa')
    await userEvent.click(screen.getByText('Criar tarefa'))

    expect(push).toHaveBeenCalledWith('/tasks?new=1')
  })

  it('lista a ação de criar automação e navega direto pro fluxo de criação', async () => {
    render(<CommandPalette />)
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })

    const input = await screen.findByPlaceholderText(/para onde você quer ir/i)
    await userEvent.type(input, 'Criar automação')
    await userEvent.click(screen.getByText('Criar automação'))

    expect(push).toHaveBeenCalledWith('/automations/new')
  })
})
