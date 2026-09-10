import { describe, it, expect, beforeAll } from 'vitest'
import { processDueEnrollments } from '@/server/automation-engine'
import { createEnrollmentWithClient } from '@/server/automation-enrollments'
import { criarCenarioDeAutomacao } from '../helpers/automation-scenario'
import { adminClient } from '../helpers/supabase'

// O tick roda com SERVICE ROLE em produção: a RPC de claim é `security
// definer` e nega execução ao papel autenticado, exatamente como as demais
// `automation_*`. As asserções usam `org.supabase` (cliente do dono, sujeito a
// RLS) sempre que o ponto é provar o efeito visível para a organização.
const motor = adminClient()

describe('processDueEnrollments', () => {
  let org: Awaited<ReturnType<typeof criarCenarioDeAutomacao>>
  beforeAll(async () => { org = await criarCenarioDeAutomacao() })

  it('retoma apenas as inscrições cujo resume_at já venceu', async () => {
    const automationId = await org.criarAutomacao([
      { id: 'w1', order: 0, type: 'wait', name: 'Esperar', attributes: { mode: 'duration', value: 1, unit: 'hours' } },
      { id: 's2', order: 1, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: org.tagId } },
    ])
    const { enrollmentId } = await createEnrollmentWithClient(org.supabase, {
      organizationId: org.organizationId, automationId, recordType: 'deal', recordId: org.dealId,
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    })

    // Primeira passada: para na espera.
    await processDueEnrollments(motor, { now: '2026-09-10T12:00:00.000Z', organizationId: org.organizationId })
    const antes = await org.supabase.from('automation_enrollments').select('status').eq('id', enrollmentId!).single()
    expect(antes.data?.status).toBe('waiting')

    // Antes do vencimento: nada acontece.
    const semVencer = await processDueEnrollments(motor, { now: '2026-09-10T12:30:00.000Z', organizationId: org.organizationId })
    expect(semVencer.processed).toBe(0)

    // Depois do vencimento: retoma e conclui.
    const depois = await processDueEnrollments(motor, { now: '2026-09-10T13:30:00.000Z', organizationId: org.organizationId })
    expect(depois.processed).toBe(1)
    expect(depois.completed).toBe(1)
  })

  it('respeita o limite do lote', async () => {
    const cenario = await criarCenarioDeAutomacao()
    for (let i = 0; i < 3; i++) {
      const automationId = await cenario.criarAutomacao([
        { id: `s${i}`, order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: cenario.tagId } },
      ])
      await createEnrollmentWithClient(cenario.supabase, {
        organizationId: cenario.organizationId, automationId, recordType: 'deal', recordId: cenario.dealsExtras[i],
        rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
      })
    }
    const r = await processDueEnrollments(motor, {
      now: new Date().toISOString(), batchLimit: 2, organizationId: cenario.organizationId,
    })
    expect(r.processed).toBe(2)
  })

  it('não reivindica inscrições de automação desativada', async () => {
    const cenario = await criarCenarioDeAutomacao()
    const automationId = await cenario.criarAutomacao([
      { id: 's1', order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: cenario.tagId } },
    ])
    const { enrollmentId } = await createEnrollmentWithClient(cenario.supabase, {
      organizationId: cenario.organizationId, automationId, recordType: 'deal', recordId: cenario.dealId,
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    })
    await motor.from('automations').update({ is_active: false }).eq('id', automationId)

    // Sem o filtro por `is_active` no claim, esta inscrição voltaria a cada
    // minuto para sempre (o avanço devolve `waiting` sem mexer em `resume_at`)
    // e comeria o orçamento do lote.
    const r = await processDueEnrollments(motor, {
      now: new Date().toISOString(), organizationId: cenario.organizationId,
    })
    expect(r.processed).toBe(0)

    const { data } = await cenario.supabase
      .from('automation_enrollments').select('status').eq('id', enrollmentId!).single()
    expect(data?.status).toBe('active')
  })

  it('duas passadas concorrentes não processam a mesma inscrição duas vezes', async () => {
    const cenario = await criarCenarioDeAutomacao()
    const automationId = await cenario.criarAutomacao([
      { id: 's1', order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: cenario.tagId } },
    ])
    const { enrollmentId } = await createEnrollmentWithClient(cenario.supabase, {
      organizationId: cenario.organizationId, automationId, recordType: 'deal', recordId: cenario.dealId,
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    })

    const agora = new Date().toISOString()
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
      .eq('enrollment_id', enrollmentId!)
    expect(count).toBe(1)
  })
})
