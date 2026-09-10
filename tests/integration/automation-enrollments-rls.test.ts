import { describe, it, expect, beforeAll } from 'vitest'
import { takeIdentity, adminClient } from '../helpers/supabase'
import { createOrganizationWithClient } from '@/server/organizations'

// Cenário: duas identidades REAIS do pool, cada uma dona da sua organização
// REAL — nunca "usuário real vs. usuário sem organização", que é um teste mais
// fraco. `takeIdentity` reaproveita identidades já autenticadas de propósito:
// criar usuário novo consome o rate limit de auth.
describe('RLS de automation_enrollments', () => {
  let a: {
    client: Awaited<ReturnType<typeof takeIdentity>>['client']
    orgId: string
    automationId: string
    pipelineId: string
    stageId: string
    contactId: string
  }
  let b: { client: Awaited<ReturnType<typeof takeIdentity>>['client']; orgId: string }

  beforeAll(async () => {
    const admin = adminClient()
    const donoA = await takeIdentity()
    const donoB = await takeIdentity()
    const orgA = await createOrganizationWithClient(donoA.client, `EnrollRlsA ${Date.now()}`)
    const orgB = await createOrganizationWithClient(donoB.client, `EnrollRlsB ${Date.now()}`)

    // Semeadas via service role: o objetivo do teste é a policy da tabela nova,
    // não o caminho de criação de automação/negócio.
    const { data: automacao } = await admin
      .from('automations')
      .insert({
        organization_id: orgA.id,
        name: 'Fluxo A',
        trigger_type: 'deal_created',
        graph: { nodes: [], edges: [] },
        steps: [],
      })
      .select('id')
      .single()

    // `deals` exige pipeline_id/stage_id (referências não-nulas) e pelo menos
    // um de contact_id/company_id — nenhum default existe no schema real, então
    // a semeadura precisa criar pipeline, estágio e contato antes do negócio.
    const { data: pipeline } = await admin
      .from('pipelines')
      .insert({ organization_id: orgA.id, name: 'Pipeline A' })
      .select('id')
      .single()
    const { data: stage } = await admin
      .from('pipeline_stages')
      .insert({ pipeline_id: pipeline!.id, name: 'Novo', position: 0 })
      .select('id')
      .single()
    const { data: contact } = await admin
      .from('contacts')
      .insert({ organization_id: orgA.id, name: 'Contato A' })
      .select('id')
      .single()

    a = {
      client: donoA.client,
      orgId: orgA.id,
      automationId: automacao!.id,
      pipelineId: pipeline!.id,
      stageId: stage!.id,
      contactId: contact!.id,
    }
    b = { client: donoB.client, orgId: orgB.id }
  })

  // Cada chamada cria um negócio novo: o índice único parcial
  // `automation_enrollments_ativo_unico_idx` proíbe duas inscrições
  // ativas/waiting do MESMO (automation_id, record_id) — reusar o mesmo
  // negócio entre os testes deste describe colidiria nele.
  async function inscricaoDeA() {
    const admin = adminClient()
    const { data: negocio } = await admin
      .from('deals')
      .insert({
        organization_id: a.orgId,
        title: 'Negócio A',
        pipeline_id: a.pipelineId,
        stage_id: a.stageId,
        contact_id: a.contactId,
        value: 100,
      })
      .select('id')
      .single()
    const { data } = await admin
      .from('automation_enrollments')
      .insert({
        organization_id: a.orgId,
        automation_id: a.automationId,
        record_type: 'deal',
        record_id: negocio!.id,
        root_event_id: crypto.randomUUID(),
      })
      .select('id')
      .single()
    return data!.id
  }

  it('usuário da organização B não enxerga inscrição da organização A', async () => {
    const id = await inscricaoDeA()
    const { data: vistas } = await b.client.from('automation_enrollments').select('id').eq('id', id)
    expect(vistas).toEqual([])
  })

  it('usuário da organização A enxerga a própria inscrição', async () => {
    const id = await inscricaoDeA()
    const { data: vistas } = await a.client.from('automation_enrollments').select('id').eq('id', id)
    expect(vistas?.map((v) => v.id)).toContain(id)
  })

  it('usuário da organização B não consegue alterar inscrição da organização A', async () => {
    const id = await inscricaoDeA()
    const { data: alteradas } = await b.client
      .from('automation_enrollments')
      .update({ status: 'cancelled' })
      .eq('id', id)
      .select('id')
    expect(alteradas).toEqual([])
  })
})
