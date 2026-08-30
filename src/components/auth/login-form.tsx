'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

function safeRedirect(value: string | null): string {
  if (!value) return '/'
  // Navegadores removem tab/CR/LF antes de resolver a URL, então "/\t/evil.com"
  // vira "//evil.com" (protocol-relative) depois da normalização — precisa
  // ser removido antes da checagem, não depois.
  const normalized = value.replace(/[\t\n\r]/g, '')
  if (!/^\/(?!\/|\\)/.test(normalized)) return '/'
  return normalized
}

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
      <button type="button" onClick={handleGoogleSignIn} className="rounded-md border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
        Continuar com Google
      </button>

      <div className="text-center text-xs text-gray-400">ou</div>

      <label htmlFor="email" className="text-xs text-gray-500">E-mail</label>
      <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-md border border-gray-200 px-3 py-2 text-sm" />

      <label htmlFor="password" className="text-xs text-gray-500">Senha</label>
      <input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-md border border-gray-200 px-3 py-2 text-sm" />

      {error && <p className="text-xs text-danger-600">{error}</p>}

      <button type="submit" disabled={isSubmitting} className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
        {isSubmitting ? 'Entrando...' : 'Entrar'}
      </button>
    </form>
  )
}
