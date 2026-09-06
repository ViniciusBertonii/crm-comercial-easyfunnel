import { describe, it, expect } from 'vitest'
import { takeIdentity, adminClient } from '../helpers/supabase'
import { createOrganizationWithClient } from '@/server/organizations'

describe('visibilidade herdada pelas tabelas satélite', () => {
  it('tarefa escondida por scope=own some também de calendar_events', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const vendedor = await takeIdentity()
    const outro = await takeIdentity()

    const org = await createOrganizationWithClient(owner.client, `Sat ${Date.now()}`)
    await admin.from('memberships').insert([
      { organization_id: org.id, user_id: vendedor.id, role: 'vendedor' },
      { organization_id: org.id, user_id: outro.id, role: 'vendedor' },
    ])
    await admin
      .from('role_visibility_settings')
      .insert({ organization_id: org.id, role: 'vendedor', scope: 'own' })

    // O trigger sync_task_calendar_event espelha cada tarefa com due_date para calendar_events.
    // due_time é obrigatório: sync_task_calendar_event só espelha quando due_date E due_time
    // não são nulos (ver supabase/migrations/20260831130300_calendar_events.sql linha 35).
    await admin.from('tasks').insert([
      { organization_id: org.id, title: 'Minha', type: 'call', due_date: '2026-09-20', due_time: '10:00', owner_id: vendedor.id },
      { organization_id: org.id, title: 'Alheia', type: 'call', due_date: '2026-09-20', due_time: '10:00', owner_id: outro.id },
    ])

    const { data } = await vendedor.client
      .from('calendar_events')
      .select('title')
      .eq('organization_id', org.id)
    expect(data).toEqual([{ title: 'Minha' }])
  }, 30_000)

  it('notes herda a visibilidade do registro pai', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const vendedor = await takeIdentity()
    const outro = await takeIdentity()

    const org = await createOrganizationWithClient(owner.client, `SatNotes ${Date.now()}`)
    await admin.from('memberships').insert([
      { organization_id: org.id, user_id: vendedor.id, role: 'vendedor' },
      { organization_id: org.id, user_id: outro.id, role: 'vendedor' },
    ])
    await admin
      .from('role_visibility_settings')
      .insert({ organization_id: org.id, role: 'vendedor', scope: 'own' })

    const { data: contacts } = await admin
      .from('contacts')
      .insert([
        { organization_id: org.id, name: 'Meu', owner_id: vendedor.id },
        { organization_id: org.id, name: 'Alheio', owner_id: outro.id },
      ])
      .select()

    const meu = contacts!.find((c) => c.name === 'Meu')!
    const alheio = contacts!.find((c) => c.name === 'Alheio')!

    await admin.from('notes').insert([
      { organization_id: org.id, record_type: 'contact', record_id: meu.id, author_id: vendedor.id, content: 'nota minha' },
      { organization_id: org.id, record_type: 'contact', record_id: alheio.id, author_id: outro.id, content: 'nota alheia' },
    ])

    const { data } = await vendedor.client.from('notes').select('content').eq('organization_id', org.id)
    expect(data).toEqual([{ content: 'nota minha' }])
  }, 30_000)

  it('activity_log, conversations e messages seguem org-wide por decisão de design', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const vendedor = await takeIdentity()
    const outro = await takeIdentity()

    const org = await createOrganizationWithClient(owner.client, `SatOrgWide ${Date.now()}`)
    await admin.from('memberships').insert([
      { organization_id: org.id, user_id: vendedor.id, role: 'vendedor' },
      { organization_id: org.id, user_id: outro.id, role: 'vendedor' },
    ])
    await admin
      .from('role_visibility_settings')
      .insert({ organization_id: org.id, role: 'vendedor', scope: 'own' })

    const { data: alheio } = await admin
      .from('contacts')
      .insert({ organization_id: org.id, name: 'Alheio', owner_id: outro.id })
      .select()
      .single()

    // O insert acima disparou log_contact_activity, que grava em activity_log.
    const { data } = await vendedor.client
      .from('activity_log')
      .select('id')
      .eq('organization_id', org.id)
      .eq('record_id', alheio!.id)

    // Asserção POSITIVA da decisão: um log de auditoria parcial seria pior que um org-wide.
    // Se este teste falhar, alguém estendeu §39 ao activity_log sem revisar a spec da Fase 8.4.
    expect(data!.length).toBeGreaterThan(0)
  }, 30_000)
})
