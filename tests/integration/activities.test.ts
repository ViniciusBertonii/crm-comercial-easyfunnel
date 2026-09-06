import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('isolamento e ownership de activities entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let orgBId: string
  let contactAId: string
  let activityAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`act-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`act-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`act-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`act-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Act A Org', org_slug: `act-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    const { data: orgB, error: errB } = await clientB.rpc('create_organization', {
      org_name: 'Act B Org', org_slug: `act-b-org-${suffix}`,
    })
    if (errB) throw errB
    orgBId = (orgB as { id: string }).id

    const { data: contact } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato Act A' }).select().single()
    contactAId = contact!.id

    const { data: activity, error: errActivity } = await clientA
      .from('activities')
      .insert({ organization_id: orgAId, type: 'call', occurred_at: new Date().toISOString(), contact_id: contactAId, result: 'Atendeu' })
      .select()
      .single()
    if (errActivity) throw errActivity
    activityAId = activity.id
  })

  it('usuário A vê a atividade que criou', async () => {
    const { data } = await clientA.from('activities').select('*').eq('id', activityAId)
    expect(data).toHaveLength(1)
  })

  it('usuário B não vê a atividade da organização A', async () => {
    const { data } = await clientB.from('activities').select('*').eq('id', activityAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue atualizar nem excluir a atividade da organização A', async () => {
    const { data: updateData } = await clientB.from('activities').update({ result: 'Hackeado' }).eq('id', activityAId).select()
    expect(updateData).toEqual([])
    await clientB.from('activities').delete().eq('id', activityAId)
    const { data } = await clientA.from('activities').select('*').eq('id', activityAId)
    expect(data).toHaveLength(1)
  })

  it('aceita uma atividade solta, sem nenhum vínculo', async () => {
    const { error } = await clientA
      .from('activities')
      .insert({ organization_id: orgAId, type: 'note', occurred_at: new Date().toISOString() })
    expect(error).toBeNull()
  })

  it('rejeita contact_id de outra organização', async () => {
    const { data: contactB } = await clientB.from('contacts').insert({ organization_id: orgBId, name: 'Contato B' }).select().single()
    const { error } = await clientA
      .from('activities')
      .insert({ organization_id: orgAId, type: 'call', occurred_at: new Date().toISOString(), contact_id: contactB!.id })
    expect(error).not.toBeNull()
  })

  it('rejeita source_task_id de outra organização', async () => {
    const { data: taskB } = await clientB
      .from('tasks')
      .insert({ organization_id: orgBId, title: 'Tarefa B', type: 'general' })
      .select()
      .single()
    const { error } = await clientA
      .from('activities')
      .insert({ organization_id: orgAId, type: 'note', occurred_at: new Date().toISOString(), source_task_id: taskB!.id })
    expect(error).not.toBeNull()
  })
})
