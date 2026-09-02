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

describe('deal_stage_history — trigger', () => {
  it('INSERT cria linha inicial aberta; mudar etapa fecha a anterior e abre nova; mudar outra coluna não cria linha', async () => {
    const s = Date.now()
    await createConfirmedUser(`dsh-${s}@teste.local`, 'senha-teste-123')
    const c = await signIn(`dsh-${s}@teste.local`, 'senha-teste-123')
    const { data: org } = await c.rpc('create_organization', { org_name: 'DSH Org', org_slug: `dsh-org-${s}` })
    const orgId = (org as { id: string }).id

    const { data: p } = await c.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: s1 } = await c
      .from('pipeline_stages')
      .insert({ pipeline_id: p!.id, name: 'A', position: 0, stage_type: 'open' })
      .select()
      .single()
    const { data: s2 } = await c
      .from('pipeline_stages')
      .insert({ pipeline_id: p!.id, name: 'B', position: 1, stage_type: 'won' })
      .select()
      .single()
    const { data: ct } = await c.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await c
      .from('deals')
      .insert({ organization_id: orgId, pipeline_id: p!.id, stage_id: s1!.id, title: 'D', contact_id: ct!.id })
      .select()
      .single()

    let { data: h } = await c.from('deal_stage_history').select('*').eq('deal_id', deal!.id).order('entered_at')
    expect(h).toHaveLength(1)
    expect(h![0].stage_id).toBe(s1!.id)
    expect(h![0].stage_type).toBe('open')
    expect(h![0].left_at).toBeNull()
    expect(h![0].duration_seconds).toBeNull()
    expect(h![0].organization_id).toBe(orgId)

    await c.from('deals').update({ title: 'D2' }).eq('id', deal!.id)
    ;({ data: h } = await c.from('deal_stage_history').select('*').eq('deal_id', deal!.id))
    expect(h).toHaveLength(1) // título não conta

    await c.from('deals').update({ stage_id: s2!.id }).eq('id', deal!.id)
    ;({ data: h } = await c.from('deal_stage_history').select('*').eq('deal_id', deal!.id).order('entered_at'))
    expect(h).toHaveLength(2)
    expect(h![0].left_at).not.toBeNull()
    expect(h![0].duration_seconds).not.toBeNull()
    expect(h![1].stage_id).toBe(s2!.id)
    expect(h![1].stage_type).toBe('won')
    expect(h![1].left_at).toBeNull()
  }, 15_000)

  it('org A não lê deal_stage_history da org B', async () => {
    const s = Date.now()

    await createConfirmedUser(`dsh-a-${s}@teste.local`, 'senha-teste-123')
    const cA = await signIn(`dsh-a-${s}@teste.local`, 'senha-teste-123')
    const { data: orgA } = await cA.rpc('create_organization', { org_name: 'DSH A', org_slug: `dsh-a-${s}` })
    const orgAId = (orgA as { id: string }).id

    await createConfirmedUser(`dsh-b-${s}@teste.local`, 'senha-teste-123')
    const cB = await signIn(`dsh-b-${s}@teste.local`, 'senha-teste-123')
    const { data: orgB } = await cB.rpc('create_organization', { org_name: 'DSH B', org_slug: `dsh-b-${s}` })
    const orgBId = (orgB as { id: string }).id

    // Org B cria um deal — o trigger escreve uma linha em deal_stage_history da org B.
    const { data: pB } = await cB.from('pipelines').insert({ organization_id: orgBId, name: 'PB' }).select().single()
    const { data: sB } = await cB
      .from('pipeline_stages')
      .insert({ pipeline_id: pB!.id, name: 'AB', position: 0, stage_type: 'open' })
      .select()
      .single()
    const { data: ctB } = await cB.from('contacts').insert({ organization_id: orgBId, name: 'CB' }).select().single()
    const { data: dealB } = await cB
      .from('deals')
      .insert({ organization_id: orgBId, pipeline_id: pB!.id, stage_id: sB!.id, title: 'DB', contact_id: ctB!.id })
      .select()
      .single()

    // A linha existe de fato (visível para a própria org B).
    const { data: ownRows } = await cB.from('deal_stage_history').select('id').eq('deal_id', dealB!.id)
    expect(ownRows!.length).toBeGreaterThan(0)

    // Cliente da org A não enxerga nada da org B.
    const { data: crossRows, error } = await cA
      .from('deal_stage_history')
      .select('id')
      .eq('deal_id', dealB!.id)
    expect(error).toBeNull()
    expect(crossRows).toEqual([])

    // E um select amplo da org A nunca traz linhas de outra organização.
    const { data: allA } = await cA.from('deal_stage_history').select('organization_id')
    expect((allA ?? []).every((r) => r.organization_id === orgAId)).toBe(true)
  }, 15_000)
})
