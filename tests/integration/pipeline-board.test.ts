import { describe, it, expect } from 'vitest'
import { createOrganizationWithClient } from '@/server/organizations'
import { loadPipelineBoardWithClient } from '@/server/pipeline-board'
import { takeIdentity, adminClient } from '../helpers/supabase'

const admin = adminClient()

async function buildPipeline(client: ReturnType<typeof adminClient>, organizationId: string, label: string) {
  const { data: pipeline } = await admin
    .from('pipelines').insert({ organization_id: organizationId, name: `Funil ${label}` }).select('id').single()
  const { data: stages } = await admin.from('pipeline_stages').insert([
    { pipeline_id: pipeline!.id, name: 'Entrada', position: 1, stage_type: 'open', probability: 10 },
    { pipeline_id: pipeline!.id, name: 'Proposta', position: 2, stage_type: 'open', probability: 50 },
    { pipeline_id: pipeline!.id, name: 'Ganho', position: 3, stage_type: 'won' },
    { pipeline_id: pipeline!.id, name: 'Perdido', position: 4, stage_type: 'lost' },
  ]).select('id, name, stage_type, position')
  return { pipelineId: pipeline!.id, stages: stages! }
}

describe('loadPipelineBoardWithClient', () => {
  it('monta etapas, cartões e indicadores do pipeline do usuário', async () => {
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `Board Org ${Date.now()}`)
    const { pipelineId, stages } = await buildPipeline(admin, org.id, 'A')
    const entrada = stages.find((s) => s.name === 'Entrada')!
    const proposta = stages.find((s) => s.name === 'Proposta')!

    const { data: company } = await admin
      .from('companies').insert({ organization_id: org.id, name: 'Acme Ltda' }).select('id').single()
    const { data: contact } = await admin
      .from('contacts').insert({ organization_id: org.id, name: 'Joana Dias' }).select('id').single()

    const trintaDiasAtras = new Date(Date.now() - 30 * 86_400_000).toISOString()

    // Dois `.insert()` de uma linha cada, não um `.insert([...])` em lote: um lote com
    // objetos de colunas diferentes faz o PostgREST enviar `null` explícito na coluna
    // omitida da outra linha, em vez de deixar o default `now()` do banco valer — e
    // `stage_entered_at` é `not null`. Isso não muda nenhuma asserção do teste, só evita
    // o `23502 null value in column "stage_entered_at"` que o lote original disparava.
    const { data: dealAnual } = await admin.from('deals').insert({
      organization_id: org.id, title: 'Implantação anual', pipeline_id: pipelineId, stage_id: entrada.id,
      company_id: company!.id, value: 10000, probability: 40, owner_id: owner.id,
      stage_entered_at: trintaDiasAtras,
    }).select('id, title').single()
    const { data: dealPiloto } = await admin.from('deals').insert({
      organization_id: org.id, title: 'Piloto', pipeline_id: pipelineId, stage_id: proposta.id,
      contact_id: contact!.id, value: 2000, probability: 50, owner_id: owner.id,
    }).select('id, title').single()
    const deals = [dealAnual, dealPiloto]

    const board = await loadPipelineBoardWithClient(owner.client, { organizationId: org.id, pipelineId })

    // Etapas abertas vêm ordenadas por position, com valor e contagem próprios.
    const abertas = board.stages.filter((s) => s.stageType === 'open')
    expect(abertas.map((s) => s.name)).toEqual(['Entrada', 'Proposta'])
    expect(abertas[0].openValue).toBe(10000)
    expect(abertas[0].openCount).toBe(1)
    expect(abertas[0].avgDaysInStage).toBe(30)

    // O cartão mostra a empresa; sem empresa, o contato (A.2.6).
    const anual = board.deals.find((d) => d.title === 'Implantação anual')!
    const piloto = board.deals.find((d) => d.title === 'Piloto')!
    expect(anual.clientName).toBe('Acme Ltda')
    expect(piloto.clientName).toBe('Joana Dias')

    // 30 dias parado sem atividade e sem tarefa: friso de alerta.
    expect(anual.reasons).toContain('stuck_in_stage')
    expect(anual.reasons).toContain('no_recent_activity')

    // Indicadores: Em aberto é a soma dos abertos; Previsão é ponderada pela probabilidade.
    expect(board.indicators.openValue).toBe(12000)
    expect(board.indicators.forecastWeighted).toBe(10000 * 0.4 + 2000 * 0.5)
    expect(board.indicators.stalledCount).toBeGreaterThanOrEqual(1)

    expect(deals).toHaveLength(2)
  }, 30_000)

  it('traz o próximo passo e o selo de conversas não lidas', async () => {
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `Board Org ${Date.now()}`)
    const { pipelineId, stages } = await buildPipeline(admin, org.id, 'B')
    const entrada = stages.find((s) => s.name === 'Entrada')!

    const { data: contact } = await admin
      .from('contacts').insert({ organization_id: org.id, name: 'Rui Melo' }).select('id').single()
    const { data: deal } = await admin.from('deals').insert({
      organization_id: org.id, title: 'Renovação', pipeline_id: pipelineId, stage_id: entrada.id,
      contact_id: contact!.id, value: 500, owner_id: owner.id,
    }).select('id').single()

    await admin.from('tasks').insert([
      { organization_id: org.id, title: 'Ligar amanhã', deal_id: deal!.id, due_date: '2030-01-02', status: 'pending' },
      { organization_id: org.id, title: 'Ligar hoje', deal_id: deal!.id, due_date: '2030-01-01', status: 'pending' },
      // `task_status` real é `'pending' | 'completed'` — o brief tinha `'done'`, que não existe no enum.
      { organization_id: org.id, title: 'Já feita', deal_id: deal!.id, due_date: '2029-01-01', status: 'completed' },
    ])
    await admin.from('conversations').insert({
      organization_id: org.id, contact_id: contact!.id, channel: 'email', unread_count: 3,
    })

    const board = await loadPipelineBoardWithClient(owner.client, { organizationId: org.id, pipelineId })
    const card = board.deals.find((d) => d.title === 'Renovação')!

    expect(card.nextTask?.title).toBe('Ligar hoje') // a de prazo mais próximo, e nunca uma concluída
    expect(card.unreadCount).toBe(3)
  }, 30_000)

  it('não vaza nada entre organizações: a RLS é o único isolamento', async () => {
    const a = await takeIdentity()
    const orgA = await createOrganizationWithClient(a.client, `Board A ${Date.now()}`)
    const { pipelineId: pipelineA, stages: stagesA } = await buildPipeline(admin, orgA.id, 'RLS-A')
    const { data: contactA } = await admin
      .from('contacts').insert({ organization_id: orgA.id, name: 'Segredo A' }).select('id').single()
    await admin.from('deals').insert({
      organization_id: orgA.id, title: 'Negócio secreto de A', pipeline_id: pipelineA,
      stage_id: stagesA.find((s) => s.name === 'Entrada')!.id, contact_id: contactA!.id, value: 99999,
    })

    const b = await takeIdentity()
    await createOrganizationWithClient(b.client, `Board B ${Date.now()}`)

    // B pede exatamente o pipeline de A, com o organization_id de A. A RLS tem que
    // devolver um quadro vazio, não os dados de A.
    const board = await loadPipelineBoardWithClient(b.client, { organizationId: orgA.id, pipelineId: pipelineA })
    expect(board.stages).toEqual([])
    expect(board.deals).toEqual([])
    expect(board.indicators.openValue).toBe(0)
  }, 30_000)
})
