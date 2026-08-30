import { describe, it, expect, beforeAll } from 'vitest'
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

describe('tags e isolamento entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let leadAId: string
  let tagAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`tag-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`tag-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`tag-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`tag-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Tag A Org', org_slug: `tag-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'Tag B Org', org_slug: `tag-b-org-${suffix}` })

    const { data: lead } = await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead Tag' }).select().single()
    leadAId = lead!.id

    const { data: tag, error: errTag } = await clientA
      .from('tags')
      .insert({ organization_id: orgAId, name: 'Quente', color: '#b45309' })
      .select()
      .single()
    if (errTag) throw errTag
    tagAId = tag.id
  })

  it('anexar tag a um lead cria a linha de junção', async () => {
    const { error } = await clientA.from('lead_tags').insert({ lead_id: leadAId, tag_id: tagAId })
    expect(error).toBeNull()
    const { data } = await clientA.from('lead_tags').select('*').eq('lead_id', leadAId)
    expect(data).toHaveLength(1)
  })

  it('nome de tag é único por organização', async () => {
    const { error } = await clientA.from('tags').insert({ organization_id: orgAId, name: 'Quente' })
    expect(error).not.toBeNull()
  })

  it('usuário B não vê tags da organização A', async () => {
    const { data } = await clientB.from('tags').select('*').eq('id', tagAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue anexar tag ao lead da organização A (viola RLS do lead_tags)', async () => {
    const { error } = await clientB.from('lead_tags').insert({ lead_id: leadAId, tag_id: tagAId })
    expect(error).not.toBeNull()
  })

  it('usuário B não consegue excluir a tag da organização A', async () => {
    await clientB.from('tags').delete().eq('id', tagAId)
    const { data } = await clientA.from('tags').select('*').eq('id', tagAId)
    expect(data).toHaveLength(1)
  })

  it('usuário B não consegue desanexar uma tag do lead da organização A', async () => {
    const { data: tag } = await clientA.from('tags').insert({ organization_id: orgAId, name: 'Detach Test' }).select().single()
    await clientA.from('lead_tags').insert({ lead_id: leadAId, tag_id: tag!.id })

    await clientB.from('lead_tags').delete().eq('lead_id', leadAId).eq('tag_id', tag!.id)
    const { data } = await clientA.from('lead_tags').select('*').eq('lead_id', leadAId).eq('tag_id', tag!.id)
    expect(data).toHaveLength(1)
  })
})
