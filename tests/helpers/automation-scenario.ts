import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { takeIdentity, adminClient } from './supabase'
import { createOrganizationWithClient } from '@/server/organizations'

export type CenarioDeAutomacao = {
  supabase: SupabaseClient<Database> // cliente do dono da organização (takeIdentity)
  organizationId: string
  automationId: string // automação simples já criada
  dealId: string
  outroDealId: string
  terceiroDealId: string
  dealsExtras: string[] // ao menos 3 ids, para testes de lote
  tagId: string
  criarAutomacao: (steps: unknown[]) => Promise<string> // devolve o id
  // Negócio novo sob demanda: testes que inscrevem o MESMO registro em várias
  // automações esbarram no índice único de inscrição ativa, então cada caso
  // que precisa de um alvo limpo cria o seu.
  criarNegocio: (titulo?: string) => Promise<string>
}

/**
 * Monta o cenário mínimo compartilhado pelas Tasks 9 a 12 do motor de
 * automações: organização real, pipeline/etapa/contato (exigidos por
 * `deals`), alguns negócios já criados e uma etiqueta. A identidade vem de
 * `takeIdentity()` — nunca `createConfirmedUser`, que consome o rate limit de
 * auth — e a semeadura roda com `adminClient()` (service role, ignora RLS);
 * `supabase` devolvido é o do usuário dono, para os testes de RLS.
 */
export async function criarCenarioDeAutomacao(): Promise<CenarioDeAutomacao> {
  const admin = adminClient()
  const dono = await takeIdentity()
  const organizacao = await createOrganizationWithClient(dono.client, `Cenario Automacao ${Date.now()}-${Math.random().toString(36).slice(2, 7)}`)
  const organizationId = organizacao.id

  const { data: pipeline, error: erroPipeline } = await admin
    .from('pipelines')
    .insert({ organization_id: organizationId, name: 'Pipeline Automação' })
    .select('id')
    .single()
  if (erroPipeline) throw erroPipeline

  const { data: etapa, error: erroEtapa } = await admin
    .from('pipeline_stages')
    .insert({ pipeline_id: pipeline!.id, name: 'Novo', position: 0 })
    .select('id')
    .single()
  if (erroEtapa) throw erroEtapa

  const { data: contato, error: erroContato } = await admin
    .from('contacts')
    .insert({ organization_id: organizationId, name: 'Contato Automação' })
    .select('id')
    .single()
  if (erroContato) throw erroContato

  async function criarNegocio(titulo: string = `Negócio ${Date.now()}-${Math.random().toString(36).slice(2, 7)}`) {
    const { data, error } = await admin
      .from('deals')
      .insert({
        organization_id: organizationId,
        title: titulo,
        pipeline_id: pipeline!.id,
        stage_id: etapa!.id,
        contact_id: contato!.id,
        value: 100,
      })
      .select('id')
      .single()
    if (error) throw error
    return data!.id
  }

  const dealId = await criarNegocio('Negócio 1')
  const outroDealId = await criarNegocio('Negócio 2')
  const terceiroDealId = await criarNegocio('Negócio 3')
  const dealsExtras = [dealId, outroDealId, terceiroDealId, await criarNegocio('Negócio 4')]

  const { data: etiqueta, error: erroEtiqueta } = await admin
    .from('tags')
    .insert({ organization_id: organizationId, name: 'Etiqueta Automação' })
    .select('id')
    .single()
  if (erroEtiqueta) throw erroEtiqueta
  const tagId = etiqueta!.id

  async function criarAutomacao(steps: unknown[]): Promise<string> {
    const { data, error } = await admin
      .from('automations')
      .insert({
        organization_id: organizationId,
        name: 'Automação de teste',
        trigger_type: 'deal_created',
        // Coluna antiga `graph` continua `not null`; um grafo mínimo (sem
        // nós) é válido para uma automação que só existe pelos `steps` novos.
        graph: { nodes: [], edges: [] },
        steps: steps as never,
      })
      .select('id')
      .single()
    if (error) throw error
    return data!.id
  }

  const automationId = await criarAutomacao([
    { id: 'passo-1', order: 0, name: 'Adicionar etiqueta', type: 'add_tag', attributes: { tagId } },
  ])

  return {
    supabase: dono.client,
    organizationId,
    automationId,
    dealId,
    outroDealId,
    terceiroDealId,
    dealsExtras,
    tagId,
    criarAutomacao,
    criarNegocio,
  }
}
