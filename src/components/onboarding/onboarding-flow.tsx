'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createOrganization } from '@/server/organizations.actions'
import { createDefaultPipeline } from '@/server/pipelines.actions'
import { inviteMember } from '@/server/invitations.actions'
import type { MembershipRole } from '@/server/invitations'

type Step = 'organization' | 'pipeline' | 'team'

export function OnboardingFlow() {
  const [step, setStep] = useState<Step>('organization')
  const [organizationId, setOrganizationId] = useState<string | null>(null)
  const [organizationName, setOrganizationName] = useState('')
  const [pipelineName, setPipelineName] = useState('Vendas')
  const [inviteEmail, setInviteEmail] = useState('')
  const [error, setError] = useState('')
  const [isPending, startTransition] = useTransition()
  const router = useRouter()

  function handleCreateOrganization(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    startTransition(async () => {
      const result = await createOrganization(organizationName)
      if (!result.ok) {
        setError(result.message)
        return
      }
      setOrganizationId(result.data.id)
      setStep('pipeline')
    })
  }

  function handleCreatePipeline(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    startTransition(async () => {
      const result = await createDefaultPipeline(organizationId!, pipelineName)
      if (!result.ok) {
        setError(result.message)
        return
      }
      setStep('team')
    })
  }

  function handleInvite(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    startTransition(async () => {
      if (inviteEmail) {
        const result = await inviteMember(organizationId!, inviteEmail, 'vendedor' satisfies MembershipRole)
        if (!result.ok) {
          setError(result.message)
          return
        }
      }
      router.push('/')
    })
  }

  function handleSkipToHome() {
    router.push('/')
  }

  if (step === 'organization') {
    return (
      <form onSubmit={handleCreateOrganization} className="flex w-full max-w-sm flex-col gap-3">
        <h1 className="text-lg font-semibold text-gray-900">Como se chama sua empresa?</h1>
        <input required value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} placeholder="Nome da empresa" className="rounded-md border border-gray-200 px-3 py-2 text-sm" />
        {error && <p className="text-xs text-danger-600">{error}</p>}
        <button type="submit" disabled={isPending} className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
          {isPending ? 'Criando...' : 'Continuar'}
        </button>
      </form>
    )
  }

  if (step === 'pipeline') {
    return (
      <form onSubmit={handleCreatePipeline} className="flex w-full max-w-sm flex-col gap-3">
        <h1 className="text-lg font-semibold text-gray-900">Crie seu primeiro pipeline</h1>
        <p className="text-sm text-gray-500">Já preparamos as etapas padrão de vendas — você pode ajustar depois.</p>
        <input required value={pipelineName} onChange={(e) => setPipelineName(e.target.value)} className="rounded-md border border-gray-200 px-3 py-2 text-sm" />
        {error && <p className="text-xs text-danger-600">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={handleSkipToHome} className="rounded-md px-3 py-2 text-sm text-gray-500">Pular por enquanto</button>
          <button type="submit" disabled={isPending} className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
            {isPending ? 'Criando...' : 'Continuar'}
          </button>
        </div>
      </form>
    )
  }

  return (
    <form onSubmit={handleInvite} className="flex w-full max-w-sm flex-col gap-3">
      <h1 className="text-lg font-semibold text-gray-900">Convide seu time (opcional)</h1>
      <input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="E-mail do colega" className="rounded-md border border-gray-200 px-3 py-2 text-sm" />
      {error && <p className="text-xs text-danger-600">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={handleSkipToHome} className="rounded-md px-3 py-2 text-sm text-gray-500">Pular por enquanto</button>
        <button type="submit" disabled={isPending} className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
          {isPending ? 'Enviando...' : 'Convidar e ir para o CRM'}
        </button>
      </div>
    </form>
  )
}
