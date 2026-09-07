import { describe, it, expect } from 'vitest'
import { createOrganizationWithClient } from '@/server/organizations'
import { getSellersReportWithClient } from '@/server/reports/sellers'
import { getLocalDateISO, addLocalDays } from '@/lib/dates'

import { adminClient, createConfirmedUser, takeIdentity } from '../helpers/supabase'
const admin = adminClient()

describe('getSellersReportWithClient — % da meta por vendedor', () => {
  it('vendedor com meta ativa ganha goalPct; sem meta ativa, goalPct é null', async () => {
    const s = Date.now()
    const { id: sellerId, client } = await takeIdentity()
    const org = await createOrganizationWithClient(client, 'Sellers Goal Org')

    // Segundo membro só precisa existir como linha em `memberships` — nunca autentica,
    // então `createConfirmedUser` (API admin) não consome o rate limit de sign-in.
    const other = await createConfirmedUser(`sellers-goal-other-${s}@teste.local`)
    await admin.from('memberships').insert({ organization_id: org.id, user_id: other.id, role: 'vendedor' })

    const { data: company } = await client.from('companies').insert({ organization_id: org.id, name: 'Acme' }).select().single()
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: org.id, name: 'P' }).select().single()
    const { data: openStage } = await client
      .from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 1, stage_type: 'open' }).select().single()
    await client.from('deals').insert({
      organization_id: org.id, pipeline_id: pipeline!.id, stage_id: openStage!.id, company_id: company!.id,
      title: 'Deal aberto', owner_id: sellerId, value: 1000,
    })

    const today = getLocalDateISO()
    await client.from('goals').insert({
      organization_id: org.id, metric: 'deals_won', target_value: 10,
      period_start: addLocalDays(today, -5), period_end: addLocalDays(today, 5),
      scope_type: 'user', user_id: sellerId,
    })

    const filters = {
      period: { start: new Date(0), end: new Date() }, pipelineId: null, ownerIds: null,
    } as never
    const result = await getSellersReportWithClient(client, filters, org.id)

    const sellerRow = result.rows.find((r) => r.ownerId === sellerId)
    const otherRow = result.rows.find((r) => r.ownerId === other.id)
    expect(sellerRow?.goalPct).not.toBeNull()
    expect(otherRow?.goalPct ?? null).toBeNull()
  }, 15_000)
})
