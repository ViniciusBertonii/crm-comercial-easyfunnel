import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LeadDetailClient } from '@/app/(app)/leads/[id]/lead-detail-client'

const convertLeadToContact = vi.fn()
const updateLead = vi.fn()
vi.mock('@/server/leads.actions', () => ({
  convertLeadToContact: (...args: unknown[]) => convertLeadToContact(...args),
  updateLead: (...args: unknown[]) => updateLead(...args),
}))
vi.mock('@/server/notes.actions', () => ({
  createNote: vi.fn().mockResolvedValue({ ok: true, data: {} }),
  deleteNote: vi.fn(), togglePinNote: vi.fn(),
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
  lead: {
    id: 'lead-1', name: 'Pedro Alves', email: 'pedro@acme.com', phone: '11999990000',
    company: null, status: 'novo', temperature: 'morno', converted_contact_id: null, tags: [],
  },
  availableTags: [],
  availableCompanies: [{ id: 'co-1', name: 'Acme Ltda' }],
  activityLog: [],
  notes: [],
  customFieldDefinitions: [],
  customFieldValues: [],
  openTasks: [],
  owners: [{ id: 'user-1', name: 'Ana' }],
}

describe('LeadDetailClient', () => {
  it('mostra o nome e os dados do lead', () => {
    render(<LeadDetailClient {...baseProps} />)
    expect(screen.getByText('Pedro Alves')).toBeInTheDocument()
  })

  it('converter em contato chama convertLeadToContact e redireciona', async () => {
    convertLeadToContact.mockResolvedValue({ ok: true, data: { id: 'contact-1' } })
    render(<LeadDetailClient {...baseProps} />)

    await userEvent.click(screen.getByRole('button', { name: /converter em contato/i }))
    await userEvent.click(screen.getByRole('button', { name: /confirmar conversão/i }))

    await waitFor(() => expect(convertLeadToContact).toHaveBeenCalledWith('lead-1'))
  })

  it('lead já convertido não mostra o botão de converter', () => {
    render(<LeadDetailClient {...baseProps} lead={{ ...baseProps.lead, converted_contact_id: 'contact-1' }} />)
    expect(screen.queryByRole('button', { name: /converter em contato/i })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /ver contato convertido/i })).toBeInTheDocument()
  })

  it('editar o nome chama updateLead', async () => {
    updateLead.mockResolvedValue({ ok: true, data: {} })
    render(<LeadDetailClient {...baseProps} />)

    await userEvent.click(screen.getByRole('button', { name: /^editar$/i }))
    const nameInput = screen.getByLabelText('Nome')
    await userEvent.clear(nameInput)
    await userEvent.type(nameInput, 'Pedro Alves Jr.')
    await userEvent.click(screen.getByRole('button', { name: /salvar/i }))

    await waitFor(() => expect(updateLead).toHaveBeenCalledWith('lead-1', expect.objectContaining({ name: 'Pedro Alves Jr.' })))
  })

  it('escolher uma empresa no formulário de edição envia company_id para updateLead', async () => {
    updateLead.mockResolvedValue({ ok: true, data: {} })
    render(<LeadDetailClient {...baseProps} />)

    await userEvent.click(screen.getByRole('button', { name: /^editar$/i }))
    await userEvent.click(screen.getByRole('button', { name: /selecionar empresa/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Acme Ltda' }))
    await userEvent.click(screen.getByRole('button', { name: /^salvar$/i }))

    await waitFor(() => expect(updateLead).toHaveBeenCalledWith('lead-1', expect.objectContaining({ company_id: 'co-1' })))
  })

  it('clicar em "Ligar" abre o formulário de tarefa com tipo Ligação pré-selecionado', async () => {
    render(<LeadDetailClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /^ligar$/i }))
    expect(screen.getByLabelText('Tipo')).toHaveValue('call')
  })

  it('criar uma tarefa pelo botão "Agendar" chama createTask vinculada ao lead', async () => {
    createTask.mockResolvedValue({ ok: true, data: {} })
    render(<LeadDetailClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /^agendar$/i }))
    await userEvent.type(screen.getByLabelText('Título'), 'Reunião de apresentação')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))
    await waitFor(() => expect(createTask).toHaveBeenCalledWith('org-1', expect.objectContaining({
      title: 'Reunião de apresentação', type: 'meeting', lead_id: 'lead-1',
    })))
  })

  it('registrar uma atividade chama createActivity vinculada ao lead', async () => {
    createActivity.mockResolvedValue({ ok: true, data: {} })
    render(<LeadDetailClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: '+ Atividade' }))
    await userEvent.type(screen.getByLabelText('Resultado'), 'Sem resposta')
    await userEvent.click(screen.getByRole('button', { name: /registrar/i }))
    await waitFor(() => expect(createActivity).toHaveBeenCalledWith('org-1', expect.objectContaining({
      result: 'Sem resposta', lead_id: 'lead-1',
    })))
  })

  it('trocar de "Ligar" para "Agendar" sem salvar não deixa o tipo obsoleto no formulário', async () => {
    // Regressão da mesma classe de bug corrigida nas Tasks 14 e 16: sem `key` no
    // <TaskFormDialog>, o `useState` interno só inicializa na primeira montagem, então o
    // formulário continuaria mostrando "call" (de "Ligar") mesmo depois de abrir via "Agendar".
    render(<LeadDetailClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /^ligar$/i }))
    expect(screen.getByLabelText('Tipo')).toHaveValue('call')
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await userEvent.click(screen.getByRole('button', { name: /^agendar$/i }))
    expect(screen.getByLabelText('Tipo')).toHaveValue('meeting')
  })
})
