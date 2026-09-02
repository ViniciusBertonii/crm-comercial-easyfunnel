// tests/integration/reports-sources.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { createOrganizationWithClient } from '@/server/organizations'
import { resolveReportFilters } from '@/server/reports/filters'
import { getSourcesReportWithClient } from '@/server/reports/sources'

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

describe('getSourcesReportWithClient — origens + campanhas + escopo por papel + cross-org', () => {
  it('agrega leads/oportunidades/ganhos/receita por origem e isola a organização', async () => {
    const suffix = Date.now()
    const now = new Date()
    const nowISO = now.toISOString()
    const tenDaysAgoISO = new Date(now.getTime() - 10 * 86_400_000).toISOString()
    const outOfPeriodISO = new Date(now.getTime() - 400 * 86_400_000).toISOString()

    // --- Org A: gestor + vendedor ---
    const gestorEmail = `src-gestor-${suffix}@teste.local`
    const gestorUser = await createConfirmedUser(gestorEmail)
    const gestorClient = await signIn(gestorEmail)
    const orgA = await createOrganizationWithClient(gestorClient, 'Sources Org A')
    await admin
      .from('memberships')
      .update({ role: 'gestor' })
      .eq('organization_id', orgA.id)
      .eq('user_id', gestorUser.id)

    const { client: vendedorClient, userId: vendedorId } = await addMember(
      orgA.id,
      `src-vendedor-${suffix}@teste.local`,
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
    const sOpen = await mkStage('Aberto', 0, 'open')
    const sWon = await mkStage('Ganho', 1, 'won')
    await mkStage('Perdido', 2, 'lost')

    const { data: contact } = await gestorClient
      .from('contacts')
      .insert({ organization_id: orgA.id, name: 'Contato A' })
      .select('id')
      .single()

    const mkLead = async (fields: Partial<Database['public']['Tables']['leads']['Insert']>) => {
      const { error } = await gestorClient.from('leads').insert({
        organization_id: orgA.id,
        name: 'Lead',
        created_at: nowISO,
        ...fields,
      })
      if (error) throw error
    }

    // Instagram: 2 leads no período (um com campanha "promo", dono gestor; um sem, dono vendedor)
    await mkLead({ source: 'Instagram', campaign: 'promo', owner_id: gestorUser.id })
    await mkLead({ source: 'Instagram', campaign: null, owner_id: vendedorId })
    // Site: 1 lead no período, sem campanha
    await mkLead({ source: 'Site', campaign: null, owner_id: gestorUser.id })
    // Old: 1 lead fora do período
    await mkLead({ source: 'Old', campaign: null, owner_id: gestorUser.id, created_at: outOfPeriodISO })

    const mkDeal = async (fields: Partial<Database['public']['Tables']['deals']['Insert']>) => {
      const { error } = await gestorClient.from('deals').insert({
        organization_id: orgA.id,
        pipeline_id: pipeline!.id,
        stage_id: sOpen,
        title: 'Negócio',
        contact_id: contact!.id,
        created_at: nowISO,
        ...fields,
      })
      if (error) throw error
    }

    // Instagram: 1 criado no período (dono gestor), 1 ganho fechado no período (dono gestor, criado antes)
    await mkDeal({ source: 'Instagram', owner_id: gestorUser.id, stage_id: sOpen, value: 1000 })
    await mkDeal({
      source: 'Instagram',
      owner_id: gestorUser.id,
      stage_id: sWon,
      value: 5000,
      created_at: tenDaysAgoISO,
      closed_at: nowISO,
    })
    // Instagram: 1 criado no período pelo vendedor
    await mkDeal({ source: 'Instagram', owner_id: vendedorId, stage_id: sOpen, value: 2000 })
    // Site: 1 criado no período (dono gestor)
    await mkDeal({ source: 'Site', owner_id: gestorUser.id, stage_id: sOpen, value: 3000 })

    // --- Org B: gestor também é membro e há uma origem "Instagram" gorda lá ---
    const orgB = await createOrganizationWithClient(gestorClient, 'Sources Org B')
    const { data: pipelineB } = await gestorClient
      .from('pipelines')
      .insert({ organization_id: orgB.id, name: 'Pipe B' })
      .select('id')
      .single()
    const { data: sWonB } = await gestorClient
      .from('pipeline_stages')
      .insert({ pipeline_id: pipelineB!.id, name: 'Ganho', position: 0, stage_type: 'won' })
      .select('id')
      .single()
    const { data: contactB } = await gestorClient
      .from('contacts')
      .insert({ organization_id: orgB.id, name: 'Contato B' })
      .select('id')
      .single()
    await gestorClient.from('leads').insert({
      organization_id: orgB.id,
      name: 'Lead B',
      source: 'Instagram',
      campaign: 'promo',
      created_at: nowISO,
    })
    const { error: dealBError } = await gestorClient.from('deals').insert({
      organization_id: orgB.id,
      pipeline_id: pipelineB!.id,
      stage_id: sWonB!.id,
      title: 'Instagram gigante B',
      contact_id: contactB!.id,
      source: 'Instagram',
      value: 999999,
      created_at: nowISO,
      closed_at: nowISO,
    })
    if (dealBError) throw dealBError

    // --- Relatório do gestor (org toda) ---
    const gestorFilters = await resolveReportFilters(
      gestorClient,
      { pipeline: pipeline!.id },
      { viewerId: gestorUser.id, role: 'gestor' },
    )
    const gestor = await getSourcesReportWithClient(gestorClient, gestorFilters, orgA.id)

    const instagram = gestor.rows.find((r) => r.source === 'Instagram')!
    const site = gestor.rows.find((r) => r.source === 'Site')!
    expect(instagram).toBeDefined()
    expect(site).toBeDefined()
    expect(gestor.rows.find((r) => r.source === 'Old')).toBeUndefined()

    expect(instagram.leads).toBe(2)
    expect(instagram.opportunities).toBeGreaterThanOrEqual(1)
    expect(instagram.won).toBe(1)
    expect(instagram.revenue).toBe(5000)
    expect(instagram.campaigns).toEqual([{ campaign: 'promo', leads: 1 }])

    expect(site.leads).toBe(1)
    expect(site.won).toBe(0)

    // --- Relatório do vendedor (só os próprios leads/negócios) ---
    const vendedorFilters = await resolveReportFilters(
      vendedorClient,
      { pipeline: pipeline!.id },
      { viewerId: vendedorId, role: 'vendedor' },
    )
    const vendedor = await getSourcesReportWithClient(vendedorClient, vendedorFilters, orgA.id)
    const vendInstagram = vendedor.rows.find((r) => r.source === 'Instagram')!
    expect(vendInstagram).toBeDefined()
    expect(vendInstagram.leads).toBe(1)
    expect(vendInstagram.campaigns).toEqual([])
    expect(vendInstagram.won).toBe(0)
    expect(vendedor.rows.find((r) => r.source === 'Site')).toBeUndefined()

    // --- Cross-org: a origem "Instagram" da org B NÃO infla a org A ---
    expect(instagram.revenue).toBe(5000)
    expect(instagram.leads).toBe(2)
  }, 60_000)
})
