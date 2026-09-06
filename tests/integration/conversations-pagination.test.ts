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

describe('filtro do inbox aplicado no servidor (achado 1 da fix wave final da 8.4)', () => {
  // Antes desta correção, `listConversationsForInboxWithClient` sempre trazia as N conversas
  // mais recentes DA ORGANIZAÇÃO INTEIRA, e o filtro por papel era aplicado depois, no cliente,
  // só sobre esse prefixo. Numa organização com mais conversas do que cabe numa página, uma
  // conversa atribuída ao vendedor (ou arquivada) mais antiga que as N mais recentes nunca
  // aparecia — mesmo que existisse de verdade. Estes testes criam conversas suficientes para que
  // a conversa que interessa fique FORA da primeira página por recência, e provam que ela ainda
  // aparece quando o filtro correspondente é aplicado.
  it('"mine" encontra a conversa do vendedor mesmo com mais de 30 conversas mais recentes de outra pessoa', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const vendedor = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `InboxFilterMine ${Date.now()}`)
    await admin.from('memberships').insert({ organization_id: org.id, user_id: vendedor.id, role: 'vendedor' })

    const { data: contact } = await admin
      .from('contacts')
      .insert({ organization_id: org.id, name: 'C', owner_id: owner.id })
      .select()
      .single()

    const base = Date.parse('2026-09-01T12:00:00Z')

    // 35 conversas SEM responsável, mais recentes que INBOX_PAGE_SIZE (30) — nenhuma delas é do
    // vendedor, e todas ficam à frente dele em qualquer ordenação por recência.
    for (let i = 0; i < 35; i++) {
      await admin.from('conversations').insert({
        organization_id: org.id,
        contact_id: contact!.id,
        channel: 'whatsapp',
        last_message_at: new Date(base - i * 60_000).toISOString(),
      })
    }

    // A conversa do vendedor é a MAIS ANTIGA de todas — ficaria de fora de qualquer página de
    // 30 carregada sem filtro.
    const { data: vendConversation } = await admin
      .from('conversations')
      .insert({
        organization_id: org.id,
        contact_id: contact!.id,
        channel: 'email',
        assignee_id: vendedor.id,
        last_message_at: new Date(base - 1000 * 60_000).toISOString(),
        unread_count: 2,
      })
      .select()
      .single()

    const page = await listConversationsForInboxWithClient(vendedor.client, org.id, {
      limit: 10,
      filter: 'mine',
      currentUserId: vendedor.id,
    })

    expect(page.entries.map((e) => e.id)).toEqual([vendConversation!.id])
    expect(page.unreadTotal).toEqual(2)
  }, 30_000)

  it('"archived" encontra a conversa fechada mesmo com mais de 30 conversas abertas mais recentes', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `InboxFilterArchived ${Date.now()}`)

    const { data: contact } = await admin
      .from('contacts')
      .insert({ organization_id: org.id, name: 'C', owner_id: owner.id })
      .select()
      .single()

    const base = Date.parse('2026-09-01T12:00:00Z')

    for (let i = 0; i < 35; i++) {
      await admin.from('conversations').insert({
        organization_id: org.id,
        contact_id: contact!.id,
        channel: 'whatsapp',
        last_message_at: new Date(base - i * 60_000).toISOString(),
      })
    }

    const { data: closedConversation } = await admin
      .from('conversations')
      .insert({
        organization_id: org.id,
        contact_id: contact!.id,
        channel: 'sms',
        status: 'closed',
        last_message_at: new Date(base - 1000 * 60_000).toISOString(),
      })
      .select()
      .single()

    const page = await listConversationsForInboxWithClient(owner.client, org.id, {
      limit: 10,
      filter: 'archived',
    })

    expect(page.entries.map((e) => e.id)).toEqual([closedConversation!.id])
  }, 30_000)
})

