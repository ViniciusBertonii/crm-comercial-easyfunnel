// tests/unit/invite-member-form.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { InviteMemberForm } from '@/components/settings/invite-member-form'

const inviteMember = vi.fn()
vi.mock('@/server/invitations.actions', () => ({
  inviteMember: (...args: unknown[]) => inviteMember(...args),
}))

describe('InviteMemberForm', () => {
  it('envia o e-mail e o papel selecionado', async () => {
    inviteMember.mockResolvedValue({ ok: true, data: { id: 'invitation-1' } })
    render(<InviteMemberForm organizationId="org-1" />)

    await userEvent.type(screen.getByLabelText('E-mail'), 'novo@empresa.com')
    await userEvent.selectOptions(screen.getByLabelText('Função'), 'sdr')
    await userEvent.click(screen.getByRole('button', { name: /convidar/i }))

    expect(inviteMember).toHaveBeenCalledWith('org-1', 'novo@empresa.com', 'sdr')
    expect(await screen.findByText(/convite enviado/i)).toBeInTheDocument()
  })
})
