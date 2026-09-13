'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { safeRedirect } from '@/lib/auth/safe-redirect'

export function LoginForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)

    const supabase = createClient()
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })
    setIsSubmitting(false)

    if (signInError) {
      setError('E-mail ou senha incorretos.')
      return
    }

    router.push(safeRedirect(searchParams.get('redirect')))
  }

  async function handleGoogleSignIn() {
    const supabase = createClient()
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}${safeRedirect(searchParams.get('redirect'))}` },
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full max-w-sm flex-col gap-3">
      <button type="button" onClick={handleGoogleSignIn} className="rounded-md border border-linha px-3 py-2 text-sm font-medium text-texto hover:bg-superficie-2">
        Continuar com Google
      </button>

      <div className="text-center text-xs text-texto-suave">ou</div>

      <label htmlFor="email" className="text-xs text-texto-suave">E-mail</label>
      <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-md border border-linha px-3 py-2 text-sm" />

      <div className="flex items-baseline justify-between">
        <label htmlFor="password" className="text-xs text-texto-suave">Senha</label>
        <a href="/recuperar-senha" className="text-xs text-texto-suave hover:text-texto">Esqueci minha senha</a>
      </div>
      <input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-md border border-linha px-3 py-2 text-sm" />

      {error && <p className="text-xs text-alerta">{error}</p>}

      <button type="submit" disabled={isSubmitting} className="rounded-md bg-destaque px-3 py-2 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50">
        {isSubmitting ? 'Entrando...' : 'Entrar'}
      </button>
    </form>
  )
}
