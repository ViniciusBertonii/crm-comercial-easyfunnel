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

  it('não deixa leads invisíveis quando os contatos sozinhos já preenchem o limite', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `SubjectsBalance ${Date.now()}`)

    // 5 contatos casando "Mar" — sozinhos já preencheriam um limite de 5, escondendo o lead
    // se a distribuição de vagas não reservasse espaço para a outra fonte.
    await admin.from('contacts').insert([
      { organization_id: org.id, name: 'Mar Um', owner_id: owner.id },
      { organization_id: org.id, name: 'Mar Dois', owner_id: owner.id },
      { organization_id: org.id, name: 'Mar Três', owner_id: owner.id },
      { organization_id: org.id, name: 'Mar Quatro', owner_id: owner.id },
      { organization_id: org.id, name: 'Mar Cinco', owner_id: owner.id },
    ])
    await admin.from('leads').insert({ organization_id: org.id, name: 'Mar Lead', owner_id: owner.id })

    const found = await listInboxSubjectsWithClient(owner.client, org.id, 'Mar', 5)
    expect(found.length).toEqual(5)
    expect(found.some((s) => s.kind === 'lead' && s.name === 'Mar Lead')).toBe(true)
  }, 30_000)

  it('preenche o limite pela outra fonte quando uma delas está vazia', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `SubjectsFallback ${Date.now()}`)

    // Só contatos casando o termo, nenhum lead — o limite inteiro precisa vir dos contatos.
    await admin.from('contacts').insert([
      { organization_id: org.id, name: 'Sol Um', owner_id: owner.id },
      { organization_id: org.id, name: 'Sol Dois', owner_id: owner.id },
      { organization_id: org.id, name: 'Sol Três', owner_id: owner.id },
      { organization_id: org.id, name: 'Sol Quatro', owner_id: owner.id },
    ])

    const found = await listInboxSubjectsWithClient(owner.client, org.id, 'Sol', 4)
    expect(found.length).toEqual(4)
    expect(found.every((s) => s.kind === 'contact')).toBe(true)
  }, 30_000)
})
