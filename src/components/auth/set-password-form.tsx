'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useLinkSession } from '@/components/auth/use-link-session'
import { PASSWORD_RULES, describePasswordUpdateError, validatePassword } from '@/lib/auth/password'
import { safeRedirect } from '@/lib/auth/safe-redirect'

export function SetPasswordForm() {
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()
  const session = useLinkSession()

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')

    const invalid = validatePassword(password)
    if (invalid) {
      setError(invalid)
      return
    }
    if (password !== confirmation) {
      setError('As duas senhas não são iguais.')
      return
    }

    setIsSubmitting(true)
    const supabase = createClient()
    const { error: updateError } = await supabase.auth.updateUser({ password })
    setIsSubmitting(false)

    if (updateError) {
      setError(describePasswordUpdateError(updateError))
      return
    }

    router.push(safeRedirect(searchParams.get('next')))
  }

  if (session.status === 'checking') {
    return <p className="text-sm text-gray-500">Validando seu link...</p>
  }

  if (session.status === 'link-error' || session.status === 'anonymous') {
    const message = session.status === 'link-error'
      ? session.message
      : 'Este link não é mais válido ou já foi usado.'
    return (
      <div className="flex w-full max-w-sm flex-col gap-3 text-center">
        <p className="text-sm text-danger-600">{message}</p>
        <a href="/recuperar-senha" className="text-sm font-medium text-accent">Pedir um novo link</a>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full max-w-sm flex-col gap-3">
      <ul className="rounded-md bg-gray-25 p-3 text-xs text-gray-500">
        {PASSWORD_RULES.map((rule) => <li key={rule}>• {rule}</li>)}
      </ul>

      <label htmlFor="password" className="text-xs text-gray-500">Nova senha</label>
      <input id="password" type="password" required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-md border border-gray-200 px-3 py-2 text-sm" />

      <label htmlFor="password-confirmation" className="text-xs text-gray-500">Repita a nova senha</label>
      <input id="password-confirmation" type="password" required autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} className="rounded-md border border-gray-200 px-3 py-2 text-sm" />

      {error && <p className="text-xs text-danger-600">{error}</p>}

      <button type="submit" disabled={isSubmitting} className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
        {isSubmitting ? 'Salvando...' : 'Salvar senha'}
      </button>
    </form>
  )
}
