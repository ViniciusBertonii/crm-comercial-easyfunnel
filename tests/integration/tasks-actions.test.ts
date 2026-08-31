import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createTaskWithClient, updateTaskWithClient, deleteTaskWithClient } from '@/server/tasks'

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

describe('tasks: CRUD via funções puras', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`taskact-a-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`taskact-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'TaskAct Org', org_slug: `taskact-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id
  })

  it('cria, atualiza e exclui uma tarefa', async () => {
    const task = await createTaskWithClient(client as never, orgId, { title: 'Ligar', type: 'call' })
    expect(task.title).toBe('Ligar')
    expect(task.status).toBe('pending')

    const updated = await updateTaskWithClient(client as never, task.id, { title: 'Ligar de novo', priority: 'high' })
    expect(updated.title).toBe('Ligar de novo')
    expect(updated.priority).toBe('high')

    await deleteTaskWithClient(client as never, task.id)
    const { data } = await client.from('tasks').select('*').eq('id', task.id)
    expect(data).toEqual([])
  })

  it('updateTaskWithClient ignora due_date/due_time mesmo se o tipo TS for contornado', async () => {
    const task = await createTaskWithClient(client as never, orgId, {
      title: 'Protegida', type: 'call', due_date: '2026-10-01', due_time: '09:00',
    })

    // O tipo TaskUpdateInput não permite due_date/due_time — este `as never` simula um chamador
    // que contorna o TypeScript, provando que a proteção é em runtime, não só em tipo. Reagendar
    // só pode acontecer via reschedule_task (Task 8), nunca por um update comum.
    await updateTaskWithClient(client as never, task.id, {
      title: 'Protegida Editada', due_date: '2026-12-25', due_time: '23:59',
    } as never)

    const { data: reloaded } = await client.from('tasks').select('*').eq('id', task.id).single()
    expect(reloaded!.title).toBe('Protegida Editada')
    expect(reloaded!.due_date).toBe('2026-10-01')
    expect(reloaded!.due_time).toBe('09:00:00')
  })
})
