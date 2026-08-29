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
        className="rounded-md border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
      >
        Continuar com Google
      </button>

      <div className="text-center text-xs text-gray-400">ou</div>

      <label htmlFor="full-name" className="text-xs text-gray-500">Nome completo</label>
      <input id="full-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="rounded-md border border-gray-200 px-3 py-2 text-sm" />

      <label htmlFor="email" className="text-xs text-gray-500">E-mail</label>
      <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-md border border-gray-200 px-3 py-2 text-sm" />

      <label htmlFor="password" className="text-xs text-gray-500">Senha</label>
      <input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-md border border-gray-200 px-3 py-2 text-sm" />

      {error && <p className="text-xs text-danger-600">{error}</p>}

      <button type="submit" disabled={isSubmitting} className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
        {isSubmitting ? 'Criando conta...' : 'Criar conta'}
      </button>
    </form>
  )
}
