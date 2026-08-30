import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TagPicker } from '@/components/tags/tag-picker'

const availableTags = [
  { id: 't1', name: 'Quente', color: '#b45309' },
  { id: 't2', name: 'VIP', color: '#0f766e' },
]

describe('TagPicker', () => {
  it('mostra as tags anexadas como pills', () => {
    render(
      <TagPicker
        availableTags={availableTags}
        attachedTagIds={['t1']}
        onAttach={vi.fn()}
        onDetach={vi.fn()}
        onCreateTag={vi.fn()}
      />
    )
    expect(screen.getByText('Quente')).toBeInTheDocument()
    expect(screen.queryByText('VIP')).not.toBeInTheDocument()
  })

  it('remover uma pill chama onDetach', async () => {
    const onDetach = vi.fn()
    render(
      <TagPicker
        availableTags={availableTags}
        attachedTagIds={['t1']}
        onAttach={vi.fn()}
        onDetach={onDetach}
        onCreateTag={vi.fn()}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /remover tag quente/i }))
    expect(onDetach).toHaveBeenCalledWith('t1')
  })

  it('abrir o popover e clicar numa tag disponível chama onAttach', async () => {
    const onAttach = vi.fn()
    render(
      <TagPicker
        availableTags={availableTags}
        attachedTagIds={[]}
        onAttach={onAttach}
        onDetach={vi.fn()}
        onCreateTag={vi.fn()}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /adicionar tag/i }))
    await userEvent.click(screen.getByRole('option', { name: 'VIP' }))
    expect(onAttach).toHaveBeenCalledWith('t2')
  })

  it('digitar um nome sem correspondência oferece criar tag nova', async () => {
    const onCreateTag = vi.fn().mockResolvedValue({ id: 't3', name: 'Novo Lote', color: '#0f766e' })
    const onAttach = vi.fn()
    render(
      <TagPicker
        availableTags={availableTags}
        attachedTagIds={[]}
        onAttach={onAttach}
        onDetach={vi.fn()}
        onCreateTag={onCreateTag}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /adicionar tag/i }))
    await userEvent.type(screen.getByPlaceholderText('Buscar ou criar tag...'), 'Novo Lote')
    await userEvent.click(screen.getByRole('option', { name: /criar tag "novo lote"/i }))
    expect(onCreateTag).toHaveBeenCalledWith('Novo Lote')
    expect(onAttach).toHaveBeenCalledWith('t3')
  })

  it('erro ao criar tag mostra mensagem e não chama onAttach', async () => {
    const onCreateTag = vi.fn().mockRejectedValue(new Error('falhou'))
    const onAttach = vi.fn()
    render(
      <TagPicker
        availableTags={availableTags}
        attachedTagIds={[]}
        onAttach={onAttach}
        onDetach={vi.fn()}
        onCreateTag={onCreateTag}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /adicionar tag/i }))
    await userEvent.type(screen.getByPlaceholderText('Buscar ou criar tag...'), 'Novo Lote')
    await userEvent.click(screen.getByRole('option', { name: /criar tag "novo lote"/i }))
    expect(await screen.findByText('Não foi possível criar a tag.')).toBeInTheDocument()
    expect(onAttach).not.toHaveBeenCalled()
  })
})
