// tests/integration/reports-sellers.test.ts
import { describe, it, expect } from 'vitest'
import type { Database } from '@/types/database.types'
import { createOrganizationWithClient } from '@/server/organizations'
import { resolveReportFilters } from '@/server/reports/filters'
import { getSellersReportWithClient } from '@/server/reports/sellers'

import { adminClient, takeIdentity } from '../helpers/supabase'
const admin = adminClient()

async function addMember(
  orgId: string,
  role: Database['public']['Enums']['membership_role'],
) {
  const identity = await takeIdentity()
  const { error } = await admin
    .from('memberships')
    .insert({ organization_id: orgId, user_id: identity.id, role })
  if (error) throw error
  return { client: identity.client, userId: identity.id }
}

describe('getSellersReportWithClient — métricas por vendedor + escopo por papel + cross-org', () => {
  it('agrega oportunidades/vendas/receita/conversão/ciclo/atividades e isola a organização', async () => {
    const now = new Date()
    const nowISO = now.toISOString()
    const tenDaysAgoISO = new Date(now.getTime() - 10 * 86_400_000).toISOString()

    // --- Org A: gestor + vendedores A e B ---
    const gestorIdentity = await takeIdentity()
    const gestorClient = gestorIdentity.client
    const orgA = await createOrganizationWithClient(gestorClient, 'Sellers Org A')
    await admin
      .from('memberships')
      .update({ role: 'gestor' })
      .eq('organization_id', orgA.id)
      .eq('user_id', gestorIdentity.id)

    const { client: vendedorAClient, userId: vendedorAId } = await addMember(orgA.id, 'vendedor')
    const { userId: vendedorBId } = await addMember(orgA.id, 'vendedor')
    // Três identidades distintas do pool: se o cursor colapsar duas delas na mesma
    // identidade, as linhas por vendedor deixam de provar isolamento por dono.
    expect(gestorIdentity.id).not.toBe(vendedorAId)
    expect(gestorIdentity.id).not.toBe(vendedorBId)
    expect(vendedorAId).not.toBe(vendedorBId)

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
    const sLost = await mkStage('Perdido', 2, 'lost')

    const { data: contact } = await gestorClient
      .from('contacts')
      .insert({ organization_id: orgA.id, name: 'Contato A' })
      .select('id')
      .single()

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

    // Vendedor A: 2 abertos + 1 ganho (ciclo de 10 dias) + 1 perdido
    await mkDeal({ owner_id: vendedorAId, stage_id: sOpen, value: 4000, title: 'A aberto 1' })
    await mkDeal({ owner_id: vendedorAId, stage_id: sOpen, value: 6000, title: 'A aberto 2' })
    await mkDeal({
      owner_id: vendedorAId,
      stage_id: sWon,
      value: 10000,
      created_at: tenDaysAgoISO,
      closed_at: nowISO,
      title: 'A ganho',
    })
    await mkDeal({
      owner_id: vendedorAId,
      stage_id: sLost,
      value: 2000,
      closed_at: nowISO,
      title: 'A perdido',
    })

    // Vendedor B: 1 aberto
    await mkDeal({ owner_id: vendedorBId, stage_id: sOpen, value: 3000, title: 'B aberto' })

    // Atividades: A tem 2 no período, B tem 1
    for (let i = 0; i < 2; i++) {
      const { error } = await vendedorAClient.from('activities').insert({
        organization_id: orgA.id,
        type: 'call',
        owner_id: vendedorAId,
        contact_id: contact!.id,
        occurred_at: nowISO,
      })
      if (error) throw error
    }
    const { error: actBError } = await gestorClient.from('activities').insert({
      organization_id: orgA.id,
      type: 'call',
      owner_id: vendedorBId,
      contact_id: contact!.id,
      occurred_at: nowISO,
    })
    if (actBError) throw actBError

    // --- Org B: vendedor A é membro e tem um ganho gordo lá ---
    const orgB = await createOrganizationWithClient(vendedorAClient, 'Sellers Org B')
    const { data: pipelineB } = await vendedorAClient
      .from('pipelines')
      .insert({ organization_id: orgB.id, name: 'Pipe B' })
      .select('id')
      .single()
    const { data: sWonB } = await vendedorAClient
      .from('pipeline_stages')
      .insert({ pipeline_id: pipelineB!.id, name: 'Ganho', position: 0, stage_type: 'won' })
      .select('id')
      .single()
    const { data: contactB } = await vendedorAClient
      .from('contacts')
      .insert({ organization_id: orgB.id, name: 'Contato B' })
      .select('id')
      .single()
    const { error: dealBError } = await vendedorAClient.from('deals').insert({
      organization_id: orgB.id,
      pipeline_id: pipelineB!.id,
      stage_id: sWonB!.id,
      title: 'A ganho gigante B',
      contact_id: contactB!.id,
      owner_id: vendedorAId,
      value: 999999,
      created_at: nowISO,
      closed_at: nowISO,
    })
    if (dealBError) throw dealBError

    // --- Relatório do gestor (org toda) ---
    const gestorFilters = await resolveReportFilters(
      gestorClient,
      { pipeline: pipeline!.id },
      { viewerId: gestorIdentity.id, role: 'gestor', organizationId: orgA.id },
    )
    const gestor = await getSellersReportWithClient(gestorClient, gestorFilters, orgA.id)

    const rowA = gestor.rows.find((r) => r.ownerId === vendedorAId)!
    const rowB = gestor.rows.find((r) => r.ownerId === vendedorBId)!
    expect(rowA).toBeDefined()
    expect(rowB).toBeDefined()

    expect(rowA.opportunities).toBe(2)
    expect(rowA.pipelineValue).toBe(10000)
    expect(rowA.sales).toBe(1)
    expect(rowA.revenue).toBe(10000)
    expect(rowA.conversionRate).toBe(50) // 1 / (1 + 1)
    expect(rowA.losses).toBe(1)
    expect(rowA.activities).toBe(2)
    expect(rowA.averageCycleDays).toBe(10)
    expect(rowA.averageTicket).toBe(10000)

    expect(rowB.opportunities).toBe(1)
    expect(rowB.pipelineValue).toBe(3000)
    expect(rowB.sales).toBe(0)
    expect(rowB.activities).toBe(1)

    // --- Relatório do vendedor A (só a própria linha) ---
    const vendedorFilters = await resolveReportFilters(
      vendedorAClient,
      { pipeline: pipeline!.id },
      { viewerId: vendedorAId, role: 'vendedor', organizationId: orgA.id },
    )
    const vendedor = await getSellersReportWithClient(vendedorAClient, vendedorFilters, orgA.id)

    expect(vendedor.rows).toHaveLength(1)
    expect(vendedor.rows[0].ownerId).toBe(vendedorAId)
    expect(vendedor.rows[0].sales).toBe(1)
    expect(vendedor.rows[0].revenue).toBe(10000)

    // --- Cross-org: o ganho de 999999 da org B NÃO infla a linha da org A ---
    expect(rowA.revenue).toBe(10000)
    expect(vendedor.rows[0].revenue).toBe(10000)
  }, 60_000)
})
