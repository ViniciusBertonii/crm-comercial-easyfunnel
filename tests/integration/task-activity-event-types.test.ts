import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

describe('extensão de activity_event_type para tarefas e atividades', () => {
  it('aceita task_created, task_completed e activity_logged em activity_log', async () => {
    const suffix = Date.now()
    await admin.auth.admin.createUser({ email: `evt-task-${suffix}@teste.local`, password: 'senha-teste-123', email_confirm: true })
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    await client.auth.signInWithPassword({ email: `evt-task-${suffix}@teste.local`, password: 'senha-teste-123' })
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
