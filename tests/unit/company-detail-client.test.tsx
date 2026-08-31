// tests/unit/company-detail-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CompanyDetailClient } from '@/app/(app)/companies/[id]/company-detail-client'

const updateCompany = vi.fn()
vi.mock('@/server/companies.actions', () => ({
  updateCompany: (...args: unknown[]) => updateCompany(...args),
}))

vi.mock('@/server/notes.actions', () => ({
  createNote: vi.fn().mockResolvedValue({ ok: true, data: {} }), deleteNote: vi.fn(), togglePinNote: vi.fn(),
}))
vi.mock('@/server/custom-fields.actions', () => ({
  upsertCustomFieldValue: vi.fn(), createCustomFieldDefinition: vi.fn(), deleteCustomFieldValue: vi.fn(),
}))
vi.mock('@/server/tags.actions', () => ({ createTag: vi.fn(), attachTag: vi.fn(), detachTag: vi.fn() }))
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
  company: { id: 'co1', name: 'Acme Ltda', domain: 'acme.com', tags: [] },
  contacts: [{ id: 'c1', name: 'João Lima', email: 'joao@teste.local' }],
  deals: [],
  availableTags: [],
  activityLog: [],
  notes: [],
  customFieldDefinitions: [],
  customFieldValues: [],
  openTasks: [],
  owners: [{ id: 'user-1', name: 'Ana' }],
}

describe('CompanyDetailClient', () => {
  it('mostra o nome da empresa e os contatos vinculados', () => {
    render(<CompanyDetailClient {...baseProps} />)
    expect(screen.getByText('Acme Ltda')).toBeInTheDocument()
    expect(screen.getByText('João Lima')).toBeInTheDocument()
  })

  it('sem contatos vinculados, mostra empty state', () => {
    render(<CompanyDetailClient {...baseProps} contacts={[]} />)
    expect(screen.getByText(/nenhum contato vinculado ainda/i)).toBeInTheDocument()
  })

  it('editar nome e dominio chama updateCompany', async () => {
    updateCompany.mockResolvedValue({ ok: true, data: {} })
    render(<CompanyDetailClient {...baseProps} />)

    await userEvent.click(screen.getByRole('button', { name: /^editar$/i }))
    const nameInput = screen.getByLabelText('Nome')
    await userEvent.clear(nameInput)
    await userEvent.type(nameInput, 'Acme S.A.')
    await userEvent.click(screen.getByRole('button', { name: /^salvar$/i }))

    await waitFor(() => expect(updateCompany).toHaveBeenCalledWith(
      'co1', expect.objectContaining({ name: 'Acme S.A.', domain: 'acme.com' })
    ))
  })

  it('falha ao salvar a edicao mostra mensagem de erro e mantem o formulario aberto', async () => {
    updateCompany.mockResolvedValue({ ok: false, message: 'Erro de teste' })
    render(<CompanyDetailClient {...baseProps} />)

    await userEvent.click(screen.getByRole('button', { name: /^editar$/i }))
    await userEvent.click(screen.getByRole('button', { name: /^salvar$/i }))

    expect(await screen.findByText('Erro de teste')).toBeInTheDocument()
    expect(screen.getByLabelText('Nome')).toBeInTheDocument()
  })

  it('mostra os negócios vinculados', () => {
    render(<CompanyDetailClient {...baseProps} deals={[{ id: 'deal-1', title: 'Negócio Acme', stage_name: 'Novo Lead' }]} />)
    expect(screen.getByText('Negócio Acme')).toBeInTheDocument()
  })

  it('criar uma tarefa pelo painel chama createTask vinculada à empresa', async () => {
    createTask.mockResolvedValue({ ok: true, data: {} })
    render(<CompanyDetailClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: '+ Tarefa' }))
    await userEvent.type(screen.getByLabelText('Título'), 'Follow-up comercial')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))
    await waitFor(() => expect(createTask).toHaveBeenCalledWith('org-1', expect.objectContaining({
      title: 'Follow-up comercial', company_id: 'co1',
    })))
  })

  it('editar uma tarefa existente e cancelar, depois criar uma nova, não deixa o formulário com dados obsoletos', async () => {
    // Regressão da mesma classe de bug corrigida nas Tasks 14, 16 e 18: sem `key` no
    // <TaskFormDialog>, o `useState` interno só inicializa na primeira montagem, então o
    // formulário continuaria mostrando o título da tarefa editada mesmo depois de abrir "+ Tarefa".
    const openTasks = [{
      id: 'task-1', title: 'Tarefa antiga', type: 'call' as const, priority: 'medium' as const,
      owner_id: null, due_date: null, due_time: null,
    }]
    render(<CompanyDetailClient {...baseProps} openTasks={openTasks} />)

    await userEvent.click(screen.getByText(/tarefa antiga/i))
    expect(screen.getByLabelText('Título')).toHaveValue('Tarefa antiga')
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))

    await userEvent.click(screen.getByRole('button', { name: '+ Tarefa' }))
    expect(screen.getByLabelText('Título')).toHaveValue('')
  })
})
