// tests/integration/reports-forecast.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { createOrganizationWithClient } from '@/server/organizations'
import { resolveReportFilters } from '@/server/reports/filters'
import { getForecastReportWithClient, fetchOwnerNames } from '@/server/reports/forecast'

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

describe('getForecastReportWithClient — totais ponderados + escopo por papel + cross-org', () => {
  it('agrega pipeline/ponderado/provável/fechado, marca sem-probabilidade e isola a organização', async () => {
    const suffix = Date.now()
    const nowISO = new Date().toISOString()
    const longAgoISO = new Date(Date.now() - 200 * 86_400_000).toISOString()

    // --- Org A: gestor + vendedor ---
    const gestorEmail = `fc-gestor-${suffix}@teste.local`
    const gestorUser = await createConfirmedUser(gestorEmail)
    const gestorClient = await signIn(gestorEmail)
    const orgA = await createOrganizationWithClient(gestorClient, 'Forecast Org A')
    await admin
      .from('memberships')
      .update({ role: 'gestor' })
      .eq('organization_id', orgA.id)
      .eq('user_id', gestorUser.id)

    const { client: vendedorClient, userId: vendedorId } = await addMember(
      orgA.id,
      `fc-vendedor-${suffix}@teste.local`,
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
      probability: number | null,
    ) => {
      const { data, error } = await gestorClient
        .from('pipeline_stages')
        .insert({ pipeline_id: pipeline!.id, name, position, stage_type: stageType, probability })
        .select('id')
        .single()
      if (error) throw error
      return data!.id
    }
    const sOpenP = await mkStage('Proposta', 0, 'open', 40)
    const sOpenNP = await mkStage('Prospecção', 1, 'open', null)
    const sWon = await mkStage('Ganho', 2, 'won', 100)
    await mkStage('Perdido', 3, 'lost', 0)

    const { data: contact } = await gestorClient
      .from('contacts')
      .insert({ organization_id: orgA.id, name: 'Contato A' })
      .select('id')
      .single()

    const mkDeal = async (fields: Partial<Database['public']['Tables']['deals']['Insert']>) => {
      const { error } = await gestorClient.from('deals').insert({
        organization_id: orgA.id,
        pipeline_id: pipeline!.id,
        stage_id: sOpenNP,
        title: 'Negócio',
        contact_id: contact!.id,
        ...fields,
      })
      if (error) throw error
    }

    // Abertos
    // D1: prob do negócio 80 (ignora etapa) -> weighted 8000, provável (>=50)
    await mkDeal({
      owner_id: gestorUser.id,
      stage_id: sOpenNP,
      value: 10000,
      probability: 80,
      expected_close_date: '2026-10-15',
      title: 'D1',
    })
    // D2: sem prob do negócio, usa a da etapa (40) -> weighted 2000, NÃO provável
    await mkDeal({
      owner_id: vendedorId,
      stage_id: sOpenP,
      value: 5000,
      probability: null,
      expected_close_date: '2026-10-20',
      title: 'D2',
    })
    // D3: nem negócio nem etapa -> unprobabilized, weighted 0
    await mkDeal({
      owner_id: vendedorId,
      stage_id: sOpenNP,
      value: 3000,
      probability: null,
      expected_close_date: null,
      title: 'D3',
    })

    // Ganhos
    await mkDeal({
      owner_id: gestorUser.id,
      stage_id: sWon,
      value: 7000,
      closed_at: nowISO,
      title: 'W1 (no período)',
    })
    await mkDeal({
      owner_id: vendedorId,
      stage_id: sWon,
      value: 2000,
      closed_at: nowISO,
      title: 'W2 (no período)',
    })
    await mkDeal({
      owner_id: gestorUser.id,
      stage_id: sWon,
      value: 99999,
      closed_at: longAgoISO,
      title: 'W3 (fora do período)',
    })

    // --- Org B: mesmo vendedor como membro + negócio aberto gordo ---
    const orgB = await createOrganizationWithClient(vendedorClient, 'Forecast Org B')
    const { data: pipelineB } = await vendedorClient
      .from('pipelines')
      .insert({ organization_id: orgB.id, name: 'Pipe B' })
      .select('id')
      .single()
    const { data: sB } = await vendedorClient
      .from('pipeline_stages')
      .insert({ pipeline_id: pipelineB!.id, name: 'B0', position: 0, stage_type: 'open', probability: 90 })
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

    // --- Forecast do gestor (org toda, pipeline A) ---
    const gestorFilters = await resolveReportFilters(
      gestorClient,
      { pipeline: pipeline!.id },
      { viewerId: gestorUser.id, role: 'gestor' },
    )
    const gestor = await getForecastReportWithClient(gestorClient, gestorFilters, orgA.id)

    expect(gestor.totals.pipelineTotal).toBe(18000)
    expect(gestor.totals.weighted).toBe(10000)
    expect(gestor.totals.likely).toBe(10000)
    expect(gestor.totals.closed).toBe(9000)
    expect(gestor.unprobabilized).toBe(1)

    const byOwnerNames = gestor.byOwner.map((o) => o.ownerName)
    expect(byOwnerNames).toContain(`fc-gestor-${suffix}@teste.local`)
    expect(byOwnerNames).toContain(`fc-vendedor-${suffix}@teste.local`)

    const gestorRow = gestor.byOwner.find((o) => o.ownerId === gestorUser.id)!
    expect(gestorRow.pipelineTotal).toBe(10000)
    expect(gestorRow.weighted).toBe(8000)
    expect(gestorRow.closed).toBe(7000)

    const vendedorRow = gestor.byOwner.find((o) => o.ownerId === vendedorId)!
    expect(vendedorRow.pipelineTotal).toBe(8000)
    expect(vendedorRow.weighted).toBe(2000)
    expect(vendedorRow.closed).toBe(2000)

    // --- Forecast do vendedor (só os próprios negócios) ---
    const vendedorFilters = await resolveReportFilters(
      vendedorClient,
      { pipeline: pipeline!.id },
      { viewerId: vendedorId, role: 'vendedor' },
    )
    const vendedor = await getForecastReportWithClient(vendedorClient, vendedorFilters, orgA.id)

    expect(vendedor.totals.pipelineTotal).toBe(8000)
    expect(vendedor.totals.weighted).toBe(2000)
    expect(vendedor.totals.likely).toBe(0)
    expect(vendedor.totals.closed).toBe(2000)
    expect(vendedor.unprobabilized).toBe(1)
    expect(vendedor.byOwner.every((o) => o.ownerId === vendedorId)).toBe(true)
  }, 60_000)
})

