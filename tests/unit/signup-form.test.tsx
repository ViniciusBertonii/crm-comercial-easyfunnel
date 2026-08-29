import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SignupForm } from '@/components/auth/signup-form'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const signUp = vi.fn()
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { signUp, signInWithOAuth: vi.fn() } }),
}))

describe('SignupForm', () => {
  it('rejeita senhas com menos de 8 caracteres', async () => {
    render(<SignupForm />)
    await userEvent.type(screen.getByLabelText('Nome completo'), 'Ana Souza')
    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@empresa.com')
    await userEvent.type(screen.getByLabelText('Senha'), '123')
    await userEvent.click(screen.getByRole('button', { name: /criar conta/i }))

    expect(screen.getByText(/pelo menos 8 caracteres/i)).toBeInTheDocument()
    expect(signUp).not.toHaveBeenCalled()
  })

  it('cria a conta e redireciona para o onboarding', async () => {
    signUp.mockResolvedValue({ error: null })
    render(<SignupForm />)
    await userEvent.type(screen.getByLabelText('Nome completo'), 'Ana Souza')
    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@empresa.com')
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-forte-123')
    await userEvent.click(screen.getByRole('button', { name: /criar conta/i }))

    expect(signUp).toHaveBeenCalledWith({
      email: 'ana@empresa.com',
      password: 'senha-forte-123',
      options: { data: { full_name: 'Ana Souza' } },
    })
    expect(push).toHaveBeenCalledWith('/onboarding')
  })
})
