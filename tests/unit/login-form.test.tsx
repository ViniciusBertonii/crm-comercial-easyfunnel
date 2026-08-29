import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LoginForm } from '@/components/auth/login-form'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams('redirect=/tasks'),
}))

const signInWithPassword = vi.fn()
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { signInWithPassword, signInWithOAuth: vi.fn() } }),
}))

describe('LoginForm', () => {
  it('mostra erro para credenciais invalidas', async () => {
    signInWithPassword.mockResolvedValue({ error: { message: 'invalid' } })
    render(<LoginForm />)
    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@empresa.com')
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-errada')
    await userEvent.click(screen.getByRole('button', { name: /entrar/i }))

    expect(await screen.findByText(/e-mail ou senha incorretos/i)).toBeInTheDocument()
  })

  it('redireciona para o parametro redirect apos login', async () => {
    signInWithPassword.mockResolvedValue({ error: null })
    render(<LoginForm />)
    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@empresa.com')
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-certa-123')
    await userEvent.click(screen.getByRole('button', { name: /entrar/i }))

    expect(push).toHaveBeenCalledWith('/tasks')
  })
})
