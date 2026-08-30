'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { acceptInvitation } from '@/server/invitations.actions'

type Status = 'checking' | 'needs-login' | 'accepting' | 'accepted' | 'error'

export default function AcceptInvitationPage() {
  const { token } = useParams<{ token: string }>()
  const router = useRouter()
  const [status, setStatus] = useState<Status>('checking')
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    async function run() {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()

      if (!user) {
        setStatus('needs-login')
        return
      }

      setStatus('accepting')
      try {
        await acceptInvitation(token)
        setStatus('accepted')
        setTimeout(() => router.push('/'), 1500)
      } catch (error) {
        setStatus('error')
        setErrorMessage(error instanceof Error ? error.message : 'Erro desconhecido.')
      }
    }

    run()
  }, [token, router])

  if (status === 'needs-login') {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 text-center">
        <p className="text-sm text-gray-700">Faça login com o e-mail que recebeu o convite para continuar.</p>
        <a href={`/login?redirect=/invite/${token}`} className="text-sm font-medium text-accent">Ir para o login</a>
      </div>
    )
  }

  if (status === 'error') {
    return <div className="flex h-screen items-center justify-center text-sm text-danger-600">{errorMessage}</div>
  }

  if (status === 'accepted') {
    return <div className="flex h-screen items-center justify-center text-sm text-success-600">Convite aceito! Redirecionando...</div>
  }

  return <div className="flex h-screen items-center justify-center text-sm text-gray-500">Verificando convite...</div>
}
