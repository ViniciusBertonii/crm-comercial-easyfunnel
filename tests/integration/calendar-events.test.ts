import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}

async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('calendar_events: espelho de tasks com due_date + due_time', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string
  // Achado 3 da revisão final da Fase 3: ao contrário de tasks.test.ts/activities.test.ts, este
  // arquivo testava só com uma organização do início ao fim. `calendar_events` só é escrita por
  // trigger (nenhum insert direto do client), mas ainda assim precisa do mesmo teste de isolamento
  // cross-org com dois usuários reais em duas organizações reais que o resto da suíte usa.
  let clientB: ReturnType<typeof createClient>
  let orgBId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`cal-a-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`cal-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'Cal Org', org_slug: `cal-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id

    await createConfirmedUser(`cal-b-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`cal-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgB, error: errorB } = await clientB.rpc('create_organization', {
      org_name: 'Cal Org B', org_slug: `cal-org-b-${suffix}`,
    })
    if (errorB) throw errorB
    orgBId = (orgB as { id: string }).id
  })

  it('tarefa sem due_time não gera evento', async () => {
    const { data: task } = await client
      .from('tasks').insert({ organization_id: orgId, title: 'Sem horário', type: 'general', due_date: '2026-09-10' }).select().single()
    const { data } = await client.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(data).toEqual([])
  })

  it('tarefa com due_date + due_time gera um evento espelho', async () => {
    const { data: task } = await client
      .from('tasks')
      .insert({ organization_id: orgId, title: 'Reunião com cliente', type: 'meeting', due_date: '2026-09-10', due_time: '14:00' })
      .select()
      .single()
    const { data } = await client.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(data).toHaveLength(1)
    expect(data![0].title).toBe('Reunião com cliente')
    expect(String(data![0].starts_at)).toContain('2026-09-10')
    expect(String(data![0].starts_at)).toContain('14:00')
  })

  it('atualizar o título/horário da tarefa atualiza o evento espelho', async () => {
    const { data: task } = await client
      .from('tasks')
      .insert({ organization_id: orgId, title: 'Original', type: 'call', due_date: '2026-09-11', due_time: '09:00' })
      .select()
      .single()
    await client.from('tasks').update({ title: 'Renomeada', due_time: '10:30' }).eq('id', task!.id)
    const { data } = await client.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(data).toHaveLength(1)
    expect(data![0].title).toBe('Renomeada')
    expect(String(data![0].starts_at)).toContain('10:30')
  })

  it('remover o horário da tarefa remove o evento espelho', async () => {
    const { data: task } = await client
      .from('tasks')
      .insert({ organization_id: orgId, title: 'Vai perder horário', type: 'call', due_date: '2026-09-12', due_time: '09:00' })
      .select()
      .single()
    await client.from('tasks').update({ due_time: null }).eq('id', task!.id)
    const { data } = await client.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(data).toEqual([])
  })

  it('excluir a tarefa remove o evento espelho (cascade)', async () => {
    const { data: task } = await client
      .from('tasks')
      .insert({ organization_id: orgId, title: 'Vai ser excluída', type: 'call', due_date: '2026-09-13', due_time: '09:00' })
      .select()
      .single()
    await client.from('tasks').delete().eq('id', task!.id)
    const { data } = await client.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(data).toEqual([])
  })

  it('client não consegue escrever em calendar_events diretamente', async () => {
    const { data: task } = await client
      .from('tasks').insert({ organization_id: orgId, title: 'Base', type: 'call', due_date: '2026-09-14', due_time: '09:00' }).select().single()
    const { error } = await client
      .from('calendar_events')
      .insert({ organization_id: orgId, task_id: task!.id, title: 'Forjado', type: 'call', starts_at: '2026-01-01T00:00:00' })
    expect(error).not.toBeNull()
  })

  // Achado 2 da revisão final da Fase 3: o trigger `sync_task_calendar_event` fazia upsert do
  // evento-espelho sempre que due_date/due_time não eram nulos, sem olhar `status`. `complete_task`
  // deleta o evento explicitamente ao concluir, mas não limpa due_date/due_time da tarefa — então
  // um `update` posterior numa tarefa já concluída disparava o trigger de novo e ressuscitava o
  // evento na Agenda. A correção (20260831191710_fix_sync_task_calendar_event_completed_status.sql)
  // exclui `status = 'completed'` da condição do trigger.
  it('atualizar uma tarefa já concluída não ressuscita o evento espelho', async () => {
    const { data: task } = await client
      .from('tasks')
      .insert({ organization_id: orgId, title: 'Vai ser concluída', type: 'call', due_date: '2026-09-16', due_time: '09:00' })
      .select()
      .single()

    // Confirma que o evento existe antes de concluir (sanity check do próprio cenário do teste).
    const { data: beforeComplete } = await client.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(beforeComplete).toHaveLength(1)

    const { error: completeError } = await client.rpc('complete_task', { p_task_id: task!.id })
    expect(completeError).toBeNull()

    const { data: afterComplete } = await client.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(afterComplete).toEqual([])

    // `update` direto na tarefa já concluída dispara o trigger AFTER UPDATE de novo. Antes da
    // correção do achado 2, isso reinseria o evento na Agenda mesmo com a tarefa concluída.
    const { error: updateError } = await client.from('tasks').update({ title: 'Renomeada após concluir' }).eq('id', task!.id)
    expect(updateError).toBeNull()

    const { data: afterUpdate } = await client.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(afterUpdate).toEqual([])
  })

  it('usuário B não consegue ler eventos da organização A via select em calendar_events', async () => {
    const { data: task } = await client
      .from('tasks')
      .insert({ organization_id: orgId, title: 'Só da organização A', type: 'call', due_date: '2026-09-17', due_time: '09:00' })
      .select()
      .single()

    const { data: ownEvent } = await client.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(ownEvent).toHaveLength(1)

    const { data: crossOrgEvent, error } = await clientB.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(error).toBeNull()
    expect(crossOrgEvent).toEqual([])

    // Sanity check: clientB/orgBId realmente existem e funcionam (não é um usuário sem organização).
    expect(orgBId).toBeTruthy()
  })
})
