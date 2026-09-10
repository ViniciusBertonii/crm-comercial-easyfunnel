import { describe, it, expect, beforeAll } from 'vitest'
import { createEnrollmentWithClient } from '@/server/automation-enrollments'
import { criarCenarioDeAutomacao } from '../helpers/automation-scenario'

describe('createEnrollmentWithClient', () => {
  let org: Awaited<ReturnType<typeof criarCenarioDeAutomacao>>
  beforeAll(async () => { org = await criarCenarioDeAutomacao() })

  it('cria a inscrição na primeira vez', async () => {
    const r = await createEnrollmentWithClient(org.supabase, {
      organizationId: org.organizationId, automationId: org.automationId,
      recordType: 'deal', recordId: org.dealId,
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    })
    expect(r.created).toBe(true)
    expect(r.enrollmentId).toBeTruthy()
  })

  it('não duplica quando o mesmo registro já está dentro', async () => {
    const params = {
      organizationId: org.organizationId, automationId: org.automationId,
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
