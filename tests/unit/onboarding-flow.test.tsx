// tests/unit/onboarding-flow.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { OnboardingFlow } from '@/components/onboarding/onboarding-flow'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const createOrganization = vi.fn()
vi.mock('@/server/organizations.actions', () => ({
  createOrganization: (...args: unknown[]) => createOrganization(...args),
}))

const createDefaultPipeline = vi.fn()
vi.mock('@/server/pipelines.actions', () => ({
  createDefaultPipeline: (...args: unknown[]) => createDefaultPipeline(...args),
}))

vi.mock('@/server/invitations.actions', () => ({ inviteMember: vi.fn() }))

describe('OnboardingFlow', () => {
  it('percorre organizacao -> pipeline -> pula o convite e vai para a home', async () => {
    createOrganization.mockResolvedValue({ ok: true, data: { id: 'org-1', name: 'Steel Fit', slug: 'steel-fit' } })
    createDefaultPipeline.mockResolvedValue({ ok: true, data: { id: 'pipeline-1' } })

    render(<OnboardingFlow />)

    await userEvent.type(screen.getByPlaceholderText('Nome da empresa'), 'Steel Fit')
    await userEvent.click(screen.getByRole('button', { name: /continuar/i }))

    expect(await screen.findByText(/crie seu primeiro pipeline/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^continuar$/i }))

    expect(await screen.findByText(/convide seu time/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /pular por enquanto/i }))

    expect(push).toHaveBeenCalledWith('/')
  })
})
