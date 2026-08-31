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

describe('deals.stage_entered_at', () => {
  it('é setada na criação e só muda quando move_deal_to_stage troca de etapa de verdade', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`stage-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`stage-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', {
      org_name: 'Stage Org', org_slug: `stage-org-${suffix}`,
    })
    const orgId = (org as { id: string }).id

    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'Pipeline' }).select().single()
    const { data: stageOpen } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0, stage_type: 'open' }).select().single()
    const { data: stageOpen2 } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Qualificado', position: 1, stage_type: 'open' }).select().single()
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato' }).select().single()

    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, pipeline_id: pipeline!.id, stage_id: stageOpen!.id, title: 'Negócio', contact_id: contact!.id,
    }).select().single()
    expect(deal!.stage_entered_at).toBeTruthy()
    const createdStageEnteredAt = deal!.stage_entered_at

    // Chamar a RPC com a MESMA etapa não deve mexer em stage_entered_at.
    await client.rpc('move_deal_to_stage', { p_deal_id: deal!.id, p_stage_id: stageOpen!.id })
    const { data: afterNoop } = await client.from('deals').select('stage_entered_at').eq('id', deal!.id).single()
    expect(afterNoop!.stage_entered_at).toBe(createdStageEnteredAt)

    // Editar um campo qualquer (não a etapa) também não deve mexer em stage_entered_at.
    await client.from('deals').update({ value: 1000 }).eq('id', deal!.id)
    const { data: afterEdit } = await client.from('deals').select('stage_entered_at').eq('id', deal!.id).single()
    expect(afterEdit!.stage_entered_at).toBe(createdStageEnteredAt)

    // Mudar de etapa de verdade atualiza stage_entered_at.
    await client.rpc('move_deal_to_stage', { p_deal_id: deal!.id, p_stage_id: stageOpen2!.id })
    const { data: afterMove } = await client.from('deals').select('stage_entered_at').eq('id', deal!.id).single()
    expect(afterMove!.stage_entered_at).not.toBe(createdStageEnteredAt)
  })
})
