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

  it('deal_stage_history com scope=own: vendedor lê o próprio histórico, não o do colega', async () => {
    // Guarda-corrego contra regressão silenciosa: desde a Task 11b (perf fix), a policy de
    // deal_stage_history NÃO chama mais record_visible_to_current_user diretamente — ela
    // depende inteiramente de deals_select_org aplicar essa checagem quando `deals` é lida
    // dentro do exists (ver supabase/migrations/20260906140000_satellite_visibility_perf.sql).
    // Se alguém no futuro "otimizar" deals_select_org do mesmo jeito (trocando o predicado de
    // visibilidade por só organization_id), este teste é o único que pega isso — a suíte de
    // deal_stage_history existente só cobre isolamento cross-org, não scope='own' intra-org.
    const admin = adminClient()
    const owner = await takeIdentity()
    const vendedor = await takeIdentity()
    const outro = await takeIdentity()

    const org = await createOrganizationWithClient(owner.client, `SatDSH ${Date.now()}`)
    await admin.from('memberships').insert([
      { organization_id: org.id, user_id: vendedor.id, role: 'vendedor' },
      { organization_id: org.id, user_id: outro.id, role: 'vendedor' },
    ])
    await admin
      .from('role_visibility_settings')
      .insert({ organization_id: org.id, role: 'vendedor', scope: 'own' })

    const { data: p } = await admin.from('pipelines').insert({ organization_id: org.id, name: 'P' }).select().single()
    const { data: stage } = await admin
      .from('pipeline_stages')
      .insert({ pipeline_id: p!.id, name: 'A', position: 0, stage_type: 'open' })
      .select()
      .single()
    const { data: contacts } = await admin
      .from('contacts')
      .insert([
        { organization_id: org.id, name: 'Meu', owner_id: vendedor.id },
        { organization_id: org.id, name: 'Alheio', owner_id: outro.id },
      ])
      .select()
    const meuContact = contacts!.find((c) => c.name === 'Meu')!
    const alheioContact = contacts!.find((c) => c.name === 'Alheio')!

    // Cada insert dispara o trigger que grava a linha inicial em deal_stage_history.
    const { data: deals } = await admin
      .from('deals')
      .insert([
        {
          organization_id: org.id,
          pipeline_id: p!.id,
          stage_id: stage!.id,
          title: 'Meu negócio',
          contact_id: meuContact.id,
          owner_id: vendedor.id,
        },
        {
          organization_id: org.id,
          pipeline_id: p!.id,
          stage_id: stage!.id,
          title: 'Negócio alheio',
          contact_id: alheioContact.id,
          owner_id: outro.id,
        },
      ])
      .select()
    const meuDeal = deals!.find((d) => d.title === 'Meu negócio')!
    const alheioDeal = deals!.find((d) => d.title === 'Negócio alheio')!

    const { data: ownHistory } = await vendedor.client
      .from('deal_stage_history')
      .select('deal_id')
      .eq('deal_id', meuDeal.id)
    expect(ownHistory!.length).toBeGreaterThan(0)

    const { data: otherHistory, error } = await vendedor.client
      .from('deal_stage_history')
      .select('deal_id')
      .eq('deal_id', alheioDeal.id)
    expect(error).toBeNull()
    expect(otherHistory).toEqual([])
  }, 30_000)

  it('achado 3 da fix wave final da 8.4: vendedor com scope=own não edita nem apaga nota de registro que não pode ler', async () => {
    // `src/server/notes.ts` sempre faz `.select()` em update/delete, e o RETURNING reaplica a
    // policy de SELECT — então testar via essas funções mascararia o achado (o `.select()`
    // vazio já abortaria a statement mesmo com a policy de update/delete antiga). Este teste
    // vai direto no RLS da tabela, sem `.select()`, para provar que `notes_update_org` e
    // `notes_delete_org` em si (não só um acidente de RETURNING) bloqueiam a escrita.
    const admin = adminClient()
    const owner = await takeIdentity()
    const vendedor = await takeIdentity()
    const outro = await takeIdentity()

    const org = await createOrganizationWithClient(owner.client, `SatNotesWrite ${Date.now()}`)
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

    const { data: alheiaNote } = await admin
      .from('notes')
      .insert({ organization_id: org.id, record_type: 'contact', record_id: alheio!.id, author_id: outro.id, content: 'nota alheia' })
      .select()
      .single()

    await vendedor.client.from('notes').update({ content: 'editado' }).eq('id', alheiaNote!.id)
    const { data: afterUpdate } = await admin.from('notes').select('content').eq('id', alheiaNote!.id).single()
    expect(afterUpdate!.content).toEqual('nota alheia') // update foi bloqueado pela RLS

    await vendedor.client.from('notes').delete().eq('id', alheiaNote!.id)
    const { data: afterDelete } = await admin.from('notes').select('id').eq('id', alheiaNote!.id).maybeSingle()
    expect(afterDelete).not.toBeNull() // delete foi bloqueado pela RLS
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
