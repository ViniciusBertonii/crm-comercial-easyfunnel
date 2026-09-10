import { describe, it, expect, beforeAll } from 'vitest'
import { advanceEnrollmentWithClient } from '@/server/automation-enrollments'
import { criarCenarioDeAutomacao } from '../helpers/automation-scenario'
import { adminClient } from '../helpers/supabase'

// O motor roda com SERVICE ROLE em produção (as RPCs `automation_*` são
// `security definer` e negam execução ao papel autenticado), por isso o avanço
// é sempre chamado com `motor`. As asserções usam `org.supabase` (cliente do
// dono, sujeito a RLS) — é o que prova que o efeito é visível para a
// organização certa e só para ela.
const motor = adminClient()

// Relógio deste arquivo, bem no futuro — mesma técnica de
// `automation-enrollments-cross-org.test.ts` e `automation-tick-enrollments.test.ts`.
//
// `automations-tick-route.test.ts` roda em paralelo e chama a rota real, que
// executa `processDueEnrollments` SEM escopo de organização: um tick GLOBAL no
// relógio REAL. O claim reivindica toda inscrição `active`/`waiting` cujo
// `resume_at` seja nulo ou já vencido — então uma inscrição deste arquivo
// podia ser avançada por aquele tick entre duas linhas daqui, e `status`,
// `current_step_id` e `resume_at` viravam loteria.
//
// Por isso toda inscrição daqui nasce, NUMA ÚNICA OPERAÇÃO, com `resume_at`
// neste instante futuro (criar e depois empurrar `resume_at` deixaria a janela
// aberta por alguns milissegundos), e todo avanço deliberado passa este mesmo
// instante como `now`. Status continua `active`: para o avanço, `resume_at` só
// é conferido quando a inscrição está `waiting`, então nada muda de
// comportamento — só a visibilidade para um tick no relógio real.
const RELOGIO = '2027-06-01T12:00:00.000Z'

async function inscrever(params: {
  organizationId: string; automationId: string; recordId: string
}): Promise<string> {
  const { data, error } = await motor
    .from('automation_enrollments')
    .insert({
      organization_id: params.organizationId,
      automation_id: params.automationId,
      record_type: 'deal',
      record_id: params.recordId,
      root_event_id: crypto.randomUUID(),
      depth: 0,
      status: 'active',
      resume_at: RELOGIO,
    })
    .select('id')
    .single()
  if (error) throw error
  return data.id
}

