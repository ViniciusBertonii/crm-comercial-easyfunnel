import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createOrganizationWithClient } from '@/server/organizations'
import { getSellersReportWithClient } from '@/server/reports/sellers'
import { getLocalDateISO, addLocalDays } from '@/lib/dates'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password: 'senha-teste-123', email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string) {
  const client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
  const { error } = await client.auth.signInWithPassword({ email, password: 'senha-teste-123' })
  if (error) throw error
  return client
}

describe('getSellersReportWithClient — % da meta por vendedor', () => {
  it('vendedor com meta ativa ganha goalPct; sem meta ativa, goalPct é null', async () => {
    const s = Date.now()
    const seller = await createConfirmedUser(`sellers-goal-${s}@teste.local`)
    const client = await signIn(`sellers-goal-${s}@teste.local`)
    const org = await createOrganizationWithClient(client, 'Sellers Goal Org')
    const sellerId = seller.id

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
