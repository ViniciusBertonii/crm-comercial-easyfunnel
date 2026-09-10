import { describe, it, expect, beforeAll } from 'vitest'
import { processDueEnrollments } from '@/server/automation-enrollments'
import { criarCenarioDeAutomacao } from '../helpers/automation-scenario'
import { adminClient } from '../helpers/supabase'

// O tick roda com SERVICE ROLE em produção: a RPC de claim é `security
// definer` e nega execução ao papel autenticado, exatamente como as demais
// `automation_*`. As asserções usam `org.supabase` (cliente do dono, sujeito a
// RLS) sempre que o ponto é provar o efeito visível para a organização.
const motor = adminClient()

// Relógio deste arquivo, bem no futuro — mesma técnica de
// `automation-enrollments-cross-org.test.ts`.
//
// Não é enfeite: `automations-tick-route.test.ts` roda em paralelo e chama a
// rota de verdade, que executa `processDueEnrollments` SEM `organizationId`
// (tick GLOBAL, como em produção). Uma inscrição deste arquivo vencida no
// TEMPO REAL pode ser reivindicada e avançada por aquele tick entre duas
// linhas daqui — e aí `processed`, `claimed_at` e `status` viram loteria.
// Era o flake de 1 em 6 rodadas registrado na revisão da fase.
//
// Por isso `inscrever()` cria a inscrição JÁ com `resume_at` neste instante,
// numa única operação (criar e depois empurrar `resume_at` deixaria a janela
// aberta por alguns milissegundos, em vez de fechá-la): para
// qualquer tick que use o relógio real a inscrição ainda não venceu; só as
// chamadas daqui, que passam este mesmo `now`, a enxergam vencida.
const RELOGIO = '2027-06-01T12:00:00.000Z'
const emMinutos = (minutos: number) => new Date(Date.parse(RELOGIO) + minutos * 60_000).toISOString()

