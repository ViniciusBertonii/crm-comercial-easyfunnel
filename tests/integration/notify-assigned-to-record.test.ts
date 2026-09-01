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

describe('notify_assigned_to_record', () => {
  it('notifica o novo responsável quando outra pessoa muda o owner_id de um negócio', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`notify-a1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`notify-a1-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client1.rpc('create_organization', { org_name: 'Notify A', org_slug: `notify-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const user2 = await createConfirmedUser(`notify-a2-${suffix}@teste.local`, 'senha-teste-123')
    await admin.from('memberships').insert({ organization_id: orgId, user_id: user2.id, role: 'vendedor' })

    const { data: pipeline } = await client1.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client1.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()
    const { data: contact } = await client1.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await client1.from('deals').insert({
      organization_id: orgId, title: 'D', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id,
    }).select().single()

    await client1.from('deals').update({ owner_id: user2.id }).eq('id', deal!.id)

    const { data: notifications } = await admin.from('notifications')
      .select('*').eq('recipient_id', user2.id).eq('link_record_id', deal!.id)
    expect(notifications).toHaveLength(1)
    expect(notifications![0].type).toBe('assigned_to_record')
    expect(notifications![0].link_record_type).toBe('deal')
  })

  it('não notifica quando o próprio usuário se atribui', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`notify-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`notify-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Notify B', org_slug: `notify-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()

    await client.from('leads').update({ owner_id: user.id }).eq('id', lead!.id)

    const { data: notifications } = await admin.from('notifications').select('*').eq('link_record_id', lead!.id)
    expect(notifications).toEqual([])
  })
})
