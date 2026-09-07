'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { acceptInvitation } from '@/server/invitations.actions'
import { useLinkSession } from '@/components/auth/use-link-session'

type AcceptState =
  | { phase: 'pending' }
  | { phase: 'accepted' }
  | { phase: 'error'; message: string }

export default function AcceptInvitationPage() {
  const { token } = useParams<{ token: string }>()
  const router = useRouter()
  const session = useLinkSession()
  const [accept, setAccept] = useState<AcceptState>({ phase: 'pending' })

  useEffect(() => {
    if (session.status !== 'ready') return

    // Quem chegou pelo link do e-mail (`linkType` preenchido) foi convidado agora e não tem
    // senha própria: mandamos definir uma antes de entrar, senão nunca mais consegue voltar.
    const cameFromInviteLink = session.linkType !== null

    async function run() {
      const result = await acceptInvitation(token)
      if (!result.ok) {
        setAccept({ phase: 'error', message: result.message })
        return
      }
      setAccept({ phase: 'accepted' })
      setTimeout(() => router.push(cameFromInviteLink ? '/definir-senha?next=/' : '/'), 1500)
    }

    run()
  }, [session, token, router])

  if (session.status === 'anonymous') {
    return (
      <Centered>
        <p className="text-sm text-gray-700">Faça login com o e-mail que recebeu o convite para continuar.</p>
        <LoginLink token={token} />
      </Centered>
    )
  }

  const failure = session.status === 'link-error'
    ? session.message
    : accept.phase === 'error' ? accept.message : null

  if (failure) {
    return (
      <Centered>
        <p className="text-sm text-danger-600">{failure}</p>
        <LoginLink token={token} />
      </Centered>
    )
  }

  if (accept.phase === 'accepted') {
    return <Centered><p className="text-sm text-success-600">Convite aceito! Redirecionando...</p></Centered>
  }

  return <Centered><p className="text-sm text-gray-500">Verificando convite...</p></Centered>
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex h-screen flex-col items-center justify-center gap-3 text-center">{children}</div>
}

function LoginLink({ token }: { token: string }) {
  return <a href={`/login?redirect=/invite/${token}`} className="text-sm font-medium text-accent">Ir para o login</a>
}
