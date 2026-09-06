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
})
