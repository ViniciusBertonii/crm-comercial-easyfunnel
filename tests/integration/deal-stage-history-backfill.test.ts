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

const t = (iso: string) => new Date(iso).getTime()

describe('backfill_deal_stage_history — reconstrução a partir de activity_log', () => {
  it('deal com 2 eventos stage_changed → 3 linhas encadeadas, última aberta, primeira em created_at', async () => {
    const s = Date.now()
    await createConfirmedUser(`bfh-${s}@teste.local`, 'senha-teste-123')
    const c = await signIn(`bfh-${s}@teste.local`, 'senha-teste-123')
    const { data: org } = await c.rpc('create_organization', { org_name: 'BFH Org', org_slug: `bfh-org-${s}` })
    const orgId = (org as { id: string }).id

    const { data: p } = await c.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: s1 } = await c
      .from('pipeline_stages')
      .insert({ pipeline_id: p!.id, name: 'A', position: 0, stage_type: 'open' })
      .select()
      .single()
    const { data: s2 } = await c
      .from('pipeline_stages')
      .insert({ pipeline_id: p!.id, name: 'B', position: 1, stage_type: 'open' })
      .select()
      .single()
    const { data: s3 } = await c
      .from('pipeline_stages')
      .insert({ pipeline_id: p!.id, name: 'C', position: 2, stage_type: 'won' })
      .select()
      .single()
    const { data: ct } = await c.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await c
      .from('deals')
      .insert({ organization_id: orgId, pipeline_id: p!.id, stage_id: s1!.id, title: 'D', contact_id: ct!.id })
      .select()
      .single()
    const dealId = deal!.id

    // Simula um deal pré-Fase-7: apaga a linha que o trigger de Task 6 criou no INSERT.
    await admin.from('deal_stage_history').delete().eq('deal_id', dealId)

    // Dois eventos stage_changed com timestamps controlados: s1 -> s2 -> s3.
    const ev1At = new Date(t(deal!.created_at) + 60_000).toISOString()
    const ev2At = new Date(t(deal!.created_at) + 180_000).toISOString()
    const { error: e1 } = await admin.from('activity_log').insert({
      organization_id: orgId,
      record_type: 'deal',
      record_id: dealId,
      event_type: 'stage_changed',
      payload: { old_value: s1!.id, new_value: s2!.id },
      created_at: ev1At,
    })
    if (e1) throw e1
    const { error: e2 } = await admin.from('activity_log').insert({
      organization_id: orgId,
      record_type: 'deal',
      record_id: dealId,
      event_type: 'stage_changed',
      payload: { old_value: s2!.id, new_value: s3!.id },
      created_at: ev2At,
    })
    if (e2) throw e2

    const { error: rpcErr } = await admin.rpc('backfill_deal_stage_history', { p_deal_id: dealId })
    expect(rpcErr).toBeNull()

    const { data: h } = await admin
      .from('deal_stage_history')
      .select('*')
      .eq('deal_id', dealId)
      .order('entered_at')

    expect(h).toHaveLength(3)
    expect(h![0].stage_id).toBe(s1!.id)
    expect(t(h![0].entered_at)).toBe(t(deal!.created_at))
    expect(t(h![0].left_at)).toBe(t(ev1At))
    expect(h![1].stage_id).toBe(s2!.id)
    expect(t(h![1].entered_at)).toBe(t(ev1At))
    expect(t(h![1].left_at)).toBe(t(ev2At))
    expect(h![2].stage_id).toBe(s3!.id)
    expect(h![2].stage_type).toBe('won')
    expect(t(h![2].entered_at)).toBe(t(ev2At))
    expect(h![2].left_at).toBeNull()

    // encadeamento explícito
    expect(t(h![0].left_at)).toBe(t(h![1].entered_at))
    expect(t(h![1].left_at)).toBe(t(h![2].entered_at))
    // organização propagada
    expect(h!.every((r) => r.organization_id === orgId)).toBe(true)
  }, 20_000)

  it('deal sem eventos stage_changed → 1 linha aberta em created_at na etapa atual', async () => {
    const s = Date.now()
    await createConfirmedUser(`bfh2-${s}@teste.local`, 'senha-teste-123')
    const c = await signIn(`bfh2-${s}@teste.local`, 'senha-teste-123')
    const { data: org } = await c.rpc('create_organization', { org_name: 'BFH2 Org', org_slug: `bfh2-org-${s}` })
    const orgId = (org as { id: string }).id

    const { data: p } = await c.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: st1 } = await c
      .from('pipeline_stages')
      .insert({ pipeline_id: p!.id, name: 'A', position: 0, stage_type: 'open' })
      .select()
      .single()
    const { data: ct } = await c.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await c
      .from('deals')
      .insert({ organization_id: orgId, pipeline_id: p!.id, stage_id: st1!.id, title: 'D', contact_id: ct!.id })
      .select()
      .single()
    const dealId = deal!.id

    await admin.from('deal_stage_history').delete().eq('deal_id', dealId)

    const { error: rpcErr } = await admin.rpc('backfill_deal_stage_history', { p_deal_id: dealId })
    expect(rpcErr).toBeNull()

    const { data: h } = await admin.from('deal_stage_history').select('*').eq('deal_id', dealId)
    expect(h).toHaveLength(1)
    expect(h![0].stage_id).toBe(st1!.id)
    expect(h![0].stage_type).toBe('open')
    expect(t(h![0].entered_at)).toBe(t(deal!.created_at))
    expect(h![0].left_at).toBeNull()
  }, 20_000)

  it('idempotência: rodar o backfill de novo não altera um deal que já tem histórico', async () => {
    const s = Date.now()
    await createConfirmedUser(`bfh3-${s}@teste.local`, 'senha-teste-123')
    const c = await signIn(`bfh3-${s}@teste.local`, 'senha-teste-123')
    const { data: org } = await c.rpc('create_organization', { org_name: 'BFH3 Org', org_slug: `bfh3-org-${s}` })
    const orgId = (org as { id: string }).id

    const { data: p } = await c.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: st1 } = await c
      .from('pipeline_stages')
      .insert({ pipeline_id: p!.id, name: 'A', position: 0, stage_type: 'open' })
      .select()
      .single()
    const { data: ct } = await c.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await c
      .from('deals')
      .insert({ organization_id: orgId, pipeline_id: p!.id, stage_id: st1!.id, title: 'D', contact_id: ct!.id })
      .select()
      .single()
    const dealId = deal!.id

    // O trigger de Task 6 já deixou 1 linha. Não apagamos: simula um deal pós-Fase-7.
    const { data: before } = await admin
      .from('deal_stage_history')
      .select('id')
      .eq('deal_id', dealId)
    expect(before).toHaveLength(1)

    await admin.rpc('backfill_deal_stage_history', { p_deal_id: dealId })
    await admin.rpc('backfill_deal_stage_history', { p_deal_id: null })

    const { data: after } = await admin
      .from('deal_stage_history')
      .select('id')
      .eq('deal_id', dealId)
    expect(after).toHaveLength(1)
    expect(after![0].id).toBe(before![0].id)
  }, 20_000)
})
