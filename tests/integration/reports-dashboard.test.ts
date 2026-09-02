// tests/integration/reports-dashboard.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { createOrganizationWithClient } from '@/server/organizations'
import { resolveReportFilters } from '@/server/reports/filters'
import { getDashboardReportWithClient } from '@/server/reports/dashboard'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: 'senha-teste-123',
    email_confirm: true,
  })
  if (error) throw error
  return data.user!
}

async function signIn(email: string) {
  const client = createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password: 'senha-teste-123' })
  if (error) throw error
  return client
}

async function addMember(
  orgId: string,
  email: string,
  role: Database['public']['Enums']['membership_role'],
) {
  const user = await createConfirmedUser(email)
  const { error } = await admin
    .from('memberships')
    .insert({ organization_id: orgId, user_id: user.id, role })
  if (error) throw error
  return { client: await signIn(email), userId: user.id }
}

describe('getDashboardReportWithClient — KPIs por escopo + isolamento cross-org', () => {
  it('gestor vê a org toda; vendedor só os próprios números; org B nunca entra na org A', async () => {
    const suffix = Date.now()
    const now = new Date()
    const nowISO = now.toISOString()
    const sixtyDaysAgoISO = new Date(now.getTime() - 60 * 86_400_000).toISOString()

    // --- Org A: gestor + vendedor ---
    const gestorEmail = `dash-gestor-${suffix}@teste.local`
    const gestorUser = await createConfirmedUser(gestorEmail)
    const gestorClient = await signIn(gestorEmail)
    const orgA = await createOrganizationWithClient(gestorClient, 'Dashboard Org A')
    await admin
      .from('memberships')
      .update({ role: 'gestor' })
      .eq('organization_id', orgA.id)
      .eq('user_id', gestorUser.id)

    const { client: vendedorClient, userId: vendedorId } = await addMember(
      orgA.id,
      `dash-vendedor-${suffix}@teste.local`,
      'vendedor',
    )

    const { data: pipeline } = await gestorClient
      .from('pipelines')
      .insert({ organization_id: orgA.id, name: 'Funil A' })
      .select('id')
      .single()
    const { data: openStage } = await gestorClient
      .from('pipeline_stages')
      .insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0, stage_type: 'open', probability: 40 })
      .select('id')
      .single()
    const { data: wonStage } = await gestorClient
      .from('pipeline_stages')
      .insert({ pipeline_id: pipeline!.id, name: 'Ganho', position: 1, stage_type: 'won', probability: 100 })
      .select('id')
      .single()
    const { data: lostStage } = await gestorClient
      .from('pipeline_stages')
      .insert({ pipeline_id: pipeline!.id, name: 'Perdido', position: 2, stage_type: 'lost', probability: 0 })
      .select('id')
      .single()
    const { data: contact } = await gestorClient
      .from('contacts')
      .insert({ organization_id: orgA.id, name: 'Contato A' })
      .select('id')
      .single()

    // `created_at` explícito em todos os negócios do período: o relógio do Postgres na
    // nuvem está minutos à frente do relógio local que gera `filters.period.end`, então
    // um `created_at` default (now() do servidor) cairia FORA do período e zeraria
    // `dealsCreated`. Fixar o valor torna o teste determinístico.
    const insertDeal = async (fields: Partial<Database['public']['Tables']['deals']['Insert']>) => {
      const { error } = await gestorClient.from('deals').insert({
        organization_id: orgA.id,
        pipeline_id: pipeline!.id,
        stage_id: openStage!.id,
        title: 'Negócio',
        contact_id: contact!.id,
        created_at: nowISO,
        ...fields,
      })
      if (error) throw error
    }

    await insertDeal({ owner_id: vendedorId, value: 1000, stage_id: wonStage!.id, closed_at: nowISO, title: 'Ganho V1' })
    await insertDeal({ owner_id: vendedorId, value: 3000, stage_id: wonStage!.id, closed_at: nowISO, title: 'Ganho V2' })
    await insertDeal({ owner_id: gestorUser.id, value: 5000, stage_id: wonStage!.id, closed_at: nowISO, title: 'Ganho G1' })
    await insertDeal({ owner_id: vendedorId, value: 2000, stage_id: lostStage!.id, closed_at: nowISO, title: 'Perdido V1' })
    // Negócio aberto antigo (criado fora do período): entra só no snapshot de pipeline/forecast.
    await insertDeal({
      owner_id: vendedorId,
      value: 8000,
      stage_id: openStage!.id,
      created_at: sixtyDaysAgoISO,
      title: 'Aberto antigo V',
    })

    // Atividades: 3 do vendedor, 2 do gestor, todas no período.
    for (let i = 0; i < 3; i++) {
      const { error } = await vendedorClient.from('activities').insert({
        organization_id: orgA.id,
        type: 'call',
        owner_id: vendedorId,
        contact_id: contact!.id,
        occurred_at: nowISO,
      })
      if (error) throw error
    }
    for (let i = 0; i < 2; i++) {
      const { error } = await gestorClient.from('activities').insert({
        organization_id: orgA.id,
        type: 'call',
        owner_id: gestorUser.id,
        contact_id: contact!.id,
        occurred_at: nowISO,
      })
      if (error) throw error
    }

    // --- Org B com o MESMO vendedor como membro + 1 negócio ganho gordo ---
    const orgB = await createOrganizationWithClient(vendedorClient, 'Dashboard Org B')
    const { data: pipelineB } = await vendedorClient
      .from('pipelines')
      .insert({ organization_id: orgB.id, name: 'Funil B' })
      .select('id')
      .single()
    const { data: wonStageB } = await vendedorClient
      .from('pipeline_stages')
      .insert({ pipeline_id: pipelineB!.id, name: 'Ganho', position: 0, stage_type: 'won', probability: 100 })
      .select('id')
      .single()
    const { data: contactB } = await vendedorClient
      .from('contacts')
      .insert({ organization_id: orgB.id, name: 'Contato B' })
      .select('id')
      .single()
    const { error: dealBError } = await vendedorClient.from('deals').insert({
      organization_id: orgB.id,
      pipeline_id: pipelineB!.id,
      stage_id: wonStageB!.id,
      title: 'Ganho gigante B',
      contact_id: contactB!.id,
      owner_id: vendedorId,
      value: 99999,
      closed_at: nowISO,
    })
    if (dealBError) throw dealBError

    // --- Dashboard do gestor (org toda) ---
    const gestorFilters = await resolveReportFilters(
      gestorClient,
      {},
      { viewerId: gestorUser.id, role: 'gestor' },
    )
    const gestorResult = await getDashboardReportWithClient(gestorClient, gestorFilters, orgA.id)

    expect(gestorResult.kpis.dealsWon).toBe(3)
    expect(gestorResult.kpis.revenueWon).toBe(9000)
    expect(gestorResult.kpis.dealsLost).toBe(1)
    expect(gestorResult.kpis.dealsCreated).toBe(4)
    expect(gestorResult.kpis.pipelineValue).toBe(8000)
    expect(gestorResult.kpis.conversionRate).toBe(75) // 3 / (3 + 1)
    expect(gestorResult.kpis.weightedForecast).toBe(3200) // 8000 * 40 / 100
    expect(gestorResult.kpis.activities).toBe(5)

    // --- Dashboard do vendedor (só os próprios) ---
    const vendedorFilters = await resolveReportFilters(
      vendedorClient,
      {},
      { viewerId: vendedorId, role: 'vendedor' },
    )
    const vendedorResult = await getDashboardReportWithClient(vendedorClient, vendedorFilters, orgA.id)

    expect(vendedorResult.kpis.dealsWon).toBe(2)
    expect(vendedorResult.kpis.revenueWon).toBe(4000)
    expect(vendedorResult.kpis.dealsLost).toBe(1)
    expect(vendedorResult.kpis.conversionRate).toBe(66.7) // 2 / (2 + 1)
    expect(vendedorResult.kpis.pipelineValue).toBe(8000)
    expect(vendedorResult.kpis.weightedForecast).toBe(3200)
    expect(vendedorResult.kpis.activities).toBe(3)

    // --- Cross-org: o negócio de 99999 da org B NÃO entra na org A ---
    expect(vendedorResult.kpis.revenueWon).toBe(4000)
    expect(vendedorResult.kpis.dealsWon).toBe(2)
    // revenueSeries também só soma o que é da org A.
    const seriesTotal = vendedorResult.revenueSeries.reduce((s, p) => s + p.value, 0)
    expect(seriesTotal).toBe(4000)
  }, 60_000)
})
