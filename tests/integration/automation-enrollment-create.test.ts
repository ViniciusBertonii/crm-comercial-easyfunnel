import { describe, it, expect, beforeAll } from 'vitest'
import { createEnrollmentWithClient } from '@/server/automation-enrollments'
import { criarCenarioDeAutomacao } from '../helpers/automation-scenario'
import { adminClient } from '../helpers/supabase'

const motor = adminClient()

describe('createEnrollmentWithClient', () => {
  let org: Awaited<ReturnType<typeof criarCenarioDeAutomacao>>
  // Automação DESATIVADA de propósito: aqui a função sob teste é a criação da
  // inscrição, e a inscrição precisa continuar viva entre as duas chamadas do
  // caso "já está inscrito". `automations-tick-route.test.ts` roda em paralelo
  // e dispara um tick GLOBAL no relógio real, que concluiria a inscrição e
  // faria a segunda criação passar (o índice único é parcial, só vale para
  // `active`/`waiting`). O claim filtra `a.is_active`, então uma automação
  // desligada põe as inscrições daqui fora do alcance dele.
  let automationId: string
  beforeAll(async () => {
    org = await criarCenarioDeAutomacao()
    automationId = await org.criarAutomacao([
      { id: 's1', order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: org.tagId } },
    ])
    const { error } = await motor.from('automations').update({ is_active: false }).eq('id', automationId)
    if (error) throw error
  })

  it('cria a inscrição na primeira vez', async () => {
    const r = await createEnrollmentWithClient(org.supabase, {
      organizationId: org.organizationId, automationId,
      recordType: 'deal', recordId: org.dealId,
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    })
    expect(r.created).toBe(true)
    expect(r.enrollmentId).toBeTruthy()
  })

  it('não duplica quando o mesmo registro já está dentro', async () => {
    const params = {
      organizationId: org.organizationId, automationId,
      recordType: 'deal' as const, recordId: org.outroDealId,
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    }
    const primeira = await createEnrollmentWithClient(org.supabase, params)
    const segunda = await createEnrollmentWithClient(org.supabase, { ...params, rootEventId: crypto.randomUUID() })
    expect(primeira.created).toBe(true)
    expect(segunda.created).toBe(false)
    expect(segunda.reason).toContain('já está inscrito')
  })
})
