import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TeamsClient } from '@/components/settings/teams/teams-client'

const createTeam = vi.fn()
const renameTeam = vi.fn()
const deleteTeam = vi.fn()
const addTeamMember = vi.fn()
const removeTeamMember = vi.fn()

vi.mock('@/server/teams.actions', () => ({
  createTeam: (...args: unknown[]) => createTeam(...args),
  renameTeam: (...args: unknown[]) => renameTeam(...args),
  deleteTeam: (...args: unknown[]) => deleteTeam(...args),
  addTeamMember: (...args: unknown[]) => addTeamMember(...args),
  removeTeamMember: (...args: unknown[]) => removeTeamMember(...args),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const TEAMS = [
  { id: 't1', name: 'Closers', members: [{ userId: 'u1', name: 'Ana', email: 'a@x.com' }] },
  { id: 't2', name: 'SDRs', members: [] },
]
const ORG_MEMBERS = [
  { userId: 'u1', name: 'Ana', email: 'a@x.com' },
  { userId: 'u2', name: 'Bia', email: 'b@x.com' },
]

function renderClient() {
  return render(<TeamsClient organizationId="o1" teams={TEAMS} orgMembers={ORG_MEMBERS} />)
}

describe('TeamsClient', () => {
  beforeEach(() => {
    createTeam.mockReset()
    renameTeam.mockReset()
    deleteTeam.mockReset()
    addTeamMember.mockReset()
    removeTeamMember.mockReset()
  })

  it('lista as equipes com a contagem de membros', () => {
    renderClient()
    expect(screen.getByText('Closers')).toBeInTheDocument()
    expect(screen.getByText('1 membro')).toBeInTheDocument()
    expect(screen.getByText('SDRs')).toBeInTheDocument()
    expect(screen.getByText('0 membros')).toBeInTheDocument()
  })

  it('clicar em "Nova equipe" abre o dialog', async () => {
    renderClient()
    await userEvent.click(screen.getByRole('button', { name: /nova equipe/i }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('submeter o dialog chama createTeam', async () => {
    createTeam.mockResolvedValue({ ok: true, data: { id: 't3', name: 'Parcerias' } })
    renderClient()
    await userEvent.click(screen.getByRole('button', { name: /nova equipe/i }))
    await userEvent.type(screen.getByLabelText(/nome da equipe/i), 'Parcerias')
    await userEvent.click(screen.getByRole('button', { name: /criar equipe/i }))
    await waitFor(() => expect(createTeam).toHaveBeenCalledWith('o1', 'Parcerias'))
  })

  it('mostra a mensagem de erro quando createTeam retorna { ok: false }', async () => {
    createTeam.mockResolvedValue({ ok: false, message: 'Já existe uma equipe com esse nome.' })
    renderClient()
    await userEvent.click(screen.getByRole('button', { name: /nova equipe/i }))
    await userEvent.type(screen.getByLabelText(/nome da equipe/i), 'Closers')
    await userEvent.click(screen.getByRole('button', { name: /criar equipe/i }))
    expect(await screen.findByText('Já existe uma equipe com esse nome.')).toBeInTheDocument()
  })

  it('gerenciar membros mostra o painel e adicionar chama addTeamMember', async () => {
    addTeamMember.mockResolvedValue({ ok: true, data: null })
    renderClient()
    const sdrsCard = screen.getByText('SDRs').closest('div.rounded-lg')!
    await userEvent.click(within(sdrsCard).getByRole('button', { name: /gerenciar membros/i }))
    await userEvent.selectOptions(within(sdrsCard).getByRole('combobox'), 'u2')
    await userEvent.click(within(sdrsCard).getByRole('button', { name: /^adicionar$/i }))
    await waitFor(() => expect(addTeamMember).toHaveBeenCalledWith('t2', 'u2'))
  })

  it('excluir uma equipe pede confirmação antes de chamar deleteTeam', async () => {
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false)
    renderClient()
    const closersCard = screen.getByText('Closers').closest('div.rounded-lg')!
    await userEvent.click(within(closersCard).getByRole('button', { name: /^excluir$/i }))
    expect(window.confirm).toHaveBeenCalled()
    expect(deleteTeam).not.toHaveBeenCalled()
  })
})
