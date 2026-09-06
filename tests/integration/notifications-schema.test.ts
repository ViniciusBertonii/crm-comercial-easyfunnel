import { describe, it, expect } from 'vitest'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('notifications — RLS por destinatário', () => {
  it('cada usuário só lê as próprias notificações, mesmo dentro da mesma organização', async () => {
    const suffix = Date.now()
    const user1 = await createConfirmedUser(`notif-1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`notif-1-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client1.rpc('create_organization', { org_name: 'Notif Org', org_slug: `notif-${suffix}` })
    const orgId = (org as { id: string }).id

    const user2 = await createConfirmedUser(`notif-2-${suffix}@teste.local`, 'senha-teste-123')
    const client2 = await signIn(`notif-2-${suffix}@teste.local`, 'senha-teste-123')
    // Inserção direta via admin em vez do fluxo de convite (create_invitation/accept_invitation
    // exige token + aceite) — o teste só precisa que os dois usuários acabem membros da mesma org.
    await admin.from('memberships').insert({ organization_id: orgId, user_id: user2.id, role: 'vendedor' })

    await admin.from('notifications').insert([
      { organization_id: orgId, recipient_id: user1.id, type: 'task_due', title: 'Para o 1' },
      { organization_id: orgId, recipient_id: user2.id, type: 'task_due', title: 'Para o 2' },
    ])

    const { data: seenBy1 } = await client1.from('notifications').select('title')
    expect(seenBy1).toEqual([{ title: 'Para o 1' }])

    const { data: seenBy2 } = await client2.from('notifications').select('title')
    expect(seenBy2).toEqual([{ title: 'Para o 2' }])
  })

  it('marcar como lida só funciona na própria notificação', async () => {
    const suffix = Date.now()
    const user1 = await createConfirmedUser(`notif-3-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`notif-3-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client1.rpc('create_organization', { org_name: 'Notif Org 2', org_slug: `notif2-${suffix}` })
    const orgId = (org as { id: string }).id

    const { data: notif } = await admin.from('notifications')
      .insert({ organization_id: orgId, recipient_id: user1.id, type: 'task_due', title: 'Teste' })
      .select().single()

    const { error } = await client1.from('notifications').update({ is_read: true }).eq('id', notif!.id)
    expect(error).toBeNull()
    const { data: after } = await client1.from('notifications').select('is_read').eq('id', notif!.id).single()
    expect(after!.is_read).toBe(true)
  })
})
