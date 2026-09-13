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
        <p className="text-sm text-texto">
          Se existir uma conta com <strong>{email}</strong>, o link para definir uma nova senha
          chega em instantes. Confira também a caixa de spam.
        </p>
        <a href="/login" className="text-sm font-medium text-destaque">Voltar para o login</a>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full max-w-sm flex-col gap-3">
      <p className="text-xs text-texto-suave">
        Informe o e-mail da sua conta e enviaremos um link para você definir uma nova senha.
      </p>

      <label htmlFor="email" className="text-xs text-texto-suave">E-mail</label>
      <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-md border border-linha px-3 py-2 text-sm" />

      {error && <p className="text-xs text-alerta">{error}</p>}

      <button type="submit" disabled={isSubmitting} className="rounded-md bg-destaque px-3 py-2 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50">
        {isSubmitting ? 'Enviando...' : 'Enviar link'}
      </button>

      <a href="/login" className="text-center text-xs text-texto-suave hover:text-texto">Voltar para o login</a>
    </form>
  )
}