describe('cursor do inbox validado antes de ir para a query (achado 2 da fix wave final da 8.4)', () => {
  // `options.before` chega do cliente via a Server Action `listMoreConversations` já como string
  // opaca. Antes desta correção, os três campos decodificados eram interpolados crus na string
  // de `.or()` — um cursor forjado com `,` ou `)` no lugar de um deles remontava a árvore de
  // filtros do PostgREST e podia provocar 400/500 (não vazamento cross-org: o
  // `.eq('organization_id', …)` continua sendo um AND separado e a RLS se aplica por cima).
  it('rejeita um cursor com id que não é UUID antes de consultar o banco', async () => {
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `InboxCursorBadId ${Date.now()}`)
    const forged = JSON.stringify({
      lastMessageAt: '2026-09-01T12:00:00.000Z',
      createdAt: '2026-09-01T12:00:00.000Z',
      id: 'not-a-uuid,or(status.eq.closed)',
    })
    await expect(
      listConversationsForInboxWithClient(owner.client, org.id, { before: forged }),
    ).rejects.toThrow('Cursor de paginação inválido.')
  }, 15_000)

  it('rejeita um cursor com timestamp inválido antes de consultar o banco', async () => {
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `InboxCursorBadTs ${Date.now()}`)
    const forged = JSON.stringify({
      lastMessageAt: null,
      createdAt: 'not-a-timestamp)',
      id: '00000000-0000-0000-0000-000000000000',
    })
    await expect(
      listConversationsForInboxWithClient(owner.client, org.id, { before: forged }),
    ).rejects.toThrow('Cursor de paginação inválido.')
  }, 15_000)

  it('rejeita um cursor que não é JSON', async () => {
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `InboxCursorNotJson ${Date.now()}`)
    await expect(
      listConversationsForInboxWithClient(owner.client, org.id, { before: 'not json at all' }),
    ).rejects.toThrow('Cursor de paginação inválido.')
  }, 15_000)
})

describe('unreadTotal pagina além de 1 página (achado da re-revisão da fix wave final da 8.4)', () => {
  // PostgREST trunca em silêncio qualquer SELECT que passe de `max_rows` (1000 por padrão) —
  // a mesma classe de bug que a Task 14 caçou e corrigiu em 9 outras consultas (ver
  // `fetchAllRows` em `src/server/reports/pagination.ts`). Semear >1000 conversas só para provar
  // isso seria caro demais; `unreadPageSize` existe exatamente para permitir este teste: com uma
  // "página" de 2, 5 conversas obrigam o loop de `fetchAllRows` a passar por 3 idas ao banco
  // antes de somar tudo. Se a soma um dia voltasse a olhar só a primeira página, este teste
  // pegaria — 5 conversas com 1 não lida cada somariam 2 (só a 1ª página) em vez de 5.
  it('soma unread_count de todas as conversas do filtro, não só da primeira "página" de contagem', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `InboxUnreadPaging ${Date.now()}`)

    const { data: contact } = await admin
      .from('contacts')
      .insert({ organization_id: org.id, name: 'C', owner_id: owner.id })
      .select()
      .single()

    const base = Date.parse('2026-09-01T12:00:00Z')
    const channels = ['whatsapp', 'email', 'instagram_dm', 'sms', 'phone'] as const
    for (let i = 0; i < 5; i++) {
      await admin.from('conversations').insert({
        organization_id: org.id,
        contact_id: contact!.id,
        channel: channels[i],
        last_message_at: new Date(base - i * 60_000).toISOString(),
        unread_count: 1,
      })
    }

    const page = await listConversationsForInboxWithClient(owner.client, org.id, {
      limit: 2, // página de resultados pequena de propósito — não afeta a contagem, só a exibição
      filter: 'all',
      unreadPageSize: 2, // força fetchAllRows a paginar a CONTAGEM em 3 idas (2+2+1)
    })

    expect(page.unreadTotal).toEqual(5)
  }, 30_000)
})
