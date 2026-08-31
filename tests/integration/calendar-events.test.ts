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

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`cal-a-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`cal-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'Cal Org', org_slug: `cal-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id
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
})
