'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export function SignupForm() {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const router = useRouter()

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')

    if (password.length < 8) {
      setError('A senha precisa ter pelo menos 8 caracteres.')
      return
    }

    setIsSubmitting(true)
    const supabase = createClient()
    const { error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    })
    setIsSubmitting(false)

    if (signUpError) {
      setError('Não foi possível criar sua conta. Verifique os dados e tente novamente.')
      return
    }

    router.push('/onboarding')
  }

  async function handleGoogleSignIn() {
    const supabase = createClient()
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/onboarding` },
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full max-w-sm flex-col gap-3">
      <button
        type="button"
        onClick={handleGoogleSignIn}
        className="rounded-md border border-linha px-3 py-2 text-sm font-medium text-texto hover:bg-superficie-2"
      >
        Continuar com Google
      </button>

      <div className="text-center text-xs text-texto-suave">ou</div>

      <label htmlFor="full-name" className="text-xs text-texto-suave">Nome completo</label>
      <input id="full-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="rounded-md border border-linha px-3 py-2 text-sm" />

      <label htmlFor="email" className="text-xs text-texto-suave">E-mail</label>
      <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-md border border-linha px-3 py-2 text-sm" />

      <label htmlFor="password" className="text-xs text-texto-suave">Senha</label>
      <input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-md border border-linha px-3 py-2 text-sm" />

      {error && <p className="text-xs text-alerta">{error}</p>}

      <button type="submit" disabled={isSubmitting} className="rounded-md bg-destaque px-3 py-2 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50">
        {isSubmitting ? 'Criando conta...' : 'Criar conta'}
      </button>
    </form>
  )
}
