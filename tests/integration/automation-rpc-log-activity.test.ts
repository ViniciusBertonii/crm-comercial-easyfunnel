import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('automation_log_activity', () => {
  it('cria a atividade vinculada ao negócio com resultado e observações', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-log-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-log-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'LOG A', org_slug: `log-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, title: 'D', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id,
    }).select().single()

    const { data: activity, error } = await admin.rpc('automation_log_activity', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'deal', p_record_id: deal!.id,
      p_activity_type: 'note', p_result: 'Automação executada', p_observations: 'Onboarding iniciado',
    })
    expect(error).toBeNull()
    expect(activity.deal_id).toBe(deal!.id)
    expect(activity.result).toBe('Automação executada')
  })

  it('rejeita quando o negócio não pertence à organização informada', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-log-b1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`rpc-log-b1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`rpc-log-b2-${suffix}@teste.local`, 'senha-teste-123')
    const client2 = await signIn(`rpc-log-b2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org1 } = await client1.rpc('create_organization', { org_name: 'LOG B1', org_slug: `log-b1-${suffix}` })
    const { data: org2 } = await client2.rpc('create_organization', { org_name: 'LOG B2', org_slug: `log-b2-${suffix}` })
    const { data: pipeline } = await client1.from('pipelines').insert({ organization_id: (org1 as { id: string }).id, name: 'P' }).select().single()
    const { data: stage } = await client1.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()
    const { data: contact } = await client1.from('contacts').insert({ organization_id: (org1 as { id: string }).id, name: 'C' }).select().single()
    const { data: deal } = await client1.from('deals').insert({
      organization_id: (org1 as { id: string }).id, title: 'D', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id,
    }).select().single()

    const { error } = await admin.rpc('automation_log_activity', {
      p_organization_id: (org2 as { id: string }).id, p_automation_id: crypto.randomUUID(), p_record_type: 'deal', p_record_id: deal!.id,
      p_activity_type: 'note',
    })
    expect(error).not.toBeNull()
  })

  it('rejeita quando um usuário autenticado (não service_role) tenta chamar automation_log_activity diretamente', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-log-c-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-log-c-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'LOG C', org_slug: `log-c-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, title: 'D', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id,
    }).select().single()

    const { error } = await client.rpc('automation_log_activity', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'deal', p_record_id: deal!.id,
      p_activity_type: 'note',
    })
    expect(error).not.toBeNull()
  })
})
