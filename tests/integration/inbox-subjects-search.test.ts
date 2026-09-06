import { describe, it, expect } from 'vitest'
import { takeIdentity, adminClient } from '../helpers/supabase'
import { createOrganizationWithClient } from '@/server/organizations'
import { listInboxSubjectsWithClient } from '@/server/conversations'

describe('busca de sujeitos do inbox', () => {
  it('filtra por termo e respeita o limite', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `Subjects ${Date.now()}`)

    await admin.from('contacts').insert([
      { organization_id: org.id, name: 'Mariana Prado', owner_id: owner.id },
      { organization_id: org.id, name: 'Marcos Lima', owner_id: owner.id },
      { organization_id: org.id, name: 'Zulmira Rocha', owner_id: owner.id },
    ])

    const found = await listInboxSubjectsWithClient(owner.client, org.id, 'Mar')
    const names = found.map((s) => s.name).sort()
    expect(names).toEqual(['Marcos Lima', 'Mariana Prado'])

    const limited = await listInboxSubjectsWithClient(owner.client, org.id, 'Mar', 1)
    expect(limited.length).toEqual(1)
  }, 30_000)

  it('termo vazio não devolve a organização inteira', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `SubjectsEmpty ${Date.now()}`)
    await admin.from('contacts').insert({ organization_id: org.id, name: 'Alguém', owner_id: owner.id })

    const found = await listInboxSubjectsWithClient(owner.client, org.id, '')
    expect(found).toEqual([])
  }, 30_000)
})
