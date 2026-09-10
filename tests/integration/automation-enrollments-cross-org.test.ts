import { describe, it, expect, beforeAll } from 'vitest'
import {
  createEnrollmentWithClient,
  advanceEnrollmentWithClient,
  processDueEnrollments,
} from '@/server/automation-enrollments'
import { executeAction, loadAutomationRecord } from '@/server/automation-engine'
import { criarCenarioDeAutomacao } from '../helpers/automation-scenario'
import { adminClient, anonClient } from '../helpers/supabase'

// SERVICE ROLE de propósito: é o ator real do motor em produção, e é o único
// contexto em que RLS não protege nada. Os testes de RLS (Task 6) provam que o
// USUÁRIO não atravessa; este arquivo prova que o MOTOR não atravessa, que é
// onde a barreira precisa estar escrita à mão em cada consulta.
//
// Duas organizações REAIS, cada uma com um usuário REAL do pool
// (`criarCenarioDeAutomacao` chama `takeIdentity()`), nunca "usuário real vs.
// usuário sem organização".
const motor = adminClient()

// Relógio deste arquivo, bem no futuro.
//
// Não é enfeite: `automations-tick-route.test.ts` roda em paralelo e chama a
// rota de verdade, que executa `processDueEnrollments` SEM `organizationId` —
// tick GLOBAL, que enxerga as inscrições deste arquivo. Uma inscrição
// vencida no tempo real seria avançada por aquele arquivo entre duas linhas
// daqui, e as asserções de "intocada" falhariam de forma intermitente.
//
// Toda inscrição deste arquivo nasce, portanto, com `resume_at` neste
// instante futuro (inerte para qualquer tick que use o relógio real), e todo
// avanço/claim deliberado daqui passa este mesmo instante como `now` — para
// ele, e só para ele, a inscrição está vencida.
const AGORA = '2027-06-01T12:00:00.000Z'

/** Um passo de etiqueta, que é a ação mais barata com efeito observável. */
function passoDeEtiqueta(tagId: string, id = 's1') {
  return { id, order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId } }
}

/**
 * Inscrição criada JÁ inerte: `waiting` com `resume_at` no futuro combinado.
 * Direto no banco em vez de `createEnrollmentWithClient` porque o caminho do
 * motor cria `active` com `resume_at` nulo — imediatamente reivindicável — e
 * o intervalo entre a criação e um `update` de `resume_at` seria justamente a
 * janela em que o tick global de outro arquivo a pegaria.
 */
async function criarInscricaoInerte(params: {
  organizationId: string; automationId: string; recordId: string; quando?: string
}) {
  const { data, error } = await motor
    .from('automation_enrollments')
    .insert({
      organization_id: params.organizationId,
      automation_id: params.automationId,
      record_type: 'deal',
      record_id: params.recordId,
      root_event_id: crypto.randomUUID(),
      depth: 0,
      status: 'waiting',
      resume_at: params.quando ?? AGORA,
    })
    .select('id')
    .single()
  if (error) throw error
  return data.id
}

