import { describe, it, expect } from 'vitest'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('conversations — schema e triggers', () => {
  it('exige exatamente um sujeito, deduplica por (sujeito, canal) e valida posse cross-org', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`conv-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`conv-a-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA } = await client.rpc('create_organization', { org_name: 'Conv A', org_slug: `conv-a-${suffix}` })
    const { data: orgB } = await client.rpc('create_organization', { org_name: 'Conv B', org_slug: `conv-b-${suffix}` })
    const orgAId = (orgA as { id: string }).id
    const orgBId = (orgB as { id: string }).id

    const { data: contactA } = await client.from('contacts').insert({ organization_id: orgAId, name: 'Contato A' }).select().single()
    const { data: contactB } = await client.from('contacts').insert({ organization_id: orgBId, name: 'Contato B' }).select().single()

    // sujeito duplo → CHECK falha
    const dupSubject = await client.from('conversations').insert({
      organization_id: orgAId, contact_id: contactA!.id, lead_id: contactB!.id, channel: 'whatsapp',
    })
    expect(dupSubject.error).not.toBeNull()

    // nenhum sujeito → CHECK falha
    const noSubject = await client.from('conversations').insert({ organization_id: orgAId, channel: 'whatsapp' })
    expect(noSubject.error).not.toBeNull()

    // conversa válida
    const ok1 = await client.from('conversations').insert({
      organization_id: orgAId, contact_id: contactA!.id, channel: 'whatsapp',
    }).select().single()
    expect(ok1.error).toBeNull()

    // segunda conversa mesmo (contato, canal) → índice único parcial falha
    const dup = await client.from('conversations').insert({
      organization_id: orgAId, contact_id: contactA!.id, channel: 'whatsapp',
    })
    expect(dup.error).not.toBeNull()

    // outro canal, mesmo contato → ok
    const okEmail = await client.from('conversations').insert({
      organization_id: orgAId, contact_id: contactA!.id, channel: 'email',
    }).select().single()
    expect(okEmail.error).toBeNull()

    // trigger de posse: organization_id de A com contact_id de B → falha
    const xorg = await client.from('conversations').insert({
      organization_id: orgAId, contact_id: contactB!.id, channel: 'whatsapp',
    })
    expect(xorg.error).not.toBeNull()
  })
})
