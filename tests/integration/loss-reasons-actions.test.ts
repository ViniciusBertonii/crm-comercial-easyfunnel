import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createLossReasonWithClient, updateLossReasonWithClient, deleteLossReasonWithClient, listLossReasonsWithClient,
} from '@/server/loss-reasons'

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

describe('loss_reasons: CRUD via funções puras', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string
  let pipelineId: string
  let stageId: string
  let contactId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`lract-a-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`lract-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'LRAct Org', org_slug: `lract-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id

    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'Vendas' }).select().single()
    pipelineId = pipeline!.id
    const { data: stage } = await client
      .from('pipeline_stages').insert({ pipeline_id: pipelineId, name: 'Perdido', position: 0, stage_type: 'lost' }).select().single()
    stageId = stage!.id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato LRAct' }).select().single()
    contactId = contact!.id
  })

  it('cria, lista, atualiza e exclui um motivo de perda', async () => {
    const reason = await createLossReasonWithClient(client as never, orgId, 'Preço')
    expect(reason.label).toBe('Preço')

    const list = await listLossReasonsWithClient(client as never, orgId)
    expect(list.some((r) => r.id === reason.id)).toBe(true)

    const updated = await updateLossReasonWithClient(client as never, reason.id, 'Preço alto')
    expect(updated.label).toBe('Preço alto')

    await deleteLossReasonWithClient(client as never, reason.id)
    const remaining = await listLossReasonsWithClient(client as never, orgId)
    expect(remaining.some((r) => r.id === reason.id)).toBe(false)
  })

  it('bloqueia excluir um motivo de perda vinculado a um negócio fechado como perdido', async () => {
    const reason = await createLossReasonWithClient(client as never, orgId, 'Preço alto demais')
    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, title: 'Negócio Perdido LRAct', pipeline_id: pipelineId, stage_id: stageId,
      contact_id: contactId, loss_reason_id: reason.id,
    }).select().single()
    expect(deal).not.toBeNull()

    await expect(deleteLossReasonWithClient(client as never, reason.id)).rejects.toThrow(
      'Não é possível excluir um motivo de perda vinculado a negócios'
    )

    const stillThere = await listLossReasonsWithClient(client as never, orgId)
    expect(stillThere.some((r) => r.id === reason.id)).toBe(true)
  })
})
