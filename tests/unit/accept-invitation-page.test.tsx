// tests/unit/accept-invitation-page.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import AcceptInvitationPage from '@/app/invite/[token]/page'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useParams: () => ({ token: 'abc-token' }),
  useRouter: () => ({ push }),
}))

const getUser = vi.fn()
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { getUser } }),
}))

const acceptInvitation = vi.fn()
vi.mock('@/server/invitations.actions', () => ({
  acceptInvitation: (token: string) => acceptInvitation(token),
}))

describe('AcceptInvitationPage', () => {
  it('pede login quando nao ha sessao', async () => {
    getUser.mockResolvedValue({ data: { user: null } })
    render(<AcceptInvitationPage />)
    expect(await screen.findByText(/faça login/i)).toBeInTheDocument()
  })

  it('aceita o convite e redireciona quando ha sessao', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } })
    acceptInvitation.mockResolvedValue({ ok: true, data: { organization_id: 'org-1', role: 'vendedor' } })
    render(<AcceptInvitationPage />)
    await waitFor(() => expect(acceptInvitation).toHaveBeenCalledWith('abc-token'))
    expect(await screen.findByText(/convite aceito/i)).toBeInTheDocument()
  })
})
