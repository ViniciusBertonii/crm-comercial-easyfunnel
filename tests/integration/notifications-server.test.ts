import { describe, it, expect } from 'vitest'
import {
  listNotificationsForUserWithClient, markNotificationReadWithClient, markAllNotificationsReadWithClient,
  countUnreadNotificationsWithClient,
} from '@/server/notifications'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('notifications server', () => {
  it('lista só as próprias notificações, com filtro onlyUnread', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`notif-srv-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`notif-srv-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Notif Srv A', org_slug: `notif-srv-a-${suffix}` })
    const orgId = (org as { id: string }).id
    // Nota: as duas linhas precisam ter as mesmas chaves no insert em lote — se uma linha
    // define `is_read` e a outra omite, o PostgREST envia NULL explícito para a que omitiu
    // em vez de aplicar o default da coluna, violando o not-null (mesmo padrão adotado em
    // notifications-schema.test.ts, Task 3).
    await admin.from('notifications').insert([
      { organization_id: orgId, recipient_id: user.id, type: 'task_due', title: 'Lida', is_read: true },
      { organization_id: orgId, recipient_id: user.id, type: 'task_due', title: 'Não lida', is_read: false },
    ])

    const all = await listNotificationsForUserWithClient(client as never)
    expect(all).toHaveLength(2)

    const onlyUnread = await listNotificationsForUserWithClient(client as never, { onlyUnread: true })
    expect(onlyUnread).toHaveLength(1)
    expect(onlyUnread[0].title).toBe('Não lida')
  })

  it('marca uma e depois todas como lidas', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`notif-srv-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`notif-srv-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Notif Srv B', org_slug: `notif-srv-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: notifs } = await admin.from('notifications').insert([
      { organization_id: orgId, recipient_id: user.id, type: 'task_due', title: 'N1' },
      { organization_id: orgId, recipient_id: user.id, type: 'task_due', title: 'N2' },
    ]).select()

    await markNotificationReadWithClient(client as never, notifs![0].id)
    const afterOne = await listNotificationsForUserWithClient(client as never, { onlyUnread: true })
    expect(afterOne).toHaveLength(1)

    await markAllNotificationsReadWithClient(client as never)
    const afterAll = await listNotificationsForUserWithClient(client as never, { onlyUnread: true })
    expect(afterAll).toHaveLength(0)
  })

  it('conta as não lidas de verdade, não só as 10 mais recentes buscadas com limite', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`notif-srv-c-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`notif-srv-c-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Notif Srv C', org_slug: `notif-srv-c-${suffix}` })
    const orgId = (org as { id: string }).id
    await admin.from('notifications').insert(
      Array.from({ length: 12 }, (_, i) => ({ organization_id: orgId, recipient_id: user.id, type: 'task_due', title: `N${i}`, is_read: false }))
    )
    await admin.from('notifications').insert({ organization_id: orgId, recipient_id: user.id, type: 'task_due', title: 'Lida', is_read: true })

    const count = await countUnreadNotificationsWithClient(client as never)
    expect(count).toBe(12)

    const limited = await listNotificationsForUserWithClient(client as never, { limit: 10 })
    expect(limited).toHaveLength(10) // a lista continua truncada — é o descompasso que o contador real corrige
  })
})
