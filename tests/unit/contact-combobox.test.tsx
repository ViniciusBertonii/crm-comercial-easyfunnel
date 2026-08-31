import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ContactCombobox } from '@/components/contacts/contact-combobox'

const availableContacts = [
  { id: 'c1', name: 'Ana Souza' },
  { id: 'c2', name: 'Bruno Lima' },
]

describe('ContactCombobox', () => {
  it('sem contato selecionado, o gatilho mostra o placeholder', () => {
    render(
      <ContactCombobox availableContacts={availableContacts} selectedContactId={null} onSelect={vi.fn()} onCreateContact={vi.fn()} />
    )
    expect(screen.getByRole('button', { name: /selecionar contato/i })).toHaveTextContent(/selecionar contato/i)
  })

  it('com contato selecionado, o gatilho mostra o nome dele', () => {
    render(
      <ContactCombobox availableContacts={availableContacts} selectedContactId="c2" onSelect={vi.fn()} onCreateContact={vi.fn()} />
    )
    expect(screen.getByRole('button', { name: /selecionar contato/i })).toHaveTextContent('Bruno Lima')
  })

  it('escolher um contato da lista chama onSelect com o id dele', async () => {
    const onSelect = vi.fn()
    render(
      <ContactCombobox availableContacts={availableContacts} selectedContactId={null} onSelect={onSelect} onCreateContact={vi.fn()} />
    )
    await userEvent.click(screen.getByRole('button', { name: /selecionar contato/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Ana Souza' }))
    expect(onSelect).toHaveBeenCalledWith('c1')
  })

  it('digitar um nome sem correspondência oferece criar contato e seleciona o criado', async () => {
    const onCreateContact = vi.fn().mockResolvedValue({ id: 'c3', name: 'Novo Contato' })
    const onSelect = vi.fn()
    render(
      <ContactCombobox availableContacts={availableContacts} selectedContactId={null} onSelect={onSelect} onCreateContact={onCreateContact} />
    )
    await userEvent.click(screen.getByRole('button', { name: /selecionar contato/i }))
    await userEvent.type(screen.getByPlaceholderText('Buscar ou criar contato...'), 'Novo Contato')
    await userEvent.click(screen.getByRole('option', { name: /criar contato "novo contato"/i }))
    expect(onCreateContact).toHaveBeenCalledWith('Novo Contato')
    expect(onSelect).toHaveBeenCalledWith('c3')
  })

  it('limpar a seleção chama onSelect com null', async () => {
    const onSelect = vi.fn()
    render(
      <ContactCombobox availableContacts={availableContacts} selectedContactId="c1" onSelect={onSelect} onCreateContact={vi.fn()} />
    )
    await userEvent.click(screen.getByRole('button', { name: /remover contato/i }))
    expect(onSelect).toHaveBeenCalledWith(null)
  })
})
