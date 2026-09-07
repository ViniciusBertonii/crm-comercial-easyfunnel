import { describe, it, expect } from 'vitest'
import { adminClient, takeIdentity } from '../helpers/supabase'

const admin = adminClient()

describe('extensão de activity_event_type para tarefas e atividades', () => {
  it('aceita task_created, task_completed e activity_logged em activity_log', async () => {
    const suffix = Date.now()
    const { client } = await takeIdentity()
    const { data: org, error: orgError } = await client.rpc('create_organization', {
      org_name: 'Evt Task Org', org_slug: `evt-task-org-${suffix}`,
    })
    if (orgError) throw orgError
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'Lead Evt' }).select().single()

    // activity_log só aceita escrita de triggers security definer — o client admin (service role)
    // contorna a RLS de propósito, só para confirmar que o Postgres aceita os novos valores do enum.
    // Os triggers de verdade que gravam esses eventos são testados nas Tasks 6 e 7.
    for (const eventType of ['task_created', 'task_completed', 'activity_logged']) {
      const { error } = await admin
        .from('activity_log')
        .insert({ organization_id: orgId, record_type: 'lead', record_id: lead!.id, event_type: eventType, payload: {} })
      expect(error).toBeNull()
    }
  })
})