describe('fetchOwnerNames (forecast) — restringe pelo filtro de dono quando presente', () => {
  it('mapa completo sem filtro; só o dono filtrado quando ownerIds é não-nulo', async () => {
    const suffix = Date.now()

    const gestorEmail = `fc-owners-gestor-${suffix}@teste.local`
    const gestorUser = await createConfirmedUser(gestorEmail)
    const gestorClient = await signIn(gestorEmail)
    const org = await createOrganizationWithClient(gestorClient, 'Forecast Owners Org')
    await admin
      .from('memberships')
      .update({ role: 'gestor' })
      .eq('organization_id', org.id)
      .eq('user_id', gestorUser.id)
    await admin.from('profiles').update({ full_name: 'Gestora FC' }).eq('id', gestorUser.id)

    const { userId: vendedorId } = await addMember(
      org.id,
      `fc-owners-vendedor-${suffix}@teste.local`,
      'vendedor',
    )
    await admin.from('profiles').update({ full_name: 'Vendedor FC' }).eq('id', vendedorId)

    const baseFilters = await resolveReportFilters(
      gestorClient,
      {},
      { viewerId: gestorUser.id, role: 'gestor' },
    )

    const allNames = await fetchOwnerNames(gestorClient, baseFilters, org.id)
    expect(allNames[gestorUser.id]).toBe('Gestora FC')
    expect(allNames[vendedorId]).toBe('Vendedor FC')

    const restrictedFilters = { ...baseFilters, ownerIds: [vendedorId] }
    const restrictedNames = await fetchOwnerNames(gestorClient, restrictedFilters, org.id)
    expect(restrictedNames[vendedorId]).toBe('Vendedor FC')
    expect(restrictedNames[gestorUser.id]).toBeUndefined()
  }, 30_000)
})
