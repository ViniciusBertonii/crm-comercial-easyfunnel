import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('reschedule_task', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rt-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`rt-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`rt-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`rt-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'RT A Org', org_slug: `rt-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'RT B Org', org_slug: `rt-b-org-${suffix}` })
  })

  it('reagenda data e horário, e o evento espelho acompanha', async () => {
    const { data: task } = await clientA
      .from('tasks')
      .insert({ organization_id: orgAId, title: 'Ligação', type: 'call', due_date: '2026-09-20', due_time: '09:00' })
      .select()
      .single()

    const { data, error } = await clientA.rpc('reschedule_task', {
      p_task_id: task!.id, p_due_date: '2026-09-22', p_due_time: '15:30',
    })
    expect(error).toBeNull()
    expect(data.due_date).toBe('2026-09-22')
    expect(data.due_time).toBe('15:30:00')

    const { data: event } = await clientA.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(String(event![0].starts_at)).toContain('2026-09-22')
    expect(String(event![0].starts_at)).toContain('15:30')
  })

  it('reagendar sem horário remove o evento espelho', async () => {
    const { data: task } = await clientA
      .from('tasks')
      .insert({ organization_id: orgAId, title: 'Vai virar sem horário', type: 'call', due_date: '2026-09-20', due_time: '09:00' })
      .select()
      .single()

    await clientA.rpc('reschedule_task', { p_task_id: task!.id, p_due_date: '2026-09-25' })
    const { data: event } = await clientA.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(event).toEqual([])
  })

  it('usuário B não consegue reagendar uma tarefa da organização A', async () => {
    const { data: task } = await clientA
      .from('tasks').insert({ organization_id: orgAId, title: 'Tarefa A', type: 'general' }).select().single()
    const { error } = await clientB.rpc('reschedule_task', { p_task_id: task!.id, p_due_date: '2026-09-30' })
    expect(error).not.toBeNull()
  })
})