describe('motor não atravessa organizações', () => {
  let orgA: Awaited<ReturnType<typeof criarCenarioDeAutomacao>>
  let orgB: Awaited<ReturnType<typeof criarCenarioDeAutomacao>>

  beforeAll(async () => {
    orgA = await criarCenarioDeAutomacao()
    orgB = await criarCenarioDeAutomacao()
    // Sanidade do próprio teste: se as duas organizações (ou os dois usuários)
    // fossem a mesma, todo este arquivo passaria sem provar nada.
    expect(orgA.organizationId).not.toBe(orgB.organizationId)
  }, 60_000)

  it('processar a organização A não toca em inscrição da organização B', async () => {
    const automacaoB = await orgB.criarAutomacao([passoDeEtiqueta(orgB.tagId)])
    const inscricaoB = await criarInscricaoInerte({
      organizationId: orgB.organizationId, automationId: automacaoB, recordId: orgB.dealId,
    })
    // Controle positivo: sem uma inscrição da A vencida no mesmo instante,
    // este teste ficaria verde até se `processDueEnrollments` parasse de
    // reivindicar qualquer coisa.
    const automacaoA = await orgA.criarAutomacao([passoDeEtiqueta(orgA.tagId)])
    const inscricaoA = await criarInscricaoInerte({
      organizationId: orgA.organizationId, automationId: automacaoA,
      recordId: await orgA.criarNegocio('Negócio do controle positivo'),
    })

    const r = await processDueEnrollments(motor, { now: AGORA, organizationId: orgA.organizationId })

    // O tick REALMENTE trabalhou...
    expect(r.processed).toBeGreaterThanOrEqual(1)
    expect(r.failed).toBe(0)
    const { data: daA } = await motor
      .from('automation_enrollments').select('status').eq('id', inscricaoA).single()
    expect(daA?.status).toBe('completed')

    // ...e mesmo assim não encostou na organização B.
    const { data: daB } = await motor
      .from('automation_enrollments').select('status').eq('id', inscricaoB).single()
    expect(daB?.status).toBe('waiting')
    const { count } = await motor
      .from('automation_step_runs').select('id', { count: 'exact', head: true })
      .eq('enrollment_id', inscricaoB)
    expect(count).toBe(0)
  })

  it('a RPC de claim escopada à organização A nunca devolve inscrição da organização B', async () => {
    // Um nível abaixo do teste anterior: prova a barreira na própria RPC, não
    // só o efeito observável no laço em TypeScript.
    const automacaoB = await orgB.criarAutomacao([passoDeEtiqueta(orgB.tagId)])
    const inscricaoB = await criarInscricaoInerte({
      organizationId: orgB.organizationId, automationId: automacaoB,
      recordId: await orgB.criarNegocio('Negócio do claim cross-org'),
    })

    const { data, error } = await motor.rpc('automation_claim_enrollments', {
      p_limit: 50, p_now: AGORA, p_organization_id: orgA.organizationId,
    })
    expect(error).toBeNull()
    expect((data ?? []).map((linha) => linha.id)).not.toContain(inscricaoB)
    // Mais forte que "não contém a minha": NENHUMA linha reivindicada pode ser
    // de outra organização.
    for (const linha of data ?? []) expect(linha.organization_id).toBe(orgA.organizationId)

    // E o lease da inscrição da B continua livre — nem foi carimbado.
    const { data: depois } = await motor
      .from('automation_enrollments').select('claimed_at, status').eq('id', inscricaoB).single()
    expect(depois?.claimed_at).toBeNull()
    expect(depois?.status).toBe('waiting')
  })

  it('automação da organização A nunca age sobre registro da organização B', async () => {
    const automacaoA = await orgA.criarAutomacao([passoDeEtiqueta(orgA.tagId)])
    // Aqui o caminho de criação do motor é parte do que se prova: a inscrição
    // atravessadora É criada (service role ignora RLS e `record_id` é
    // polimórfico, sem FK que a barre) — quem recusa é o avanço.
    const r = await createEnrollmentWithClient(motor, {
      organizationId: orgA.organizationId, automationId: automacaoA,
      recordType: 'deal', recordId: orgB.dealId, // registro da OUTRA organização
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    })
    expect(r.created).toBe(true)

    const avanco = await advanceEnrollmentWithClient(motor, r.enrollmentId!, { now: new Date().toISOString() })
    expect(avanco.status).toBe('failed')
    expect(avanco.stepsExecuted).toBe(0)

    const { data: inscricao } = await motor
      .from('automation_enrollments').select('status, last_error').eq('id', r.enrollmentId!).single()
    expect(inscricao?.status).toBe('failed')
    // Frase COMPLETA: as duas checagens de organização compartilham a
    // substring "não pertence à organização", e a mensagem é a única coisa
    // que diz qual das duas disparou.
    expect(inscricao?.last_error).toBe('O registro alvo não pertence à organização da inscrição (ou não existe mais).')

    // Recusar sem efeito colateral: o negócio da B não pode ter recebido a
    // etiqueta da A (nem etiqueta nenhuma vinda daqui).
    const { data: etiquetasDoNegocioB } = await motor
      .from('deal_tags').select('tag_id').eq('deal_id', orgB.dealId)
    expect((etiquetasDoNegocioB ?? []).map((linha) => linha.tag_id)).not.toContain(orgA.tagId)
  })

  it('inscrição cuja automação é de outra organização falha sem executar passo', async () => {
    // O espelho do teste acima: aqui o registro é legítimo e quem atravessa é
    // a AUTOMAÇÃO. É a checagem nº 1 de `advanceEnrollmentWithClient`.
    const negocioA = await orgA.criarNegocio('Negócio da automação forasteira')
    const automacaoB = await orgB.criarAutomacao([passoDeEtiqueta(orgB.tagId)])
    const enrollmentId = await criarInscricaoInerte({
      organizationId: orgA.organizationId, automationId: automacaoB, // automação da OUTRA organização
      recordId: negocioA,
    })

    // O claim vem ANTES do avanço de propósito: depois de avançar, a
    // inscrição está `failed` e o claim a ignoraria pelo filtro de status —
    // a asserção passaria sem provar nada sobre a junção por organização.
    // O claim junta inscrição×automação conferindo a organização, então uma
    // inscrição órfã dessas nunca é reivindicada por lado nenhum.
    const { data: reivindicadas } = await motor.rpc('automation_claim_enrollments', {
      p_limit: 50, p_now: AGORA, p_organization_id: orgA.organizationId,
    })
    expect((reivindicadas ?? []).map((linha) => linha.id)).not.toContain(enrollmentId)

    const avanco = await advanceEnrollmentWithClient(motor, enrollmentId, { now: AGORA })
    expect(avanco.status).toBe('failed')
    expect(avanco.stepsExecuted).toBe(0)
    const { data: inscricao } = await motor
      .from('automation_enrollments').select('last_error').eq('id', enrollmentId).single()
    expect(inscricao?.last_error).toBe('A automação não pertence à organização da inscrição (ou não existe mais).')

    // A etiqueta da B não pode ter encostado num negócio da A.
    const { data: etiquetas } = await motor
      .from('deal_tags').select('tag_id').eq('deal_id', negocioA)
    expect(etiquetas ?? []).toHaveLength(0)
  })

  it('o se/então nunca chega a ler registro de outra organização', async () => {
    // O `if_else` é o único consumidor de `loadAutomationRecord`. A defesa
    // mora em `advanceEnrollmentWithClient` (a checagem do registro alvo), e
    // o que se prova aqui é que ela cobre esse caminho.
    const automacaoA = await orgA.criarAutomacao([
      {
        id: 'cond-1', order: 0, name: 'Vale mais que zero?', type: 'if_else',
        paths: [
          // A condição bate para QUALQUER negócio semeado (value = 100), então
          // se o motor tivesse lido o registro da B ele desceria por aqui e
          // etiquetaria — a falha seria visível, não silenciosa.
          { id: 'sim', label: 'Sim', conditions: [{ field: 'record.value', operator: 'gt', value: 0 }], steps: [passoDeEtiqueta(orgA.tagId, 'etiqueta-sim')] },
          { id: 'nao', label: 'Não', conditions: [], steps: [] },
        ],
      },
    ])
    const enrollmentId = await criarInscricaoInerte({
      organizationId: orgA.organizationId, automationId: automacaoA,
      recordId: orgB.outroDealId, // registro da OUTRA organização
    })

    const avanco = await advanceEnrollmentWithClient(motor, enrollmentId, { now: AGORA })
    expect(avanco.status).toBe('failed')

    // Zero passos registrados: a recusa acontece ANTES do se/então, então nem
    // o `if_else` (que sempre grava um `step_run` dizendo qual caminho tomou)
    // chegou a rodar.
    const { count } = await motor
      .from('automation_step_runs').select('id', { count: 'exact', head: true })
      .eq('enrollment_id', enrollmentId)
    expect(count).toBe(0)

    const { data: etiquetas } = await motor
      .from('deal_tags').select('tag_id').eq('deal_id', orgB.outroDealId)
    expect((etiquetas ?? []).map((linha) => linha.tag_id)).not.toContain(orgA.tagId)
  })

  it('loadAutomationRecord não devolve registro, campo nem etiqueta de outra organização', async () => {
    // A camada de baixo, agora que ela exige `organizationId`. Antes disto a
    // função buscava só por `id`/`record_id` — a forma exata dos dois furos
    // cross-org que este projeto já teve.
    expect(await loadAutomationRecord(motor, orgA.organizationId, 'deal', orgB.dealId)).toBeNull()

    // Os dois satélites (etiquetas e campos personalizados) também passaram
    // a ser filtrados por organização, mas ali o filtro é DEFESA EM
    // PROFUNDIDADE: tentar montar o dado atravessador mostra que o banco não
    // deixa nem existir — as triggers `validate_tag_link_ownership` (Fase 1)
    // e `validate_custom_field_value` (corrigida na Fase 2, no fix
    // `fix_cross_org_tag_and_field_writes`) recusam o vínculo até para a
    // service role. Registrado como asserção para que uma regressão nessas
    // triggers apareça aqui e não só no motor.
    const negocioA = await orgA.criarNegocio('Negócio com satélites das duas orgs')
    await motor.from('deal_tags').insert({ deal_id: negocioA, tag_id: orgA.tagId })
    const vinculoForasteiro = await motor.from('deal_tags')
      .insert({ deal_id: negocioA, tag_id: orgB.tagId }).select()
    expect(vinculoForasteiro.error?.message).toContain('A tag não pertence à mesma organização do registro')

    const { data: campoDaB } = await motor.from('custom_field_definitions').insert({
      organization_id: orgB.organizationId, entity_type: 'deal', name: 'Campo da B', field_type: 'text',
    }).select('id').single()
    const valorForasteiro = await motor.from('custom_field_values').insert({
      organization_id: orgB.organizationId, definition_id: campoDaB!.id, record_id: negocioA, value: 'vazado' as never,
    }).select()
    expect(valorForasteiro.error?.message).toContain('Registro relacionado não pertence a esta organização')

    // E o caminho normal continua inteiro depois dos filtros novos (o das
    // etiquetas virou `tags!inner`, que é fácil de escrever de um jeito que
    // some com tudo).
    const retrato = await loadAutomationRecord(motor, orgA.organizationId, 'deal', negocioA)
    expect(retrato!['record.tags']).toEqual(['Etiqueta Automação'])
    expect(retrato!['record.id']).toBe(negocioA)
  })

  it('trocar o registro alvo por um de outra organização no meio da espera não passa na retomada', async () => {
    // Ataque à janela de tempo: a inscrição nasce legítima, para numa espera,
    // e só então o `record_id` é apontado para a outra organização. Se a
    // checagem só valesse na criação, a retomada executaria o passo seguinte
    // sobre o registro forasteiro.
    const negocioA = await orgA.criarNegocio('Negócio sequestrado em espera')
    const automacaoA = await orgA.criarAutomacao([
      { id: 'w1', order: 0, type: 'wait', name: 'Esperar', attributes: { mode: 'duration', value: 1, unit: 'hours' } },
      { id: 's2', order: 1, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: orgA.tagId } },
    ])
    const enrollmentId = await criarInscricaoInerte({
      organizationId: orgA.organizationId, automationId: automacaoA, recordId: negocioA,
    })

    const primeira = await advanceEnrollmentWithClient(motor, enrollmentId, { now: AGORA })
    expect(primeira.status).toBe('waiting')
    // A espera de 1h cai em 2027-06-01T13:00Z — ainda no futuro para
    // qualquer tick que use o relógio real, então nada de fora a retoma
    // antes da retomada deliberada abaixo.

    await motor.from('automation_enrollments')
      .update({ record_id: orgB.terceiroDealId }).eq('id', enrollmentId)

    const retomada = await advanceEnrollmentWithClient(motor, enrollmentId, { now: '2027-06-01T13:30:00.000Z' })
    expect(retomada.status).toBe('failed')
    expect(retomada.stepsExecuted).toBe(0)

    const { data: etiquetas } = await motor
      .from('deal_tags').select('tag_id').eq('deal_id', orgB.terceiroDealId)
    expect((etiquetas ?? []).map((linha) => linha.tag_id)).not.toContain(orgA.tagId)
  })

  it('as RPCs de ação recusam registro e etiqueta de outra organização (defesa em profundidade)', async () => {
    // Se algum dia alguém remover a checagem de `advanceEnrollmentWithClient`,
    // esta camada ainda barra: `assert_automation_record_ownership` roda
    // dentro de cada RPC `automation_*`, no banco.
    const contextoDaA = {
      organizationId: orgA.organizationId,
      automationId: orgA.automationId,
      recordType: 'deal' as const,
      recordId: orgB.dealId, // registro da OUTRA organização
      rootEventId: crypto.randomUUID(),
      depth: 0,
    }
    const comRegistroForasteiro = await executeAction(motor, contextoDaA, {
      nodeId: 's1', parentNodeId: null, actionType: 'add_tag', params: { tagId: orgA.tagId },
    })
    // A MENSAGEM importa: `executeAction` transforma qualquer exceção em
    // `{ status: 'error' }`, então sem conferi-la o teste passaria igual se a
    // RPC nem tivesse rodado (assinatura errada, EXECUTE negado, enum
    // inválido) — e é justamente este o teste que prova a defesa do banco.
    expect(comRegistroForasteiro).toEqual({ status: 'error', message: 'Negócio não pertence a esta organização' })

    // O outro lado da mesma moeda: registro legítimo, ETIQUETA forasteira.
    const negocioA = await orgA.criarNegocio('Negócio da etiqueta forasteira')
    const comEtiquetaForasteira = await executeAction(motor, { ...contextoDaA, recordId: negocioA }, {
      nodeId: 's1', parentNodeId: null, actionType: 'add_tag', params: { tagId: orgB.tagId },
    })
    expect(comEtiquetaForasteira).toEqual({ status: 'error', message: 'Tag não pertence a esta organização' })

    const { data: etiquetas } = await motor
      .from('deal_tags').select('tag_id').eq('deal_id', negocioA)
    expect(etiquetas ?? []).toHaveLength(0)
  })

  it('usuário da A não consegue inscrever registro nem automação da B por chamada direta à API', async () => {
    // O motor recusa a inscrição atravessadora (testes acima), mas o banco
    // não precisa nem deixá-la nascer: a policy de insert amarra
    // `automation_id` e `record_id` à organização da linha.
    const negocioA = await orgA.criarNegocio('Negócio da inscrição pela API')
    const automacaoA = await orgA.criarAutomacao([passoDeEtiqueta(orgA.tagId)])
    const automacaoB = await orgB.criarAutomacao([passoDeEtiqueta(orgB.tagId)])
    const base = {
      organization_id: orgA.organizationId, record_type: 'deal' as const,
      root_event_id: crypto.randomUUID(), depth: 0,
    }

    // Controle positivo primeiro: a inscrição legítima da A passa. Sem ele,
    // uma policy que negasse tudo deixaria os dois ataques abaixo verdes.
    const legitima = await orgA.supabase.from('automation_enrollments')
      .insert({ ...base, automation_id: automacaoA, record_id: negocioA }).select('id').single()
    expect(legitima.error).toBeNull()

    const comAutomacaoDaB = await orgA.supabase.from('automation_enrollments')
      .insert({ ...base, automation_id: automacaoB, record_id: negocioA }).select('id')
    expect(comAutomacaoDaB.error).not.toBeNull()

    const comRegistroDaB = await orgA.supabase.from('automation_enrollments')
      .insert({ ...base, automation_id: automacaoA, record_id: orgB.dealId }).select('id')
    expect(comRegistroDaB.error).not.toBeNull()

    // E o mesmo vale para o update: a linha legítima não pode ser apontada
    // para o registro da B depois de criada.
    const sequestro = await orgA.supabase.from('automation_enrollments')
      .update({ record_id: orgB.dealId }).eq('id', legitima.data!.id).select('id')
    expect(sequestro.data ?? []).toHaveLength(0)
    const { data: intacta } = await motor
      .from('automation_enrollments').select('record_id').eq('id', legitima.data!.id).single()
    expect(intacta?.record_id).toBe(negocioA)
  })

  it('usuário da A não consegue gravar histórico numa inscrição da B por chamada direta à API', async () => {
    // `automation_step_runs` só validava `organization_id`. Nada amarrava
    // `enrollment_id`: um usuário da A escrevia, com `organization_id = A`,
    // no histórico de execução de uma inscrição da B — falsificando
    // justamente a tabela que existe para contar o que aconteceu.
    const automacaoB = await orgB.criarAutomacao([passoDeEtiqueta(orgB.tagId)])
    const inscricaoDaB = await criarInscricaoInerte({
      organizationId: orgB.organizationId, automationId: automacaoB,
      recordId: await orgB.criarNegocio('Negócio do histórico forjado'),
    })
    const automacaoA = await orgA.criarAutomacao([passoDeEtiqueta(orgA.tagId)])
    const inscricaoDaA = await criarInscricaoInerte({
      organizationId: orgA.organizationId, automationId: automacaoA,
      recordId: await orgA.criarNegocio('Negócio do histórico legítimo'),
    })
    const linha = { step_id: 'forjado', step_type: 'add_tag', status: 'ok' }

    // Controle positivo: no histórico da PRÓPRIA inscrição o usuário escreve.
    const propria = await orgA.supabase.from('automation_step_runs')
      .insert({ ...linha, organization_id: orgA.organizationId, enrollment_id: inscricaoDaA }).select('id')
    expect(propria.error).toBeNull()

    const forjada = await orgA.supabase.from('automation_step_runs')
      .insert({ ...linha, organization_id: orgA.organizationId, enrollment_id: inscricaoDaB }).select('id')
    expect(forjada.error).not.toBeNull()

    const { count } = await motor
      .from('automation_step_runs').select('id', { count: 'exact', head: true })
      .eq('enrollment_id', inscricaoDaB)
    expect(count).toBe(0)
  })

  it('a chave anônima não consegue usar automation_record_in_organization como oráculo cross-org', async () => {
    // A função nova é `security definer` (ignora RLS) e mora no schema
    // exposto ao PostgREST: sem o bloco de revoke, um `POST /rest/v1/rpc/`
    // com a chave anônima responderia `true/false` sobre uma linha de
    // qualquer organização — leitura cross-org, mesmo que só de um bit.
    const anonimo = anonClient()
    const { error } = await anonimo.rpc('automation_record_in_organization', {
      p_record_type: 'deal', p_record_id: orgB.dealId, p_organization_id: orgB.organizationId,
    })
    expect(error?.message).toContain('permission denied for function automation_record_in_organization')

    // `authenticated` mantém o EXECUTE de propósito: a função é avaliada
    // dentro das policies de `automation_enrollments`, e sem o privilégio o
    // insert LEGÍTIMO do próprio usuário morre — o controle positivo do
    // teste de inscrição por API é justamente o que garante isso.
  })

  it('um usuário logado também não usa automation_record_in_organization como oráculo sobre outra organização', async () => {
    // O revoke fecha só a porta do `anon`. Como `authenticated` PRECISA do
    // EXECUTE (as policies o exigem), sobrava a saída de chamar a função
    // direto por `POST /rest/v1/rpc/`: ela é `security definer`, então
    // responderia o bit de posse sobre uma linha da outra organização. A
    // guarda `p_organization_id in (select public.user_organization_ids())`,
    // no CORPO da função, é o que fecha isso.
    const oraculo = await orgA.supabase.rpc('automation_record_in_organization', {
      p_record_type: 'deal', p_record_id: orgB.dealId, p_organization_id: orgB.organizationId,
    })
    expect(oraculo.error).toBeNull()
    expect(oraculo.data).toBe(false)

    // Controle positivo: sobre a PRÓPRIA organização a resposta continua
    // sendo a verdade — é dela que as policies de insert/update dependem.
    const proprio = await orgA.supabase.rpc('automation_record_in_organization', {
      p_record_type: 'deal', p_record_id: orgA.dealId, p_organization_id: orgA.organizationId,
    })
    expect(proprio.error).toBeNull()
    expect(proprio.data).toBe(true)
  })

  it('automation_jobs continua sem policy alguma — nenhum usuário toca a fila do motor antigo', async () => {
    // O motor antigo (`processAutomationJob`) trata o job como fonte da
    // verdade sobre organização. Isso só é seguro porque NINGUÉM além da
    // service role e das triggers `security definer` escreve nesta tabela —
    // RLS habilitada com zero policies. Se alguém adicionar uma policy no
    // futuro, este teste avisa antes de virar furo cross-org.
    const { data: job, error: erroDoSeed } = await motor.from('automation_jobs').insert({
      organization_id: orgA.organizationId, automation_id: orgA.automationId,
      record_type: 'deal', record_id: orgA.dealId, root_event_id: crypto.randomUUID(),
    }).select('id').single()
    expect(erroDoSeed).toBeNull()

    // Nem o job da PRÓPRIA organização é visível: "zero policies" nega tudo.
    const leitura = await orgA.supabase.from('automation_jobs').select('id').eq('id', job!.id)
    expect(leitura.data ?? []).toHaveLength(0)

    const escrita = await orgA.supabase.from('automation_jobs').insert({
      organization_id: orgA.organizationId, automation_id: orgA.automationId,
      record_type: 'deal', record_id: orgA.dealId, root_event_id: crypto.randomUUID(),
    }).select('id')
    expect(escrita.error).not.toBeNull()
  })
})