async function inscrever(
  cenario: Awaited<ReturnType<typeof criarCenarioDeAutomacao>>, automationId: string, dealId: string,
): Promise<string> {
  const { data, error } = await motor
    .from('automation_enrollments')
    .insert({
      organization_id: cenario.organizationId,
      automation_id: automationId,
      record_type: 'deal',
      record_id: dealId,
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

describe('processDueEnrollments', () => {
  let org: Awaited<ReturnType<typeof criarCenarioDeAutomacao>>
  beforeAll(async () => { org = await criarCenarioDeAutomacao() })

  it('retoma apenas as inscrições cujo resume_at já venceu', async () => {
    const automationId = await org.criarAutomacao([
      { id: 'w1', order: 0, type: 'wait', name: 'Esperar', attributes: { mode: 'duration', value: 1, unit: 'hours' } },
      { id: 's2', order: 1, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: org.tagId } },
    ])
    const enrollmentId = await inscrever(org, automationId, org.dealId)

    // Primeira passada: para na espera.
    await processDueEnrollments(motor, { now: RELOGIO, organizationId: org.organizationId })
    const antes = await org.supabase.from('automation_enrollments').select('status').eq('id', enrollmentId).single()
    expect(antes.data?.status).toBe('waiting')

    // Antes do vencimento: nada acontece.
    const semVencer = await processDueEnrollments(motor, { now: emMinutos(30), organizationId: org.organizationId })
    expect(semVencer.processed).toBe(0)

    // Depois do vencimento: retoma e conclui.
    const depois = await processDueEnrollments(motor, { now: emMinutos(90), organizationId: org.organizationId })
    expect(depois.processed).toBe(1)
    expect(depois.completed).toBe(1)
  })

  it('respeita o limite do lote', async () => {
    const cenario = await criarCenarioDeAutomacao()
    for (let i = 0; i < 3; i++) {
      const automationId = await cenario.criarAutomacao([
        { id: `s${i}`, order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: cenario.tagId } },
      ])
      await inscrever(cenario, automationId, cenario.dealsExtras[i])
    }
    const r = await processDueEnrollments(motor, {
      now: RELOGIO, batchLimit: 2, organizationId: cenario.organizationId,
    })
    expect(r.processed).toBe(2)
  })

  it('não reivindica inscrições de automação desativada', async () => {
    const cenario = await criarCenarioDeAutomacao()
    const automationId = await cenario.criarAutomacao([
      { id: 's1', order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: cenario.tagId } },
    ])
    const enrollmentId = await inscrever(cenario, automationId, cenario.dealId)
    await motor.from('automations').update({ is_active: false }).eq('id', automationId)

    // Sem o filtro por `is_active` no claim, esta inscrição voltaria a cada
    // minuto para sempre (o avanço devolve `waiting` sem mexer em `resume_at`)
    // e comeria o orçamento do lote.
    const r = await processDueEnrollments(motor, {
      now: RELOGIO, organizationId: cenario.organizationId,
    })
    expect(r.processed).toBe(0)

    const { data } = await cenario.supabase
      .from('automation_enrollments').select('status').eq('id', enrollmentId).single()
    expect(data?.status).toBe('active')
  })

  it('duas passadas concorrentes não processam a mesma inscrição duas vezes', async () => {
    const cenario = await criarCenarioDeAutomacao()
    const automationId = await cenario.criarAutomacao([
      { id: 's1', order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: cenario.tagId } },
    ])
    const enrollmentId = await inscrever(cenario, automationId, cenario.dealId)

    const agora = RELOGIO
    const [a, b] = await Promise.all([
      processDueEnrollments(motor, { now: agora, organizationId: cenario.organizationId }),
      processDueEnrollments(motor, { now: agora, organizationId: cenario.organizationId }),
    ])

    // O `pg_cron` dispara fire-and-forget, sem esperar a resposta anterior:
    // sem claim atômico as duas passadas rodariam os mesmos passos, e as ações
    // (criar tarefa, criar negócio, criar alerta) são inserts puros, sem
    // dedupe — o cliente veria tarefa e negócio duplicados na tela.
    expect(a.processed + b.processed).toBe(1)

    const { count } = await motor
      .from('automation_step_runs')
      .select('id', { count: 'exact', head: true })
      .eq('enrollment_id', enrollmentId)
    expect(count).toBe(1)
  })

  it('o claim é atômico: a segunda chamada seguida não devolve a mesma inscrição', async () => {
    // Complemento determinístico do teste de concorrência acima, que é real
    // mas probabilístico: se a primeira passada concluir a inscrição antes de
    // a segunda chegar ao claim, a segunda devolve 0 por já estar
    // `completed` — e passaria até com o `select` ingênuo. Aqui nada avança
    // entre as duas chamadas, então a única coisa que pode zerar a segunda é
    // o claim ter marcado o lease na primeira.
    const cenario = await criarCenarioDeAutomacao()
    const automationId = await cenario.criarAutomacao([
      { id: 's1', order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: cenario.tagId } },
    ])
    await inscrever(cenario, automationId, cenario.dealId)

    const argumentos = {
      p_limit: 10, p_now: RELOGIO, p_organization_id: cenario.organizationId,
    }
    const primeira = await motor.rpc('automation_claim_enrollments', argumentos)
    expect(primeira.error).toBeNull()
    expect(primeira.data).toHaveLength(1)
    expect(primeira.data![0].claimed_at).toBeTruthy()

    const segunda = await motor.rpc('automation_claim_enrollments', argumentos)
    expect(segunda.error).toBeNull()
    expect(segunda.data).toHaveLength(0)
  })

  it('respeita o deadline ABSOLUTO da rota, mesmo com orçamento próprio de sobra', async () => {
    // O `deadline` é o orçamento COMPARTILHADO pelas duas filas do tick
    // (jobs e inscrições), que rodam na mesma requisição de 60s. Sem ele,
    // cada fila conta o próprio tempo do zero, a soma passa do teto da
    // Vercel, a função morre no meio e as inscrições em voo ficam com o
    // lease carimbado por 15 minutos sem ninguém avançá-las.
    const cenario = await criarCenarioDeAutomacao()
    const automationId = await cenario.criarAutomacao([
      { id: 's1', order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: cenario.tagId } },
    ])
    const enrollmentId = await inscrever(cenario, automationId, cenario.dealId)

    // Orçamento próprio inteiro (45s), deadline já vencido: quem manda é o
    // mais apertado dos dois.
    const r = await processDueEnrollments(motor, {
      now: RELOGIO, organizationId: cenario.organizationId, deadline: Date.now() - 1,
    })
    expect(r.processed).toBe(0)

    const { data } = await motor
      .from('automation_enrollments').select('status, claimed_at').eq('id', enrollmentId).single()
    expect(data?.status).toBe('active')
    expect(data?.claimed_at).toBeNull()
  })

  it('interrompe o lote quando o orçamento de tempo acaba, sem perder nem repetir trabalho', async () => {
    const cenario = await criarCenarioDeAutomacao()
    const ids: string[] = []
    for (let i = 0; i < 3; i++) {
      const automationId = await cenario.criarAutomacao([
        { id: `s${i}`, order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: cenario.tagId } },
      ])
      ids.push(await inscrever(cenario, automationId, cenario.dealsExtras[i]))
    }

    // Orçamento zero é o único valor DETERMINÍSTICO: qualquer valor no meio
    // dependeria de a primeira inscrição demorar mais ou menos que ele. Com
    // zero, o laço para antes da primeira — que é o caminho onde as três
    // ficariam com o lease preso se a devolução não cobrisse as ainda não
    // iniciadas.
    const interrompido = await processDueEnrollments(motor, {
      now: RELOGIO, organizationId: cenario.organizationId, timeBudgetMs: 0,
    })
    expect(interrompido.processed).toBe(0)

    // Nenhuma pode ter ficado com o lease preso: sem isto elas esperariam os
    // 15 minutos do lease em vez do próximo tick, um minuto depois.
    const { data: apos } = await motor
      .from('automation_enrollments').select('id, claimed_at, status').in('id', ids)
    expect(apos).toHaveLength(3)
    for (const linha of apos!) {
      expect(linha.claimed_at).toBeNull()
      expect(linha.status).toBe('active')
    }

    // O trabalho sobrou inteiro para o tick seguinte.
    const seguinte = await processDueEnrollments(motor, {
      now: RELOGIO, organizationId: cenario.organizationId,
    })
    expect(seguinte.processed).toBe(3)
    expect(seguinte.completed).toBe(3)

    // E nada rodou duas vezes: um passo executado por inscrição.
    for (const id of ids) {
      const { count } = await motor
        .from('automation_step_runs').select('id', { count: 'exact', head: true }).eq('enrollment_id', id)
      expect(count).toBe(1)
    }
  })
})