describe('advanceEnrollmentWithClient', () => {
  let org: Awaited<ReturnType<typeof criarCenarioDeAutomacao>>
  beforeAll(async () => { org = await criarCenarioDeAutomacao() })

  it('executa a lista inteira e conclui quando não há espera', async () => {
    const automationId = await org.criarAutomacao([
      { id: 's1', order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: org.tagId } },
    ])
    const enrollmentId = await inscrever({
      organizationId: org.organizationId, automationId, recordId: org.dealId,
    })
    const r = await advanceEnrollmentWithClient(motor, enrollmentId, { now: RELOGIO })
    expect(r.status).toBe('completed')
    expect(r.stepsExecuted).toBe(1)

    const { data } = await org.supabase
      .from('automation_enrollments').select('status, finished_at').eq('id', enrollmentId).single()
    expect(data?.status).toBe('completed')
    expect(data?.finished_at).toBeTruthy()
  })

  it('para na espera, grava resume_at e não executa o passo seguinte', async () => {
    const automationId = await org.criarAutomacao([
      { id: 'w1', order: 0, type: 'wait', name: 'Esperar', attributes: { mode: 'duration', value: 2, unit: 'hours' } },
      { id: 's2', order: 1, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: org.tagId } },
    ])
    const enrollmentId = await inscrever({
      organizationId: org.organizationId, automationId, recordId: org.outroDealId,
    })
    const r = await advanceEnrollmentWithClient(motor, enrollmentId, { now: '2027-06-01T12:00:00.000Z' })
    expect(r.status).toBe('waiting')

    const { data } = await org.supabase
      .from('automation_enrollments').select('status, current_step_id, resume_at').eq('id', enrollmentId).single()
    expect(data?.status).toBe('waiting')
    expect(data?.current_step_id).toBe('w1')
    expect(new Date(data!.resume_at!).toISOString()).toBe('2027-06-01T14:00:00.000Z')

    // O passo seguinte não pode ter rodado: a etiqueta ainda não está no negócio.
    const { data: etiquetas } = await org.supabase
      .from('deal_tags').select('tag_id').eq('deal_id', org.outroDealId).eq('tag_id', org.tagId)
    expect(etiquetas ?? []).toHaveLength(0)
  })

  it('registra o passo que falhou em failed_step_id', async () => {
    const automationId = await org.criarAutomacao([
      { id: 'ruim', order: 0, type: 'move_stage', name: 'Mover', attributes: { stageId: '00000000-0000-0000-0000-000000000000' } },
    ])
    const enrollmentId = await inscrever({
      organizationId: org.organizationId, automationId, recordId: org.terceiroDealId,
    })
    const r = await advanceEnrollmentWithClient(motor, enrollmentId, { now: RELOGIO })
    expect(r.status).toBe('failed')

    const { data } = await org.supabase
      .from('automation_enrollments').select('failed_step_id, last_error').eq('id', enrollmentId).single()
    expect(data?.failed_step_id).toBe('ruim')
    expect(data?.last_error).toBeTruthy()
  })

  it('retoma depois da espera sem repetir a espera e conclui', async () => {
    const deal = org.dealsExtras[3]
    const automationId = await org.criarAutomacao([
      { id: 'e1', order: 0, type: 'wait', name: 'Esperar', attributes: { mode: 'duration', value: 1, unit: 'hours' } },
      { id: 'a1', order: 1, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: org.tagId } },
    ])
    const enrollmentId = await inscrever({
      organizationId: org.organizationId, automationId, recordId: deal,
    })

    const primeira = await advanceEnrollmentWithClient(motor, enrollmentId, { now: '2027-06-01T12:00:00.000Z' })
    expect(primeira.status).toBe('waiting')
    expect(primeira.stepsExecuted).toBe(0)

    // Chamada antes de vencer a espera não pode andar nem recalcular a retomada.
    const cedoDemais = await advanceEnrollmentWithClient(motor, enrollmentId, { now: '2027-06-01T12:30:00.000Z' })
    expect(cedoDemais.status).toBe('waiting')
    expect(cedoDemais.stepsExecuted).toBe(0)
    const { data: aindaEsperando } = await org.supabase
      .from('automation_enrollments').select('resume_at').eq('id', enrollmentId).single()
    expect(new Date(aindaEsperando!.resume_at!).toISOString()).toBe('2027-06-01T13:00:00.000Z')

    const segunda = await advanceEnrollmentWithClient(motor, enrollmentId, { now: '2027-06-01T13:00:01.000Z' })
    expect(segunda.status).toBe('completed')
    expect(segunda.stepsExecuted).toBe(1)

    const { data: etiquetas } = await org.supabase
      .from('deal_tags').select('tag_id').eq('deal_id', deal).eq('tag_id', org.tagId)
    expect(etiquetas ?? []).toHaveLength(1)
  })

  it('entra apenas no caminho do se/então cujas condições batem', async () => {
    const admin = adminClient()
    const { data: outraEtiqueta } = await admin
      .from('tags').insert({ organization_id: org.organizationId, name: `Ramo ${Date.now()}` }).select('id').single()
    const deal = org.dealsExtras[0] // valor 100

    const automationId = await org.criarAutomacao([
      {
        id: 'cond', order: 0, type: 'if_else', name: 'Vale muito?',
        paths: [
          {
            id: 'sim', label: 'Sim', conditions: [{ field: 'record.value', operator: 'gt', value: 50 }],
            steps: [{ id: 'sim-1', order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: outraEtiqueta!.id } }],
          },
          {
            id: 'nao', label: 'Não', conditions: [],
            // Passo que falharia se o caminho errado fosse escolhido.
            steps: [{ id: 'nao-1', order: 0, type: 'move_stage', name: 'Mover', attributes: { stageId: '00000000-0000-0000-0000-000000000000' } }],
          },
        ],
      },
      { id: 'depois', order: 1, type: 'log_activity', name: 'Registrar', attributes: { activityType: 'note', observations: 'ok' } },
    ])
    const enrollmentId = await inscrever({
      organizationId: org.organizationId, automationId, recordId: deal,
    })

    const r = await advanceEnrollmentWithClient(motor, enrollmentId, { now: RELOGIO })
    expect(r.status).toBe('completed')
    // Uma ação dentro do caminho + a ação que vem depois do se/então: o cursor
    // desce no caminho e volta a subir para o irmão seguinte.
    expect(r.stepsExecuted).toBe(2)

    const { data: etiquetas } = await org.supabase
      .from('deal_tags').select('tag_id').eq('deal_id', deal).eq('tag_id', outraEtiqueta!.id)
    expect(etiquetas ?? []).toHaveLength(1)
  })

  it('reavalia o registro entre passos: se/então depois de uma ação vê o efeito dela', async () => {
    const admin = adminClient()
    const nomeQuente = `Quente ${Date.now()}`
    const { data: etiquetaQuente } = await admin
      .from('tags').insert({ organization_id: org.organizationId, name: nomeQuente }).select('id').single()
    const { data: etiquetaFinal } = await admin
      .from('tags').insert({ organization_id: org.organizationId, name: `Final ${Date.now()}` }).select('id').single()
    const deal = org.dealsExtras[2]

    // O segundo se/então condiciona na etiqueta que o passo anterior aplicou.
    // Com o registro memoizado para a rodada inteira, ele leria o retrato
    // ANTERIOR ao `add_tag` e desceria pelo caminho errado, em silêncio.
    const automationId = await org.criarAutomacao([
      // Este primeiro se/então é o que carrega o registro e popula o retrato
      // memoizado — sem ele o bug não aparece.
      {
        id: 'q0', order: 0, type: 'if_else', name: 'Vale muito?',
        paths: [
          { id: 'vale', label: 'Sim', conditions: [{ field: 'record.value', operator: 'gt', value: 50 }], steps: [] },
          { id: 'nao-vale', label: 'Não', conditions: [], steps: [] },
        ],
      },
      { id: 'q1', order: 1, type: 'add_tag', name: 'Marcar quente', attributes: { tagId: etiquetaQuente!.id } },
      {
        id: 'q2', order: 2, type: 'if_else', name: 'Já está quente?',
        paths: [
          {
            id: 'ja-quente', label: 'Sim', conditions: [{ field: 'record.tags', operator: 'contains', value: nomeQuente }],
            steps: [{ id: 'q2-sim', order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: etiquetaFinal!.id } }],
          },
          { id: 'ainda-nao', label: 'Não', conditions: [], steps: [] },
        ],
      },
    ])
    const enrollmentId = await inscrever({
      organizationId: org.organizationId, automationId, recordId: deal,
    })

    const r = await advanceEnrollmentWithClient(motor, enrollmentId, { now: RELOGIO })
    expect(r.status).toBe('completed')
    expect(r.stepsExecuted).toBe(2)

    const { data: etiquetas } = await org.supabase
      .from('deal_tags').select('tag_id').eq('deal_id', deal).eq('tag_id', etiquetaFinal!.id)
    expect(etiquetas ?? []).toHaveLength(1)
  })

  it('para no teto de passos por rodada e retoma executando o passo pendente UMA vez só', async () => {
    const admin = adminClient()
    const { data: etiquetaA } = await admin
      .from('tags').insert({ organization_id: org.organizationId, name: `TetoA ${Date.now()}` }).select('id').single()
    const { data: etiquetaB } = await admin
      .from('tags').insert({ organization_id: org.organizationId, name: `TetoB ${Date.now()}` }).select('id').single()
    const deal = await org.criarNegocio()

    const automationId = await org.criarAutomacao([
      { id: 't1', order: 0, type: 'add_tag', name: 'Primeira', attributes: { tagId: etiquetaA!.id } },
      { id: 't2', order: 1, type: 'add_tag', name: 'Segunda', attributes: { tagId: etiquetaB!.id } },
    ])
    const enrollmentId = await inscrever({
      organizationId: org.organizationId, automationId, recordId: deal,
    })

    const primeira = await advanceEnrollmentWithClient(motor, enrollmentId, {
      now: '2027-06-01T12:00:00.000Z', maxStepsPerRun: 1,
    })
    expect(primeira.status).toBe('waiting')
    expect(primeira.stepsExecuted).toBe(1)

    // Parada por TETO: grava o passo ainda NÃO executado, com `wait_kind`
    // nulo — é isso que impede a retomada de pulá-lo achando que é espera.
    const { data: parada } = await org.supabase
      .from('automation_enrollments').select('current_step_id, wait_kind, resume_at').eq('id', enrollmentId).single()
    expect(parada?.current_step_id).toBe('t2')
    expect(parada?.wait_kind).toBeNull()

    const segunda = await advanceEnrollmentWithClient(motor, enrollmentId, { now: '2027-06-01T12:01:00.000Z' })
    expect(segunda.status).toBe('completed')
    expect(segunda.stepsExecuted).toBe(1)

    // O passo pendente rodou, e rodou UMA vez só — uma linha de histórico.
    const { data: execucoes } = await org.supabase
      .from('automation_step_runs').select('id, status').eq('enrollment_id', enrollmentId).eq('step_id', 't2')
    expect(execucoes ?? []).toHaveLength(1)
    expect(execucoes![0].status).toBe('ok')

    // E o caminho feliz GRAVA histórico: sem esta asserção, um insert quebrado
    // passaria despercebido em todo teste que só conta linhas ausentes.
    const { data: todas } = await org.supabase
      .from('automation_step_runs').select('step_id').eq('enrollment_id', enrollmentId)
    expect((todas ?? []).map((l) => l.step_id).sort()).toEqual(['t1', 't2'])
  })

  it('retoma uma espera ANINHADA dentro de um caminho do se/então', async () => {
    const admin = adminClient()
    const { data: etiquetaDentro } = await admin
      .from('tags').insert({ organization_id: org.organizationId, name: `Dentro ${Date.now()}` }).select('id').single()
    const { data: etiquetaDepois } = await admin
      .from('tags').insert({ organization_id: org.organizationId, name: `Depois ${Date.now()}` }).select('id').single()
    const deal = await org.criarNegocio()

    const automationId = await org.criarAutomacao([
      {
        id: 'ramo', order: 0, type: 'if_else', name: 'Vale muito?',
        paths: [
          {
            id: 'sim', label: 'Sim', conditions: [{ field: 'record.value', operator: 'gt', value: 50 }],
            steps: [
              { id: 'espera-dentro', order: 0, type: 'wait', name: 'Esperar', attributes: { mode: 'duration', value: 3, unit: 'hours' } },
              { id: 'acao-dentro', order: 1, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: etiquetaDentro!.id } },
            ],
          },
          { id: 'nao', label: 'Não', conditions: [], steps: [] },
        ],
      },
      { id: 'depois-do-ramo', order: 1, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: etiquetaDepois!.id } },
    ])
    const enrollmentId = await inscrever({
      organizationId: org.organizationId, automationId, recordId: deal,
    })

    const primeira = await advanceEnrollmentWithClient(motor, enrollmentId, { now: '2027-06-01T12:00:00.000Z' })
    expect(primeira.status).toBe('waiting')

    // A pilha do cursor é o que fica gravado em `current_path` — é ela que
    // permite retomar DENTRO do caminho, sem reavaliar o se/então.
    const { data: parada } = await org.supabase
      .from('automation_enrollments').select('current_step_id, current_path, resume_at').eq('id', enrollmentId).single()
    expect(parada?.current_step_id).toBe('espera-dentro')
    expect(parada?.current_path).toEqual([{ stepId: 'ramo', pathId: 'sim' }])
    expect(new Date(parada!.resume_at!).toISOString()).toBe('2027-06-01T15:00:00.000Z')

    const segunda = await advanceEnrollmentWithClient(motor, enrollmentId, { now: '2027-06-01T15:00:01.000Z' })
    expect(segunda.status).toBe('completed')
    // A ação de dentro do caminho + a ação DEPOIS do se/então: retomou no
    // nível certo e voltou a subir.
    expect(segunda.stepsExecuted).toBe(2)

    const { data: etiquetas } = await org.supabase
      .from('deal_tags').select('tag_id').eq('deal_id', deal)
    const ids = (etiquetas ?? []).map((l) => l.tag_id)
    expect(ids).toContain(etiquetaDentro!.id)
    expect(ids).toContain(etiquetaDepois!.id)
  })

  it('pula o se/então inteiro quando nenhum caminho bate', async () => {
    const admin = adminClient()
    const { data: etiquetaFim } = await admin
      .from('tags').insert({ organization_id: org.organizationId, name: `Fim ${Date.now()}` }).select('id').single()
    const deal = await org.criarNegocio()

    const automationId = await org.criarAutomacao([
      {
        id: 'sem-saida', order: 0, type: 'if_else', name: 'Nenhum bate',
        paths: [
          {
            id: 'a', label: 'A', conditions: [{ field: 'record.value', operator: 'gt', value: 1000000 }],
            steps: [{ id: 'a-1', order: 0, type: 'move_stage', name: 'Mover', attributes: { stageId: '00000000-0000-0000-0000-000000000000' } }],
          },
          {
            id: 'b', label: 'B', conditions: [{ field: 'record.value', operator: 'lt', value: 0 }],
            steps: [{ id: 'b-1', order: 0, type: 'move_stage', name: 'Mover', attributes: { stageId: '00000000-0000-0000-0000-000000000000' } }],
          },
        ],
      },
      { id: 'fim', order: 1, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: etiquetaFim!.id } },
    ])
    const enrollmentId = await inscrever({
      organizationId: org.organizationId, automationId, recordId: deal,
    })

    const r = await advanceEnrollmentWithClient(motor, enrollmentId, { now: RELOGIO })
    expect(r.status).toBe('completed')
    expect(r.stepsExecuted).toBe(1)

    // O roteamento fica em `detail`, com `status = 'ok'` — nunca em `error`,
    // que precisa continuar significando "este passo falhou".
    const { data: historico } = await org.supabase
      .from('automation_step_runs').select('status, error, detail').eq('enrollment_id', enrollmentId).eq('step_id', 'sem-saida').single()
    expect(historico?.status).toBe('ok')
    expect(historico?.error).toBeNull()
    expect(historico?.detail).toContain('Nenhum caminho bateu')
  })

  it('automação desativada não avança a inscrição nem mexe na retomada', async () => {
    const admin = adminClient()
    const { data: etiquetaInativa } = await admin
      .from('tags').insert({ organization_id: org.organizationId, name: `Inativa ${Date.now()}` }).select('id').single()
    const deal = await org.criarNegocio()

    const automationId = await org.criarAutomacao([
      { id: 'i1', order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: etiquetaInativa!.id } },
    ])
    const enrollmentId = await inscrever({
      organizationId: org.organizationId, automationId, recordId: deal,
    })
    await admin.from('automations').update({ is_active: false }).eq('id', automationId)

    const r = await advanceEnrollmentWithClient(motor, enrollmentId, { now: RELOGIO })
    expect(r.status).toBe('waiting')
    expect(r.stepsExecuted).toBe(0)

    // Desligar é "parar de agir", não "cancelar": a inscrição fica intacta.
    const { data } = await org.supabase
      .from('automation_enrollments').select('status, current_step_id, resume_at, finished_at').eq('id', enrollmentId).single()
    expect(data?.status).toBe('active')
    expect(data?.current_step_id).toBeNull()
    // Intacta = exatamente como nasceu; `resume_at` é o do `inscrever()`, e o
    // ponto é que o avanço não o tocou.
    expect(new Date(data!.resume_at!).toISOString()).toBe(RELOGIO)
    expect(data?.finished_at).toBeNull()
    const { data: etiquetas } = await org.supabase
      .from('deal_tags').select('tag_id').eq('deal_id', deal).eq('tag_id', etiquetaInativa!.id)
    expect(etiquetas ?? []).toHaveLength(0)

    // Reativou: volta a andar de onde estava.
    await admin.from('automations').update({ is_active: true }).eq('id', automationId)
    const depois = await advanceEnrollmentWithClient(motor, enrollmentId, { now: RELOGIO })
    expect(depois.status).toBe('completed')
    expect(depois.stepsExecuted).toBe(1)
  })

  // O motor roda com service role, que IGNORA RLS: a única defesa contra
  // cruzar organizações é a checagem explícita aqui. Este projeto já teve dois
  // furos cross-org exatamente nesta forma.
  describe('isolamento entre organizações', () => {
    it('falha sem executar nada quando a automação é de outra organização', async () => {
      const outra = await criarCenarioDeAutomacao()
      const admin = adminClient()
      const automacaoDaOutra = await outra.criarAutomacao([
        { id: 'x1', order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: outra.tagId } },
      ])
      const { data: inscricao } = await admin
        .from('automation_enrollments')
        .insert({
          organization_id: org.organizationId, automation_id: automacaoDaOutra,
          record_type: 'deal', record_id: org.dealsExtras[1],
          root_event_id: crypto.randomUUID(), depth: 0, status: 'active',
          // Fora do alcance de um tick no relógio real — ver RELOGIO acima.
          resume_at: RELOGIO,
        })
        .select('id').single()

      const r = await advanceEnrollmentWithClient(motor, inscricao!.id, { now: RELOGIO })
      expect(r.status).toBe('failed')
      expect(r.stepsExecuted).toBe(0)

      const { data } = await admin
        .from('automation_enrollments').select('last_error').eq('id', inscricao!.id).single()
      expect(data?.last_error).toContain('organização')

      // Nada rodou: nenhum registro de passo, nenhuma etiqueta atravessada.
      const { data: passos } = await admin
        .from('automation_step_runs').select('id').eq('enrollment_id', inscricao!.id)
      expect(passos ?? []).toHaveLength(0)
      const { data: etiquetas } = await admin
        .from('deal_tags').select('tag_id').eq('deal_id', org.dealsExtras[1]).eq('tag_id', outra.tagId)
      expect(etiquetas ?? []).toHaveLength(0)
    })

    it('falha sem executar nada quando o registro é de outra organização', async () => {
      const outra = await criarCenarioDeAutomacao()
      const admin = adminClient()
      const automationId = await org.criarAutomacao([
        { id: 'y1', order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: org.tagId } },
      ])
      const { data: inscricao } = await admin
        .from('automation_enrollments')
        .insert({
          organization_id: org.organizationId, automation_id: automationId,
          record_type: 'deal', record_id: outra.dealId, // negócio da OUTRA organização
          root_event_id: crypto.randomUUID(), depth: 0, status: 'active',
          // Fora do alcance de um tick no relógio real — ver RELOGIO acima.
          resume_at: RELOGIO,
        })
        .select('id').single()

      const r = await advanceEnrollmentWithClient(motor, inscricao!.id, { now: RELOGIO })
      expect(r.status).toBe('failed')
      expect(r.stepsExecuted).toBe(0)

      const { data } = await admin
        .from('automation_enrollments').select('last_error').eq('id', inscricao!.id).single()
      expect(data?.last_error).toContain('organização')

      const { data: passos } = await admin
        .from('automation_step_runs').select('id').eq('enrollment_id', inscricao!.id)
      expect(passos ?? []).toHaveLength(0)
      const { data: etiquetas } = await admin
        .from('deal_tags').select('tag_id').eq('deal_id', outra.dealId).eq('tag_id', org.tagId)
      expect(etiquetas ?? []).toHaveLength(0)
    })
  })
})
