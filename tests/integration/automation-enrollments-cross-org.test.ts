import { describe, it, expect, beforeAll } from 'vitest'
import {
  createEnrollmentWithClient,
  advanceEnrollmentWithClient,
  processDueEnrollments,
} from '@/server/automation-enrollments'
import { executeAction } from '@/server/automation-engine'
import { criarCenarioDeAutomacao } from '../helpers/automation-scenario'
import { adminClient } from '../helpers/supabase'

// SERVICE ROLE de propósito: é o ator real do motor em produção, e é o único
// contexto em que RLS não protege nada. Os testes de RLS (Task 6) provam que o
// USUÁRIO não atravessa; este arquivo prova que o MOTOR não atravessa, que é
// onde a barreira precisa estar escrita à mão em cada consulta.
//
// Duas organizações REAIS, cada uma com um usuário REAL do pool
// (`criarCenarioDeAutomacao` chama `takeIdentity()`), nunca "usuário real vs.
// usuário sem organização".
const motor = adminClient()

/** Um passo de etiqueta, que é a ação mais barata com efeito observável. */
function passoDeEtiqueta(tagId: string, id = 's1') {
  return { id, order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId } }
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
    const { enrollmentId: inscricaoB } = await createEnrollmentWithClient(motor, {
      organizationId: orgB.organizationId, automationId: automacaoB,
      recordType: 'deal', recordId: orgB.dealId,
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    })
    expect(inscricaoB).toBeTruthy()

    const r = await processDueEnrollments(motor, {
      now: new Date().toISOString(), organizationId: orgA.organizationId,
    })

    const { data } = await motor
      .from('automation_enrollments').select('status').eq('id', inscricaoB!).single()
    expect(data?.status).toBe('active') // intocada

    // E nada foi executado por conta dela: o tick escopado à A não pode nem
    // ter contado a inscrição da B no lote.
    const { count } = await motor
      .from('automation_step_runs').select('id', { count: 'exact', head: true })
      .eq('enrollment_id', inscricaoB!)
    expect(count).toBe(0)
    expect(r.failed).toBe(0)
  })

  it('a RPC de claim escopada à organização A nunca devolve inscrição da organização B', async () => {
    // Um nível abaixo do teste anterior: prova a barreira na própria RPC, não
    // só o efeito observável no laço em TypeScript.
    const negocioB = await orgB.criarNegocio('Negócio do claim cross-org')
    const automacaoB = await orgB.criarAutomacao([passoDeEtiqueta(orgB.tagId)])
    const { enrollmentId: inscricaoB } = await createEnrollmentWithClient(motor, {
      organizationId: orgB.organizationId, automationId: automacaoB,
      recordType: 'deal', recordId: negocioB,
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    })

    const { data, error } = await motor.rpc('automation_claim_enrollments', {
      p_limit: 50, p_now: new Date().toISOString(), p_organization_id: orgA.organizationId,
    })
    expect(error).toBeNull()
    expect((data ?? []).map((linha) => linha.id)).not.toContain(inscricaoB!)
    // Mais forte que "não contém a minha": NENHUMA linha reivindicada pode ser
    // de outra organização.
    for (const linha of data ?? []) expect(linha.organization_id).toBe(orgA.organizationId)

    // E o lease da inscrição da B continua livre — nem foi carimbado.
    const { data: depois } = await motor
      .from('automation_enrollments').select('claimed_at, status').eq('id', inscricaoB!).single()
    expect(depois?.claimed_at).toBeNull()
    expect(depois?.status).toBe('active')
  })

  it('automação da organização A nunca age sobre registro da organização B', async () => {
    const automacaoA = await orgA.criarAutomacao([passoDeEtiqueta(orgA.tagId)])
    const r = await createEnrollmentWithClient(motor, {
      organizationId: orgA.organizationId, automationId: automacaoA,
      recordType: 'deal', recordId: orgB.dealId, // registro da OUTRA organização
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    })
    // A inscrição até pode ser criada (service role ignora RLS, e `record_id`
    // é polimórfico, sem FK que a barre), mas o avanço precisa recusar.
    expect(r.created).toBe(true)

    const avanco = await advanceEnrollmentWithClient(motor, r.enrollmentId!, { now: new Date().toISOString() })
    expect(avanco.status).toBe('failed')
    expect(avanco.stepsExecuted).toBe(0)

    const { data: inscricao } = await motor
      .from('automation_enrollments').select('status, last_error').eq('id', r.enrollmentId!).single()
    expect(inscricao?.status).toBe('failed')
    expect(inscricao?.last_error).toContain('não pertence à organização')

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
    const { enrollmentId } = await createEnrollmentWithClient(motor, {
      organizationId: orgA.organizationId, automationId: automacaoB, // automação da OUTRA organização
      recordType: 'deal', recordId: negocioA,
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    })
    expect(enrollmentId).toBeTruthy()

    const avanco = await advanceEnrollmentWithClient(motor, enrollmentId!, { now: new Date().toISOString() })
    expect(avanco.status).toBe('failed')
    expect(avanco.stepsExecuted).toBe(0)

    // A etiqueta da B não pode ter encostado num negócio da A.
    const { data: etiquetas } = await motor
      .from('deal_tags').select('tag_id').eq('deal_id', negocioA)
    expect(etiquetas ?? []).toHaveLength(0)

    // E o tick da A também não pega essa inscrição: o claim junta
    // inscrição×automação conferindo a organização, então ela nunca é
    // reivindicada por lado nenhum.
    const { data: reivindicadas } = await motor.rpc('automation_claim_enrollments', {
      p_limit: 50, p_now: new Date().toISOString(), p_organization_id: orgA.organizationId,
    })
    expect((reivindicadas ?? []).map((linha) => linha.id)).not.toContain(enrollmentId!)
  })

  it('o se/então nunca chega a ler registro de outra organização', async () => {
    // Este é o ponto exato do risco: `loadAutomationRecord` busca só por
    // `id`, SEM filtrar organização — quem lê um registro da outra
    // organização é ele. A defesa mora em `advanceEnrollmentWithClient`, e o
    // que se prova aqui é que ela cobre o caminho do `if_else`, que é o único
    // consumidor desse carregamento.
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
    const { enrollmentId } = await createEnrollmentWithClient(motor, {
      organizationId: orgA.organizationId, automationId: automacaoA,
      recordType: 'deal', recordId: orgB.outroDealId, // registro da OUTRA organização
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    })

    const avanco = await advanceEnrollmentWithClient(motor, enrollmentId!, { now: new Date().toISOString() })
    expect(avanco.status).toBe('failed')

    // Zero passos registrados: a recusa acontece ANTES do se/então, então nem
    // o `if_else` (que sempre grava um `step_run` dizendo qual caminho tomou)
    // chegou a rodar.
    const { count } = await motor
      .from('automation_step_runs').select('id', { count: 'exact', head: true })
      .eq('enrollment_id', enrollmentId!)
    expect(count).toBe(0)

    const { data: etiquetas } = await motor
      .from('deal_tags').select('tag_id').eq('deal_id', orgB.outroDealId)
    expect((etiquetas ?? []).map((linha) => linha.tag_id)).not.toContain(orgA.tagId)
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
    const { enrollmentId } = await createEnrollmentWithClient(motor, {
      organizationId: orgA.organizationId, automationId: automacaoA,
      recordType: 'deal', recordId: negocioA,
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    })

    const primeira = await advanceEnrollmentWithClient(motor, enrollmentId!, { now: '2026-09-10T12:00:00.000Z' })
    expect(primeira.status).toBe('waiting')

    await motor.from('automation_enrollments')
      .update({ record_id: orgB.terceiroDealId }).eq('id', enrollmentId!)

    const retomada = await advanceEnrollmentWithClient(motor, enrollmentId!, { now: '2026-09-10T13:30:00.000Z' })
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
    expect(comRegistroForasteiro.status).toBe('error')

    // O outro lado da mesma moeda: registro legítimo, ETIQUETA forasteira.
    const negocioA = await orgA.criarNegocio('Negócio da etiqueta forasteira')
    const comEtiquetaForasteira = await executeAction(motor, { ...contextoDaA, recordId: negocioA }, {
      nodeId: 's1', parentNodeId: null, actionType: 'add_tag', params: { tagId: orgB.tagId },
    })
    expect(comEtiquetaForasteira.status).toBe('error')

    const { data: etiquetas } = await motor
      .from('deal_tags').select('tag_id').eq('deal_id', negocioA)
    expect(etiquetas ?? []).toHaveLength(0)
  })

  it('nenhum automation_step_runs é gravado para organização diferente da inscrição', async () => {
    // Roda um fluxo legítimo em cada organização e depois audita o histórico
    // inteiro das duas: toda linha de histórico tem que carregar a
    // organização da SUA inscrição.
    for (const org of [orgA, orgB]) {
      const negocio = await org.criarNegocio('Negócio do histórico')
      const automacao = await org.criarAutomacao([passoDeEtiqueta(org.tagId, 'hist-1')])
      const { enrollmentId } = await createEnrollmentWithClient(motor, {
        organizationId: org.organizationId, automationId: automacao,
        recordType: 'deal', recordId: negocio,
        rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
      })
      const avanco = await advanceEnrollmentWithClient(motor, enrollmentId!, { now: new Date().toISOString() })
      expect(avanco.status).toBe('completed')
    }

    const { data: inscricoes } = await motor
      .from('automation_enrollments').select('id, organization_id')
      .in('organization_id', [orgA.organizationId, orgB.organizationId])
    expect((inscricoes ?? []).length).toBeGreaterThan(0)
    const organizacaoPorInscricao = new Map((inscricoes ?? []).map((i) => [i.id, i.organization_id]))

    const { data: historico } = await motor
      .from('automation_step_runs').select('id, enrollment_id, organization_id')
      .in('enrollment_id', [...organizacaoPorInscricao.keys()])
    expect((historico ?? []).length).toBeGreaterThan(0)
    for (const linha of historico ?? []) {
      expect(linha.organization_id).toBe(organizacaoPorInscricao.get(linha.enrollment_id))
    }
  }, 60_000)
})
