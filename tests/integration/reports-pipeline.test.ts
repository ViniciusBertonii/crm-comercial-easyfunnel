// tests/integration/reports-pipeline.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { createOrganizationWithClient } from '@/server/organizations'
import { resolveReportFilters } from '@/server/reports/filters'
import { getPipelineReportWithClient } from '@/server/reports/pipeline'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient<Database>(url, serviceKey)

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

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()

describe('getPipelineReportWithClient — snapshot por etapa + escopo por papel + cross-org', () => {
  it('agrega valor / contagem / parados por etapa aberta e média de dias das transições fechadas', async () => {
    const suffix = Date.now()

    // --- Org A: gestor + vendedor ---
    const gestorEmail = `pipe-gestor-${suffix}@teste.local`
    const gestorUser = await createConfirmedUser(gestorEmail)
    const gestorClient = await signIn(gestorEmail)
    const orgA = await createOrganizationWithClient(gestorClient, 'Pipeline Org A')
    await admin
      .from('memberships')
      .update({ role: 'gestor' })
      .eq('organization_id', orgA.id)
      .eq('user_id', gestorUser.id)

    const { client: vendedorClient, userId: vendedorId } = await addMember(
      orgA.id,
      `pipe-vendedor-${suffix}@teste.local`,
      'vendedor',
    )

    const { data: pipeline } = await gestorClient
      .from('pipelines')
      .insert({ organization_id: orgA.id, name: 'Pipe A' })
      .select('id')
      .single()

    const mkStage = async (
      name: string,
      position: number,
      stageType: Database['public']['Enums']['pipeline_stage_type'],
    ) => {
      const { data, error } = await gestorClient
        .from('pipeline_stages')
        .insert({ pipeline_id: pipeline!.id, name, position, stage_type: stageType })
        .select('id')
        .single()
      if (error) throw error
      return data!.id
    }
    const s0 = await mkStage('Prospecção', 0, 'open')
    const s1 = await mkStage('Qualificação', 1, 'open')
    const s2 = await mkStage('Proposta', 2, 'open')
    await mkStage('Ganho', 3, 'won')
    await mkStage('Perdido', 4, 'lost')

    const { data: contact } = await gestorClient
      .from('contacts')
      .insert({ organization_id: orgA.id, name: 'Contato A' })
      .select('id')
      .single()

    const mkDeal = async (
      title: string,
      ownerId: string,
      stageId: string,
      value: number,
      stageEnteredAt?: string,
    ) => {
      const { data, error } = await gestorClient
        .from('deals')
        .insert({
          organization_id: orgA.id,
          pipeline_id: pipeline!.id,
          stage_id: stageId,
          title,
          contact_id: contact!.id,
          owner_id: ownerId,
          value,
          ...(stageEnteredAt ? { stage_entered_at: stageEnteredAt } : {}),
        })
        .select('id')
        .single()
      if (error) throw error
      return data!.id
    }

    // Negócios abertos atuais (snapshot). "parado" = stage_entered_at > 14 dias atrás.
    await mkDeal('G-s0', gestorUser.id, s0, 1000, daysAgo(20)) // parado
    await mkDeal('G-s1', gestorUser.id, s1, 2000, daysAgo(2))
    await mkDeal('V-s0', vendedorId, s0, 500, daysAgo(30)) // parado
    await mkDeal('V-s1', vendedorId, s1, 3000, daysAgo(10))
    const dV_s2 = await mkDeal('V-s2', vendedorId, s2, 7000, daysAgo(20)) // parado

    // Deal do gestor que percorre s0 -> s1 -> s2: o trigger (Task 6) fecha os
    // intervalos anteriores com duração ~0 e mantém o aberto em s2.
    const dMove = await mkDeal('G-move', gestorUser.id, s0, 1500)
    const move = async (dealId: string, stageId: string) => {
      const { error } = await admin.from('deals').update({ stage_id: stageId }).eq('id', dealId)
      if (error) throw error
    }
    await move(dMove, s1)
    await move(dMove, s2)

    // Intervalos FECHADOS determinísticos na etapa s2 (deal do vendedor) -> média 4 dias.
    const insHist = async (dealId: string, stageId: string, enteredAt: string, leftAt: string) => {
      const { error } = await admin.from('deal_stage_history').insert({
        organization_id: orgA.id,
        deal_id: dealId,
        stage_id: stageId,
        stage_type: 'open',
        entered_at: enteredAt,
        left_at: leftAt,
      })
      if (error) throw error
    }
    await insHist(dV_s2, s2, daysAgo(13), daysAgo(10)) // 3 dias
    await insHist(dV_s2, s2, daysAgo(9), daysAgo(4)) // 5 dias

    // --- Org B: pipeline + negócio próprios; o mesmo vendedor é membro ---
    const orgB = await createOrganizationWithClient(vendedorClient, 'Pipeline Org B')
    const { data: pipelineB } = await vendedorClient
      .from('pipelines')
      .insert({ organization_id: orgB.id, name: 'Pipe B' })
      .select('id')
      .single()
    const { data: sB } = await vendedorClient
      .from('pipeline_stages')
      .insert({ pipeline_id: pipelineB!.id, name: 'B0', position: 0, stage_type: 'open' })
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
      stage_id: sB!.id,
      title: 'DB',
      contact_id: contactB!.id,
      owner_id: vendedorId,
      value: 999999,
    })
    if (dealBError) throw dealBError

    // --- Relatório do gestor (org toda, pipeline A) ---
    const gestorFilters = await resolveReportFilters(
      gestorClient,
      { pipeline: pipeline!.id },
      { viewerId: gestorUser.id, role: 'gestor' },
    )
    const gestor = await getPipelineReportWithClient(gestorClient, gestorFilters, orgA.id)

    expect(gestor.stuckThresholdDays).toBe(14)
    expect(gestor.stages.map((s) => s.stageName)).toEqual(['Prospecção', 'Qualificação', 'Proposta'])

    const [gs0, gs1, gs2] = gestor.stages
    expect(gs0.dealCount).toBe(2) // G-s0 + V-s0
    expect(gs0.totalValue).toBe(1500)
    expect(gs0.stuckCount).toBe(2)

    expect(gs1.dealCount).toBe(2) // G-s1 + V-s1
    expect(gs1.totalValue).toBe(5000)
    expect(gs1.stuckCount).toBe(0)

    expect(gs2.dealCount).toBe(2) // V-s2 + G-move
    expect(gs2.totalValue).toBe(8500)
    expect(gs2.stuckCount).toBe(1) // V-s2 (20 dias); G-move entrou agora
    expect(gs2.avgDaysInStage).toBe(4) // (3 + 5) / 2

    // s0 / s1 têm só os intervalos ~0 do G-move
    expect(gs0.avgDaysInStage).toBe(0)
    expect(gs1.avgDaysInStage).toBe(0)

    // cross-org: soma total do pipeline A não inclui os 999999 da org B
    expect(gestor.stages.reduce((sum, s) => sum + s.totalValue, 0)).toBe(15000)

    // --- Relatório do vendedor (só os próprios negócios) ---
    const vendedorFilters = await resolveReportFilters(
      vendedorClient,
      { pipeline: pipeline!.id },
      { viewerId: vendedorId, role: 'vendedor' },
    )
    const vendedor = await getPipelineReportWithClient(vendedorClient, vendedorFilters, orgA.id)

    expect(vendedor.stages.map((s) => s.dealCount)).toEqual([1, 1, 1])
    expect(vendedor.stages.map((s) => s.totalValue)).toEqual([500, 3000, 7000])
    expect(vendedor.stages.map((s) => s.stuckCount)).toEqual([1, 0, 1])
    expect(vendedor.stages[2].avgDaysInStage).toBe(4) // intervalos fechados de V-s2
    expect(vendedor.stages[0].avgDaysInStage).toBe(0) // G-move é do gestor, fora do escopo
  }, 60_000)

  it('não trunca quando a etapa tem mais de 1000 negócios abertos nem mais de 1000 intervalos de histórico', async () => {
    const suffix = Date.now()

    const gestorEmail = `pipe-volume-gestor-${suffix}@teste.local`
    const gestorUser = await createConfirmedUser(gestorEmail)
    const gestorClient = await signIn(gestorEmail)
    const org = await createOrganizationWithClient(gestorClient, 'Pipeline Volume Org')
    await admin
      .from('memberships')
      .update({ role: 'gestor' })
      .eq('organization_id', org.id)
      .eq('user_id', gestorUser.id)

    const { data: pipeline } = await gestorClient
      .from('pipelines')
      .insert({ organization_id: org.id, name: 'Pipe Volume' })
      .select('id')
      .single()
    const { data: stage } = await gestorClient
      .from('pipeline_stages')
      .insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0, stage_type: 'open' })
      .select('id')
      .single()
    const { data: contact } = await gestorClient
      .from('contacts')
      .insert({ organization_id: org.id, name: 'Contato Volume' })
      .select('id')
      .single()

    // 1100 negócios abertos na mesma etapa — passa de 1000 (o teto do PostgREST).
    const dealRows = Array.from({ length: 1100 }, (_, i) => ({
      organization_id: org.id,
      pipeline_id: pipeline!.id,
      stage_id: stage!.id,
      title: `Deal ${i}`,
      contact_id: contact!.id,
      owner_id: gestorUser.id,
      value: 10,
    }))
    for (let i = 0; i < dealRows.length; i += 500) {
      const { error } = await admin.from('deals').insert(dealRows.slice(i, i + 500))
      if (error) throw error
    }

    // 1100 intervalos fechados de histórico na mesma etapa, para o mesmo deal, com
    // duração 0 (não afeta a média, só a contagem de linhas retornadas pela query).
    const { data: anyDeal } = await admin
      .from('deals')
      .select('id')
      .eq('organization_id', org.id)
      .limit(1)
      .single()
    const historyRows = Array.from({ length: 1100 }, () => ({
      organization_id: org.id,
      deal_id: anyDeal!.id,
      stage_id: stage!.id,
      stage_type: 'open' as const,
      entered_at: new Date(Date.now() - 86_400_000).toISOString(),
      left_at: new Date().toISOString(),
    }))
    for (let i = 0; i < historyRows.length; i += 500) {
      const { error } = await admin.from('deal_stage_history').insert(historyRows.slice(i, i + 500))
      if (error) throw error
    }

    const filters = await resolveReportFilters(
      gestorClient,
      { pipeline: pipeline!.id },
      { viewerId: gestorUser.id, role: 'gestor' },
    )
    const result = await getPipelineReportWithClient(gestorClient, filters, org.id)

    // 1100 negócios reais + 1 negócio semeado antes deles (via mkDeal de outro it não
    // roda aqui — esta org é isolada). dealCount tem que refletir os 1100 inseridos.
    expect(result.stages[0].dealCount).toBe(1100)
    // 1100 intervalos de histórico do PRÓPRIO teste + os que o trigger já criou ao
    // inserir os 1100 deals (1 aberto cada, sem left_at, não entram no avg) — o avg
    // conta só os fechados: os 1100 que este teste inseriu diretamente, todos com
    // duração ~86400s = 1 dia.
    expect(result.stages[0].avgDaysInStage).toBe(1)
  }, 120_000)
})
