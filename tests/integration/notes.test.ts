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

describe('notes: CRUD e isolamento', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let orgBId: string
  let leadAId: string
  let leadBId: string
  let noteAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`note-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`note-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`note-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`note-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Note A Org', org_slug: `note-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    const { data: orgB } = await clientB.rpc('create_organization', { org_name: 'Note B Org', org_slug: `note-b-org-${suffix}` })
    orgBId = (orgB as { id: string }).id

    const { data: lead } = await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead Nota' }).select().single()
    leadAId = lead!.id

    const { data: leadB } = await clientB.from('leads').insert({ organization_id: orgBId, name: 'Lead Nota B' }).select().single()
    leadBId = leadB!.id

    const { data: authUser } = await clientA.auth.getUser()

    const { data: note, error: errNote } = await clientA
      .from('notes')
      .insert({
        organization_id: orgAId, record_type: 'lead', record_id: leadAId,
        author_id: authUser.user!.id, content: 'Ligou, disse que vai avaliar a proposta.',
      })
      .select()
      .single()
    if (errNote) throw errNote
    noteAId = note.id
  })

  it('nota é criada com pinned = false por padrão', async () => {
    const { data } = await clientA.from('notes').select('pinned').eq('id', noteAId).single()
    expect(data?.pinned).toBe(false)
  })

  it('usuário B não vê notas da organização A', async () => {
    const { data } = await clientB.from('notes').select('*').eq('id', noteAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue atualizar nota da organização A', async () => {
    const { data } = await clientB.from('notes').update({ content: 'Hackeado' }).eq('id', noteAId).select()
    expect(data).toEqual([])
  })

  it('usuário B não consegue inserir nota na organização A', async () => {
    const { data: authUserB } = await clientB.auth.getUser()
    const { error } = await clientB
      .from('notes')
      .insert({
        organization_id: orgAId, record_type: 'lead', record_id: leadAId,
        author_id: authUserB.user!.id, content: 'Nota falsa',
      })
    expect(error).not.toBeNull()
  })

  it('usuário A não consegue inserir nota com organization_id próprio apontando para lead da organização B', async () => {
    const { data: authUserA } = await clientA.auth.getUser()
    const { error } = await clientA
      .from('notes')
      .insert({
        organization_id: orgAId, record_type: 'lead', record_id: leadBId,
        author_id: authUserA.user!.id, content: 'Tentativa de associação cruzada',
      })
    expect(error).not.toBeNull()
  })

  it('usuário B não consegue excluir nota da organização A', async () => {
    await clientB.from('notes').delete().eq('id', noteAId)
    const { data } = await clientA.from('notes').select('*').eq('id', noteAId)
    expect(data).toHaveLength(1)
  })
})
