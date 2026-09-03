// tests/integration/reports-funnel.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { createOrganizationWithClient } from '@/server/organizations'
import { resolveReportFilters } from '@/server/reports/filters'
import { getFunnelReportWithClient } from '@/server/reports/funnel'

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

describe('getFunnelReportWithClient — contagem por etapa + escopo por papel + cross-org', () => {
  it('conta negócios distintos que entraram em cada etapa não-lost, respeitando dono e organização', async () => {
    const suffix = Date.now()
    // O trigger deal_stage_history grava entered_at com now() do Postgres (nuvem),
    // que costuma estar minutos à frente do relógio local. Empurrar o fim do período
    // 1h para o futuro torna a asserção determinística sob esse skew.
    const now = new Date(Date.now() + 60 * 60 * 1000)

    // --- Org A: gestor + vendedor ---
    const gestorEmail = `funnel-gestor-${suffix}@teste.local`
    const gestorUser = await createConfirmedUser(gestorEmail)
    const gestorClient = await signIn(gestorEmail)
    const orgA = await createOrganizationWithClient(gestorClient, 'Funnel Org A')
    await admin
      .from('memberships')
      .update({ role: 'gestor' })
      .eq('organization_id', orgA.id)
      .eq('user_id', gestorUser.id)

    const { client: vendedorClient, userId: vendedorId } = await addMember(
      orgA.id,
      `funnel-vendedor-${suffix}@teste.local`,
      'vendedor',
    )

    const { data: pipeline } = await gestorClient
      .from('pipelines')
      .insert({ organization_id: orgA.id, name: 'Funil A' })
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
    const s3 = await mkStage('Negociação', 3, 'open')
    const won = await mkStage('Ganho', 4, 'won')
    await mkStage('Perdido', 5, 'lost')

    const { data: contact } = await gestorClient
      .from('contacts')
      .insert({ organization_id: orgA.id, name: 'Contato A' })
      .select('id')
      .single()

    const mkDeal = async (title: string, ownerId: string) => {
      const { data, error } = await gestorClient
        .from('deals')
        .insert({
          organization_id: orgA.id,
          pipeline_id: pipeline!.id,
          stage_id: s0,
          title,
          contact_id: contact!.id,
          owner_id: ownerId,
        })
        .select('id')
        .single()
      if (error) throw error
      return data!.id
    }
    const d1 = await mkDeal('D1', vendedorId)
    const d2 = await mkDeal('D2', vendedorId)
    const d3 = await mkDeal('D3', vendedorId)
    const d4 = await mkDeal('D4', gestorUser.id)
    await mkDeal('D5', gestorUser.id) // fica em s0

    const move = async (dealId: string, stageId: string) => {
      const { error } = await admin.from('deals').update({ stage_id: stageId }).eq('id', dealId)
      if (error) throw error
    }
    // d1: s0 -> s1 -> s2
    await move(d1, s1)
    await move(d1, s2)
    // d2: s0 -> s1
    await move(d2, s1)
    // d3: s0 -> s1 -> s2 -> s3 -> won
    await move(d3, s1)
    await move(d3, s2)
    await move(d3, s3)
    await move(d3, won)
    // d4: s0 -> s1
    await move(d4, s1)

    // --- Org B: pipeline + negócio próprios; o mesmo vendedor é membro ---
    const orgB = await createOrganizationWithClient(vendedorClient, 'Funnel Org B')
    const { data: pipelineB } = await vendedorClient
      .from('pipelines')
      .insert({ organization_id: orgB.id, name: 'Funil B' })
      .select('id')
      .single()
    const { data: sB } = await vendedorClient
      .from('pipeline_stages')
      .insert({ pipeline_id: pipelineB!.id, name: 'AB', position: 0, stage_type: 'open' })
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
    })
    if (dealBError) throw dealBError

    // --- Funil do gestor (org toda, pipeline A) ---
    const gestorFilters = await resolveReportFilters(
      gestorClient,
      { pipeline: pipeline!.id },
      { viewerId: gestorUser.id, role: 'gestor' },
      now,
    )
    const gestorResult = await getFunnelReportWithClient(gestorClient, gestorFilters, orgA.id)

    expect(gestorResult.steps.map((s) => s.label)).toEqual([
      'Prospecção',
      'Qualificação',
      'Proposta',
      'Negociação',
      'Ganho',
    ])
    // s0: d1..d5 = 5 ; s1: d1,d2,d3,d4 = 4 ; s2: d1,d3 = 2 ; s3: d3 = 1 ; won: d3 = 1
    expect(gestorResult.steps.map((s) => s.count)).toEqual([5, 4, 2, 1, 1])
    expect(gestorResult.steps[0].pctOfTop).toBe(100)
    expect(gestorResult.steps[0].dropoffPct).toBeNull()
    expect(gestorResult.steps[1].dropoffPct).toBe(20) // (1 - 4/5) * 100

    // --- Funil do vendedor (só d1, d2, d3) ---
    const vendedorFilters = await resolveReportFilters(
      vendedorClient,
      { pipeline: pipeline!.id },
      { viewerId: vendedorId, role: 'vendedor' },
      now,
    )
    const vendedorResult = await getFunnelReportWithClient(vendedorClient, vendedorFilters, orgA.id)

    // s0: d1,d2,d3 = 3 ; s1: d1,d2,d3 = 3 ; s2: d1,d3 = 2 ; s3: d3 = 1 ; won: d3 = 1
    expect(vendedorResult.steps.map((s) => s.count)).toEqual([3, 3, 2, 1, 1])
    expect(vendedorResult.steps[4].pctOfTop).toBe(33.3)
  }, 60_000)

  it('ignora entrada em etapa registrada como "lost" no momento do evento, mesmo que a etapa hoje seja "open"', async () => {
    const suffix = Date.now()
    // Mesmo cuidado de skew do primeiro teste: o trigger grava entered_at com
    // now() do Postgres (nuvem), minutos à frente do relógio local.
    const now = new Date(Date.now() + 60 * 60 * 1000)

    const gestorEmail = `funnel-snapshot-gestor-${suffix}@teste.local`
    const gestorUser = await createConfirmedUser(gestorEmail)
    const gestorClient = await signIn(gestorEmail)
    const org = await createOrganizationWithClient(gestorClient, 'Funnel Snapshot Org')
    await admin
      .from('memberships')
      .update({ role: 'gestor' })
      .eq('organization_id', org.id)
      .eq('user_id', gestorUser.id)

    const { data: pipeline } = await gestorClient
      .from('pipelines')
      .insert({ organization_id: org.id, name: 'Pipe Snapshot' })
      .select('id')
      .single()
    // Etapa HOJE é 'open' — mas o evento de histórico do deal2 (abaixo) simula um
    // momento em que ela era 'lost' (reconfigurada depois pelo admin).
    const { data: stage } = await gestorClient
      .from('pipeline_stages')
      .insert({ pipeline_id: pipeline!.id, name: 'Reconfigurada', position: 0, stage_type: 'open' })
      .select('id')
      .single()
    // Etapa auxiliar só para hospedar o estágio ATUAL do deal2 sem que o trigger
    // grave, para 'Reconfigurada', uma segunda linha de histórico com snapshot 'open'
    // (o que mascararia o bug: `computeFunnel` deduplica por deal distinto por etapa,
    // então um segundo evento do MESMO deal na mesma etapa nunca muda a contagem).
    const { data: outraStage } = await gestorClient
      .from('pipeline_stages')
      .insert({ pipeline_id: pipeline!.id, name: 'Outra', position: 1, stage_type: 'open' })
      .select('id')
      .single()
    const { data: contact } = await gestorClient
      .from('contacts')
      .insert({ organization_id: org.id, name: 'Contato Snapshot' })
      .select('id')
      .single()
    // deal1: entra em 'Reconfigurada' de verdade agora — o trigger grava 1 linha de
    // histórico com stage_type='open' (a config atual da etapa). É a única entrada
    // que deve contar no funil.
    const { error: deal1Error } = await gestorClient.from('deals').insert({
      organization_id: org.id,
      pipeline_id: pipeline!.id,
      stage_id: stage!.id,
      title: 'Deal Snapshot 1',
      contact_id: contact!.id,
      owner_id: gestorUser.id,
      value: 100,
    })
    if (deal1Error) throw deal1Error
    // deal2: hoje está em 'Outra' (o trigger grava a própria linha de histórico
    // para 'Outra', irrelevante aqui). Simulamos separadamente, via admin, que ele
    // passou por 'Reconfigurada' no passado, quando ela estava congelada como
    // 'lost' — esse é o evento que o funil deve ignorar.
    const { data: deal2 } = await gestorClient
      .from('deals')
      .insert({
        organization_id: org.id,
        pipeline_id: pipeline!.id,
        stage_id: outraStage!.id,
        title: 'Deal Snapshot 2',
        contact_id: contact!.id,
        owner_id: gestorUser.id,
        value: 100,
      })
      .select('id')
      .single()
    const { error: histError } = await admin.from('deal_stage_history').insert({
      organization_id: org.id,
      deal_id: deal2!.id,
      stage_id: stage!.id,
      stage_type: 'lost',
      entered_at: new Date(Date.now() - 3600_000).toISOString(),
      left_at: new Date().toISOString(),
    })
    if (histError) throw histError

    const filters = await resolveReportFilters(
      gestorClient,
      { pipeline: pipeline!.id },
      { viewerId: gestorUser.id, role: 'gestor' },
      now,
    )
    const result = await getFunnelReportWithClient(gestorClient, filters, org.id)

    // A etapa aparece no funil (é 'open' hoje) com count 1 — só a entrada real do
    // deal1 (snapshot 'open') conta; a entrada histórica do deal2 (snapshot 'lost')
    // é ignorada, mesmo a etapa sendo 'open' hoje.
    const step = result.steps.find((s) => s.label === 'Reconfigurada')!
    expect(step.count).toBe(1)
  }, 30_000)
})
