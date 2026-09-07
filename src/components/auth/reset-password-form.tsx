'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export function ResetPasswordForm() {
  const [email, setEmail] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)

    const supabase = createClient()
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/definir-senha`,
    })
    setIsSubmitting(false)

    // Só erro de infraestrutura aparece. "E-mail não existe" nunca é revelado: isso
    // transformaria a tela num verificador de quem tem conta na plataforma.
    if (resetError && resetError.code === 'over_email_send_rate_limit') {
      setError('Muitos pedidos seguidos. Espere alguns minutos e tente de novo.')
      return
    }
    setSent(true)
  }

  if (sent) {
    return (
      <div className="flex w-full max-w-sm flex-col gap-3 text-center">
        <p className="text-sm text-gray-700">
          Se existir uma conta com <strong>{email}</strong>, o link para definir uma nova senha
          chega em instantes. Confira também a caixa de spam.
        </p>
        <a href="/login" className="text-sm font-medium text-accent">Voltar para o login</a>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full max-w-sm flex-col gap-3">
      <p className="text-xs text-gray-500">
        Informe o e-mail da sua conta e enviaremos um link para você definir uma nova senha.
      </p>

      <label htmlFor="email" className="text-xs text-gray-500">E-mail</label>
      <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-md border border-gray-200 px-3 py-2 text-sm" />

      {error && <p className="text-xs text-danger-600">{error}</p>}

      <button type="submit" disabled={isSubmitting} className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
        {isSubmitting ? 'Enviando...' : 'Enviar link'}
      </button>

      <a href="/login" className="text-center text-xs text-gray-500 hover:text-gray-700">Voltar para o login</a>
    </form>
  )
}
