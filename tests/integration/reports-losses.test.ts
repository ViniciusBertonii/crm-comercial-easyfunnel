// tests/integration/reports-losses.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { createOrganizationWithClient } from '@/server/organizations'
import { resolveReportFilters } from '@/server/reports/filters'
import { getLossesReportWithClient } from '@/server/reports/losses'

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

describe('getLossesReportWithClient — motivos de perda + etapa de origem + escopo + cross-org', () => {
  it('agrega perdas por motivo com quebra por dono/etapa e isola a organização', async () => {
    const suffix = Date.now()
    const now = new Date()
    const nowISO = now.toISOString()

    // --- Org A: gestor + vendedor ---
    const gestorEmail = `loss-gestor-${suffix}@teste.local`
    const vendedorEmail = `loss-vendedor-${suffix}@teste.local`
    const gestorUser = await createConfirmedUser(gestorEmail)
    const gestorClient = await signIn(gestorEmail)
    const orgA = await createOrganizationWithClient(gestorClient, 'Losses Org A')
    await admin
      .from('memberships')
      .update({ role: 'gestor' })
      .eq('organization_id', orgA.id)
      .eq('user_id', gestorUser.id)

    const { client: vendedorClient, userId: vendedorId } = await addMember(
      orgA.id,
      vendedorEmail,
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
    const sProposta = await mkStage('Proposta', 0, 'open')
    const sNegociacao = await mkStage('Negociação', 1, 'open')
    await mkStage('Ganho', 2, 'won')
    const sLost = await mkStage('Perdido', 3, 'lost')

    const { data: contact } = await gestorClient
      .from('contacts')
      .insert({ organization_id: orgA.id, name: 'Contato A' })
      .select('id')
      .single()

    const mkReason = async (label: string) => {
      const { data, error } = await gestorClient
        .from('loss_reasons')
        .insert({ organization_id: orgA.id, label })
        .select('id')
        .single()
      if (error) throw error
      return data!.id
    }
    const reasonPreco = await mkReason('Preço')
    const reasonConcorrente = await mkReason('Concorrente')

    // Cria negócio numa etapa aberta e depois move p/ Perdido (dispara o trigger
    // de deal_stage_history — a etapa de origem fica registrada).
    const mkLostFromOpen = async (opts: {
      ownerId: string
      fromStage: string
      reason: string
      value: number
    }) => {
      const { data, error } = await gestorClient
        .from('deals')
        .insert({
          organization_id: orgA.id,
          pipeline_id: pipeline!.id,
          stage_id: opts.fromStage,
          title: 'Negócio',
          contact_id: contact!.id,
          created_at: nowISO,
          owner_id: opts.ownerId,
          value: opts.value,
        })
        .select('id')
        .single()
      if (error) throw error
      const { error: upErr } = await gestorClient
        .from('deals')
        .update({ stage_id: sLost, loss_reason_id: opts.reason, closed_at: nowISO })
        .eq('id', data!.id)
      if (upErr) throw upErr
      return data!.id
    }

    // Preço: 2 perdas do vendedor (uma de Proposta, uma de Negociação)
    await mkLostFromOpen({ ownerId: vendedorId, fromStage: sProposta, reason: reasonPreco, value: 1000 })
    await mkLostFromOpen({
      ownerId: vendedorId,
      fromStage: sNegociacao,
      reason: reasonPreco,
      value: 2000,
    })
    // Concorrente: 1 perda do gestor de Proposta
    await mkLostFromOpen({
      ownerId: gestorUser.id,
      fromStage: sProposta,
      reason: reasonConcorrente,
      value: 5000,
    })
    // Concorrente: 1 perda do gestor criada DIRETO em Perdido (sem etapa de origem)
    const { error: directErr } = await gestorClient.from('deals').insert({
      organization_id: orgA.id,
      pipeline_id: pipeline!.id,
      stage_id: sLost,
      title: 'Negócio direto',
      contact_id: contact!.id,
      created_at: nowISO,
      closed_at: nowISO,
      owner_id: gestorUser.id,
      loss_reason_id: reasonConcorrente,
      value: 3000,
    })
    if (directErr) throw directErr

    // --- Org B: gestor também é membro; perda gorda que NÃO pode vazar p/ org A ---
    const orgB = await createOrganizationWithClient(gestorClient, 'Losses Org B')
    const { data: pipelineB } = await gestorClient
      .from('pipelines')
      .insert({ organization_id: orgB.id, name: 'Pipe B' })
      .select('id')
      .single()
    const { data: sLostB } = await gestorClient
      .from('pipeline_stages')
      .insert({ pipeline_id: pipelineB!.id, name: 'Perdido', position: 0, stage_type: 'lost' })
      .select('id')
      .single()
    const { data: contactB } = await gestorClient
      .from('contacts')
      .insert({ organization_id: orgB.id, name: 'Contato B' })
      .select('id')
      .single()
    const { data: reasonB } = await gestorClient
      .from('loss_reasons')
      .insert({ organization_id: orgB.id, label: 'Preço' })
      .select('id')
      .single()
    const { error: dealBErr } = await gestorClient.from('deals').insert({
      organization_id: orgB.id,
      pipeline_id: pipelineB!.id,
      stage_id: sLostB!.id,
      title: 'Perda gigante B',
      contact_id: contactB!.id,
      created_at: nowISO,
      closed_at: nowISO,
      owner_id: gestorUser.id,
      loss_reason_id: reasonB!.id,
      value: 999999,
    })
    if (dealBErr) throw dealBErr

    // --- Relatório do gestor (org toda) ---
    const gestorFilters = await resolveReportFilters(
      gestorClient,
      { pipeline: pipeline!.id },
      { viewerId: gestorUser.id, role: 'gestor' },
    )
    const gestor = await getLossesReportWithClient(gestorClient, gestorFilters, orgA.id)

    const preco = gestor.rows.find((r) => r.label === 'Preço')!
    const conc = gestor.rows.find((r) => r.label === 'Concorrente')!
    expect(preco).toBeDefined()
    expect(conc).toBeDefined()

    expect(preco.count).toBe(2)
    expect(preco.lostValue).toBe(3000)
    expect(preco.byOwner).toEqual([{ ownerName: vendedorEmail, count: 2 }])
    expect(preco.byStage).toEqual([
      { stageName: 'Negociação', count: 1 },
      { stageName: 'Proposta', count: 1 },
    ])

    expect(conc.count).toBe(2)
    expect(conc.lostValue).toBe(8000)
    expect(conc.byStage).toEqual([
      { stageName: 'Etapa não registrada', count: 1 },
      { stageName: 'Proposta', count: 1 },
    ])
    expect(conc.byOwner).toEqual([{ ownerName: gestorEmail, count: 2 }])

    // Ordenação das linhas: empate em count (2), desempate por lostValue desc
    expect(gestor.rows.map((r) => r.label)).toEqual(['Concorrente', 'Preço'])

    // monthly cobre o mês do período com o total das 4 perdas da org A
    expect(gestor.monthly.reduce((s, m) => s + m.count, 0)).toBe(4)
    expect(gestor.monthly.reduce((s, m) => s + m.lostValue, 0)).toBe(11000)

    // --- Relatório do vendedor (só as próprias perdas) ---
    const vendedorFilters = await resolveReportFilters(
      vendedorClient,
      { pipeline: pipeline!.id },
      { viewerId: vendedorId, role: 'vendedor' },
    )
    const vendedor = await getLossesReportWithClient(vendedorClient, vendedorFilters, orgA.id)
    expect(vendedor.rows).toHaveLength(1)
    expect(vendedor.rows[0].label).toBe('Preço')
    expect(vendedor.rows[0].count).toBe(2)
    expect(vendedor.rows[0].byOwner).toEqual([{ ownerName: vendedorEmail, count: 2 }])

    // --- Cross-org: a perda de 999999 da org B não infla a org A ---
    expect(preco.lostValue).toBe(3000)
    expect(gestor.monthly.reduce((s, m) => s + m.lostValue, 0)).toBe(11000)
  }, 60_000)
})
