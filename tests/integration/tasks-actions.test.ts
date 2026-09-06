import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createTaskWithClient, updateTaskWithClient, deleteTaskWithClient } from '@/server/tasks'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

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
