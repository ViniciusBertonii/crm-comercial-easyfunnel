// tests/integration/home-upcoming-task.test.ts
import { describe, it, expect } from 'vitest'
import { createOrganizationWithClient } from '@/server/organizations'
import { getHomeDataWithClient } from '@/server/home'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('getHomeDataWithClient — motivo no_upcoming_task', () => {
  it('negócio sem tarefa pendente futura entra na lista com o motivo; com tarefa futura, não entra por esse motivo', async () => {
    const s = Date.now()
    const owner = await createConfirmedUser(`home-upcoming-${s}@teste.local`)
    const client = await signIn(`home-upcoming-${s}@teste.local`)
    const org = await createOrganizationWithClient(client, 'Home Upcoming')
    const ownerId = owner.id

    const { data: company } = await client.from('companies').insert({ organization_id: org.id, name: 'Acme' }).select().single()
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: org.id, name: 'P' }).select().single()
    const { data: stage } = await client
      .from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 1, stage_type: 'open' }).select().single()

    const { data: dealNoTask } = await client
      .from('deals').insert({ organization_id: org.id, pipeline_id: pipeline!.id, stage_id: stage!.id, company_id: company!.id, title: 'Sem tarefa futura', owner_id: ownerId }).select().single()
    const { data: dealWithTask } = await client
      .from('deals').insert({ organization_id: org.id, pipeline_id: pipeline!.id, stage_id: stage!.id, company_id: company!.id, title: 'Com tarefa futura', owner_id: ownerId }).select().single()

    const future = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)
    await client.from('tasks').insert({
      organization_id: org.id, deal_id: dealWithTask!.id, owner_id: ownerId, title: 'Ligar', status: 'pending', due_date: future,
    })

    const home = await getHomeDataWithClient(client, org.id, ownerId, 'vendedor')
    const noTaskEntry = home.dealsNeedingAttention.find((d) => d.id === dealNoTask!.id)
    const withTaskEntry = home.dealsNeedingAttention.find((d) => d.id === dealWithTask!.id)

    expect(noTaskEntry?.reasons).toContain('no_upcoming_task')
    expect(withTaskEntry?.reasons ?? []).not.toContain('no_upcoming_task')
  }, 15_000)
})
