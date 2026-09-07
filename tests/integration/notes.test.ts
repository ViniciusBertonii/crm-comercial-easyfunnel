import { describe, it, expect, beforeAll } from 'vitest'

import { adminClient, takeIdentity, type TestIdentity } from '../helpers/supabase'
const admin = adminClient()

describe('notes: CRUD e isolamento', () => {
  let clientA: TestIdentity['client']
  let clientB: TestIdentity['client']
  let authorAId: string
  let authorBId: string
  let orgAId: string
  let orgBId: string
  let leadAId: string
  let leadBId: string
  let noteAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    const identityA = await takeIdentity()
    const identityB = await takeIdentity()
    expect(identityA.id).not.toBe(identityB.id)
    clientA = identityA.client
    clientB = identityB.client
    authorAId = identityA.id
    authorBId = identityB.id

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

    const { data: note, error: errNote } = await clientA
      .from('notes')
      .insert({
        organization_id: orgAId, record_type: 'lead', record_id: leadAId,
        author_id: authorAId, content: 'Ligou, disse que vai avaliar a proposta.',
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
    const { error } = await clientB
      .from('notes')
      .insert({
        organization_id: orgAId, record_type: 'lead', record_id: leadAId,
        author_id: authorBId, content: 'Nota falsa',
      })
    expect(error).not.toBeNull()
  })

  it('usuário A não consegue inserir nota com organization_id próprio apontando para lead da organização B', async () => {
    const { error } = await clientA
      .from('notes')
      .insert({
        organization_id: orgAId, record_type: 'lead', record_id: leadBId,
        author_id: authorAId, content: 'Tentativa de associação cruzada',
      })
    expect(error).not.toBeNull()
  })

  it('usuário B não consegue excluir nota da organização A', async () => {
    await clientB.from('notes').delete().eq('id', noteAId)
    const { data } = await clientA.from('notes').select('*').eq('id', noteAId)
    expect(data).toHaveLength(1)
  })
})
