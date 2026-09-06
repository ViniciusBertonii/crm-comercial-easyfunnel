import { describe, it, expect } from 'vitest'
import { takeIdentity, adminClient } from '../helpers/supabase'
import { createOrganizationWithClient } from '@/server/organizations'
import { listConversationsForInboxWithClient } from '@/server/conversations'

describe('paginação do inbox', () => {
  it('pagina sem perder nem duplicar conversas na virada de página', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `Inbox ${Date.now()}`)

    const { data: contact } = await admin
      .from('contacts')
      .insert({ organization_id: org.id, name: 'C', owner_id: owner.id })
      .select()
      .single()

    // 5 conversas com last_message_at distinto e decrescente.
    const base = Date.parse('2026-09-01T12:00:00Z')
    for (let i = 0; i < 5; i++) {
      await admin.from('conversations').insert({
        organization_id: org.id,
        contact_id: contact!.id,
        channel: (['whatsapp', 'email', 'instagram_dm', 'sms', 'phone'] as const)[i],
        last_message_at: new Date(base - i * 60_000).toISOString(),
      })
    }

    const page1 = await listConversationsForInboxWithClient(owner.client, org.id, { limit: 2 })
    expect(page1.entries.length).toEqual(2)
    expect(page1.nextCursor).not.toBeNull()

    const page2 = await listConversationsForInboxWithClient(owner.client, org.id, {
      limit: 2,
      before: page1.nextCursor!,
    })
    expect(page2.entries.length).toEqual(2)

    const ids = [...page1.entries, ...page2.entries].map((e) => e.id)
    expect(new Set(ids).size).toEqual(4) // nenhuma duplicata na virada
  }, 30_000)

  it('não perde conversas sem mensagem (last_message_at nulo) ao percorrer todas as páginas', async () => {
    // Achado Critical da revisão: `.lt('last_message_at', cursor)` exclui permanentemente
    // linhas com last_message_at nulo assim que a paginação passa da primeira página, porque
    // em Postgres `NULL < valor` avalia para NULL (falso). 3 conversas com mensagem + 2 sem,
    // paginando de 2 em 2 — todas as 5 precisam aparecer, em alguma página, sem duplicata.
    const admin = adminClient()
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `InboxNulls ${Date.now()}`)

    const { data: contact } = await admin
      .from('contacts')
      .insert({ organization_id: org.id, name: 'C', owner_id: owner.id })
      .select()
      .single()

    const base = Date.parse('2026-09-01T12:00:00Z')
    const channels = ['whatsapp', 'email', 'instagram_dm'] as const
    for (let i = 0; i < 3; i++) {
      await admin.from('conversations').insert({
        organization_id: org.id,
        contact_id: contact!.id,
        channel: channels[i],
        last_message_at: new Date(base - i * 60_000).toISOString(),
      })
    }
    // 2 conversas sem nenhuma mensagem: last_message_at fica nulo.
    const noMessageChannels = ['sms', 'phone'] as const
    for (let i = 0; i < 2; i++) {
      await admin.from('conversations').insert({
        organization_id: org.id,
        contact_id: contact!.id,
        channel: noMessageChannels[i],
      })
    }

    const allIds: string[] = []
    let cursor: string | null = null
    let pages = 0
    do {
      const page = await listConversationsForInboxWithClient(owner.client, org.id, {
        limit: 2,
        ...(cursor ? { before: cursor } : {}),
      })
      allIds.push(...page.entries.map((e) => e.id))
      cursor = page.nextCursor
      pages++
    } while (cursor !== null && pages < 10) // guarda contra loop infinito em caso de regressão

    expect(pages).toBeLessThan(10)
    expect(allIds.length).toEqual(5) // nenhuma perdida
    expect(new Set(allIds).size).toEqual(5) // nenhuma duplicata
  }, 30_000)

  it('não perde nem duplica conversas com o mesmo last_message_at (empate)', async () => {
    // Achado Critical da 2ª rodada de revisão: o cursor de 2 níveis (last_message_at,
    // created_at) usava `<` estrito — qualquer linha empatada com o cursor era descartada
    // silenciosamente, a menos que por acaso saísse na mesma página que o cursor. 3 conversas
    // com o MESMO last_message_at, paginando de 1 em 1 (limit menor que o grupo empatado):
    // as 3 precisam aparecer, em alguma página, sem duplicata.
    const admin = adminClient()
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `InboxTieLM ${Date.now()}`)

    const { data: contact } = await admin
      .from('contacts')
      .insert({ organization_id: org.id, name: 'C', owner_id: owner.id })
      .select()
      .single()

    const sameLastMessageAt = new Date(Date.parse('2026-09-01T12:00:00Z')).toISOString()
    const channels = ['whatsapp', 'email', 'instagram_dm'] as const
    for (let i = 0; i < 3; i++) {
      await admin.from('conversations').insert({
        organization_id: org.id,
        contact_id: contact!.id,
        channel: channels[i],
        last_message_at: sameLastMessageAt,
      })
    }

    const allIds: string[] = []
    let cursor: string | null = null
    let pages = 0
    do {
      const page = await listConversationsForInboxWithClient(owner.client, org.id, {
        limit: 1,
        ...(cursor ? { before: cursor } : {}),
      })
      allIds.push(...page.entries.map((e) => e.id))
      cursor = page.nextCursor
      pages++
    } while (cursor !== null && pages < 10)

    expect(pages).toBeLessThan(10)
    expect(allIds.length).toEqual(3) // nenhuma perdida
    expect(new Set(allIds).size).toEqual(3) // nenhuma duplicata
  }, 30_000)

  it('não perde nem duplica conversas sem mensagem com o mesmo created_at (empate)', async () => {
    // Mesmo achado, ramo nulo: 3 conversas sem mensagem com o MESMO created_at, paginando de
    // 1 em 1. Sem o desempate por id, o cursor de 2 níveis (null, created_at) descartaria as
    // linhas empatadas com o cursor.
    const admin = adminClient()
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `InboxTieCA ${Date.now()}`)

    const { data: contact } = await admin
      .from('contacts')
      .insert({ organization_id: org.id, name: 'C', owner_id: owner.id })
      .select()
      .single()

    const sameCreatedAt = new Date(Date.parse('2026-09-01T09:00:00Z')).toISOString()
    const channels = ['sms', 'phone', 'whatsapp'] as const
    for (let i = 0; i < 3; i++) {
      await admin.from('conversations').insert({
        organization_id: org.id,
        contact_id: contact!.id,
        channel: channels[i],
        created_at: sameCreatedAt,
      })
    }

    const allIds: string[] = []
    let cursor: string | null = null
    let pages = 0
    do {
      const page = await listConversationsForInboxWithClient(owner.client, org.id, {
        limit: 1,
        ...(cursor ? { before: cursor } : {}),
      })
      allIds.push(...page.entries.map((e) => e.id))
      cursor = page.nextCursor
      pages++
    } while (cursor !== null && pages < 10)

    expect(pages).toBeLessThan(10)
    expect(allIds.length).toEqual(3) // nenhuma perdida
    expect(new Set(allIds).size).toEqual(3) // nenhuma duplicata
  }, 30_000)
})
