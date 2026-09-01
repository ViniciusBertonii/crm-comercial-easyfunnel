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

describe('log_deal_activity — new_stage_type no payload de stage_changed', () => {
  it('grava new_stage_type = won ao mover para uma etapa de ganho', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`stp-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`stp-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'STP', org_slug: `stp-${suffix}` })
    const orgId = (org as { id: string }).id

    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'Vendas' }).select().single()
    const { data: stages } = await client.from('pipeline_stages').insert([
      { pipeline_id: pipeline!.id, name: 'Aberto', position: 0, stage_type: 'open' },
      { pipeline_id: pipeline!.id, name: 'Ganho', position: 1, stage_type: 'won' },
    ]).select()
    const openStage = stages!.find((s) => s.stage_type === 'open')!
    const wonStage = stages!.find((s) => s.stage_type === 'won')!

    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, title: 'D1', pipeline_id: pipeline!.id, stage_id: openStage.id, contact_id: contact!.id,
    }).select().single()

    await client.rpc('move_deal_to_stage', { p_deal_id: deal!.id, p_stage_id: wonStage.id })

    const { data: events } = await client
      .from('activity_log')
      .select('payload')
      .eq('record_id', deal!.id)
      .eq('event_type', 'stage_changed')
      .order('created_at', { ascending: false })
      .limit(1)
    expect(events![0].payload.new_stage_type).toBe('won')
  })
})
