import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ContactDetailClient } from '@/app/(app)/contacts/[id]/contact-detail-client'

const updateContact = vi.fn()
vi.mock('@/server/contacts.actions', () => ({
  updateContact: (...args: unknown[]) => updateContact(...args),
}))
vi.mock('@/server/notes.actions', () => ({
  createNote: vi.fn().mockResolvedValue({ ok: true, data: {} }), deleteNote: vi.fn(), togglePinNote: vi.fn(),
}))
vi.mock('@/server/custom-fields.actions', () => ({
  upsertCustomFieldValue: vi.fn(), createCustomFieldDefinition: vi.fn(), deleteCustomFieldValue: vi.fn(),
}))
vi.mock('@/server/tags.actions', () => ({ createTag: vi.fn(), attachTag: vi.fn(), detachTag: vi.fn() }))
vi.mock('@/server/companies.actions', () => ({ createCompany: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

const createTask = vi.fn()
const updateTask = vi.fn()
const completeTask = vi.fn()
vi.mock('@/server/tasks.actions', () => ({
  createTask: (...args: unknown[]) => createTask(...args),
  updateTask: (...args: unknown[]) => updateTask(...args),
  completeTask: (...args: unknown[]) => completeTask(...args),
}))
const createActivity = vi.fn()
vi.mock('@/server/activities.actions', () => ({
  createActivity: (...args: unknown[]) => createActivity(...args),
}))

const baseProps = {
  organizationId: 'org-1',
  contact: {
    id: 'contact-1', name: 'João Lima', email: 'joao@teste.local', phone: '11999990000',
    company: null, converted_from_lead_id: null, tags: [],
  },
  availableTags: [],
  availableCompanies: [{ id: 'co-1', name: 'Acme Ltda' }],
  deals: [],
  activityLog: [],
  notes: [],
  customFieldDefinitions: [],
  customFieldValues: [],
  openTasks: [],
  owners: [{ id: 'user-1', name: 'Ana' }],
}

describe('ContactDetailClient', () => {
  it('mostra o nome do contato', () => {
    render(<ContactDetailClient {...baseProps} />)
    expect(screen.getByText('João Lima')).toBeInTheDocument()
  })

  it('mostra link para o lead de origem quando o contato veio de uma conversão', () => {
    render(<ContactDetailClient {...baseProps} contact={{ ...baseProps.contact, converted_from_lead_id: 'lead-1' }} />)
    expect(screen.getByRole('link', { name: /ver lead de origem/i })).toHaveAttribute('href', '/leads/lead-1')
  })

  it('editar o nome chama updateContact', async () => {
    updateContact.mockResolvedValue({ ok: true, data: {} })
    render(<ContactDetailClient {...baseProps} />)

    await userEvent.click(screen.getByRole('button', { name: /^editar$/i }))
    const nameInput = screen.getByLabelText('Nome')
    await userEvent.clear(nameInput)
    await userEvent.type(nameInput, 'João Lima Jr.')
    await userEvent.click(screen.getByRole('button', { name: /salvar/i }))

    await waitFor(() => expect(updateContact).toHaveBeenCalledWith('contact-1', expect.objectContaining({ name: 'João Lima Jr.' })))
  })

  it('escolher uma empresa no formulário de edição envia company_id para updateContact', async () => {
    updateContact.mockResolvedValue({ ok: true, data: {} })
    render(<ContactDetailClient {...baseProps} />)

    await userEvent.click(screen.getByRole('button', { name: /^editar$/i }))
    await userEvent.click(screen.getByRole('button', { name: /selecionar empresa/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Acme Ltda' }))
    await userEvent.click(screen.getByRole('button', { name: /^salvar$/i }))

    await waitFor(() => expect(updateContact).toHaveBeenCalledWith('contact-1', expect.objectContaining({ company_id: 'co-1' })))
  })

  it('mostra os negócios vinculados', () => {
    render(<ContactDetailClient {...baseProps} deals={[{ id: 'deal-1', title: 'Negócio Acme', stage_name: 'Novo Lead' }]} />)
    expect(screen.getByText('Negócio Acme')).toBeInTheDocument()
  })

  it('clicar em "Ligar" abre o formulário de tarefa com tipo Ligação pré-selecionado', async () => {
    render(<ContactDetailClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /^ligar$/i }))
    expect(screen.getByLabelText('Tipo')).toHaveValue('call')
  })

  it('criar uma tarefa pelo botão "Agendar" chama createTask vinculada ao contato', async () => {
    createTask.mockResolvedValue({ ok: true, data: {} })
    render(<ContactDetailClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /^agendar$/i }))
    await userEvent.type(screen.getByLabelText('Título'), 'Reunião de apresentação')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))
    await waitFor(() => expect(createTask).toHaveBeenCalledWith('org-1', expect.objectContaining({
      title: 'Reunião de apresentação', type: 'meeting', contact_id: 'contact-1',
    })))
  })

  it('registrar uma atividade chama createActivity vinculada ao contato', async () => {
    createActivity.mockResolvedValue({ ok: true, data: {} })
    render(<ContactDetailClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: '+ Atividade' }))
    await userEvent.type(screen.getByLabelText('Resultado'), 'Sem resposta')
    await userEvent.click(screen.getByRole('button', { name: /registrar/i }))
    await waitFor(() => expect(createActivity).toHaveBeenCalledWith('org-1', expect.objectContaining({
      result: 'Sem resposta', contact_id: 'contact-1',
    })))
  })
})
