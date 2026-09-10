import { describe, it, expect, beforeAll } from 'vitest'
import { advanceEnrollmentWithClient, createEnrollmentWithClient } from '@/server/automation-enrollments'
import { criarCenarioDeAutomacao } from '../helpers/automation-scenario'
import { adminClient } from '../helpers/supabase'

// O motor roda com SERVICE ROLE em produção (as RPCs `automation_*` são
// `security definer` e negam execução ao papel autenticado), por isso o avanço
// é sempre chamado com `motor`. As asserções usam `org.supabase` (cliente do
// dono, sujeito a RLS) — é o que prova que o efeito é visível para a
// organização certa e só para ela.
const motor = adminClient()

describe('advanceEnrollmentWithClient', () => {
  let org: Awaited<ReturnType<typeof criarCenarioDeAutomacao>>
  beforeAll(async () => { org = await criarCenarioDeAutomacao() })

  it('executa a lista inteira e conclui quando não há espera', async () => {
    const automationId = await org.criarAutomacao([
      { id: 's1', order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: org.tagId } },
    ])
    const { enrollmentId } = await createEnrollmentWithClient(org.supabase, {
      organizationId: org.organizationId, automationId, recordType: 'deal', recordId: org.dealId,
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    })
    const r = await advanceEnrollmentWithClient(motor, enrollmentId!, { now: new Date().toISOString() })
    expect(r.status).toBe('completed')
    expect(r.stepsExecuted).toBe(1)

    const { data } = await org.supabase
      .from('automation_enrollments').select('status, finished_at').eq('id', enrollmentId!).single()
    expect(data?.status).toBe('completed')
    expect(data?.finished_at).toBeTruthy()
  })

  it('para na espera, grava resume_at e não executa o passo seguinte', async () => {
    const automationId = await org.criarAutomacao([
      { id: 'w1', order: 0, type: 'wait', name: 'Esperar', attributes: { mode: 'duration', value: 2, unit: 'hours' } },
      { id: 's2', order: 1, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: org.tagId } },
    ])
    const { enrollmentId } = await createEnrollmentWithClient(org.supabase, {
      organizationId: org.organizationId, automationId, recordType: 'deal', recordId: org.outroDealId,
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    })
    const r = await advanceEnrollmentWithClient(motor, enrollmentId!, { now: '2026-09-10T12:00:00.000Z' })
    expect(r.status).toBe('waiting')

    const { data } = await org.supabase
      .from('automation_enrollments').select('status, current_step_id, resume_at').eq('id', enrollmentId!).single()
    expect(data?.status).toBe('waiting')
    expect(data?.current_step_id).toBe('w1')
    expect(new Date(data!.resume_at!).toISOString()).toBe('2026-09-10T14:00:00.000Z')

    // O passo seguinte não pode ter rodado: a etiqueta ainda não está no negócio.
    const { data: etiquetas } = await org.supabase
      .from('deal_tags').select('tag_id').eq('deal_id', org.outroDealId).eq('tag_id', org.tagId)
    expect(etiquetas ?? []).toHaveLength(0)
  })

  it('registra o passo que falhou em failed_step_id', async () => {
    const automationId = await org.criarAutomacao([
      { id: 'ruim', order: 0, type: 'move_stage', name: 'Mover', attributes: { stageId: '00000000-0000-0000-0000-000000000000' } },
    ])
    const { enrollmentId } = await createEnrollmentWithClient(org.supabase, {
      organizationId: org.organizationId, automationId, recordType: 'deal', recordId: org.terceiroDealId,
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    })
    const r = await advanceEnrollmentWithClient(motor, enrollmentId!, { now: new Date().toISOString() })
    expect(r.status).toBe('failed')

    const { data } = await org.supabase
      .from('automation_enrollments').select('failed_step_id, last_error').eq('id', enrollmentId!).single()
    expect(data?.failed_step_id).toBe('ruim')
    expect(data?.last_error).toBeTruthy()
  })

  it('retoma depois da espera sem repetir a espera e conclui', async () => {
    const deal = org.dealsExtras[3]
    const automationId = await org.criarAutomacao([
      { id: 'e1', order: 0, type: 'wait', name: 'Esperar', attributes: { mode: 'duration', value: 1, unit: 'hours' } },
      { id: 'a1', order: 1, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: org.tagId } },
    ])
    const { enrollmentId } = await createEnrollmentWithClient(org.supabase, {
      organizationId: org.organizationId, automationId, recordType: 'deal', recordId: deal,
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    })

    const primeira = await advanceEnrollmentWithClient(motor, enrollmentId!, { now: '2026-09-10T12:00:00.000Z' })
    expect(primeira.status).toBe('waiting')
    expect(primeira.stepsExecuted).toBe(0)

    // Chamada antes de vencer a espera não pode andar nem recalcular a retomada.
    const cedoDemais = await advanceEnrollmentWithClient(motor, enrollmentId!, { now: '2026-09-10T12:30:00.000Z' })
    expect(cedoDemais.status).toBe('waiting')
    expect(cedoDemais.stepsExecuted).toBe(0)
    const { data: aindaEsperando } = await org.supabase
      .from('automation_enrollments').select('resume_at').eq('id', enrollmentId!).single()
    expect(new Date(aindaEsperando!.resume_at!).toISOString()).toBe('2026-09-10T13:00:00.000Z')

    const segunda = await advanceEnrollmentWithClient(motor, enrollmentId!, { now: '2026-09-10T13:00:01.000Z' })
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
    const { enrollmentId } = await createEnrollmentWithClient(org.supabase, {
      organizationId: org.organizationId, automationId, recordType: 'deal', recordId: deal,
      rootEventId: crypto.randomUUID(), depth: 0, triggerPayload: {},
    })

    const r = await advanceEnrollmentWithClient(motor, enrollmentId!, { now: new Date().toISOString() })
    expect(r.status).toBe('completed')
    // Uma ação dentro do caminho + a ação que vem depois do se/então: o cursor
    // desce no caminho e volta a subir para o irmão seguinte.
    expect(r.stepsExecuted).toBe(2)

    const { data: etiquetas } = await org.supabase
      .from('deal_tags').select('tag_id').eq('deal_id', deal).eq('tag_id', outraEtiqueta!.id)
    expect(etiquetas ?? []).toHaveLength(1)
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
        })
        .select('id').single()

      const r = await advanceEnrollmentWithClient(motor, inscricao!.id, { now: new Date().toISOString() })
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
        })
        .select('id').single()

      const r = await advanceEnrollmentWithClient(motor, inscricao!.id, { now: new Date().toISOString() })
      expect(r.status).toBe('failed')
      expect(r.stepsExecuted).toBe(0)

      const { data } = await admin
        .from('automation_enrollments').select('last_error').eq('id', inscricao!.id).single()
      expect(data?.last_error).toContain('organização')

      const { data: etiquetas } = await admin
        .from('deal_tags').select('tag_id').eq('deal_id', outra.dealId).eq('tag_id', org.tagId)
      expect(etiquetas ?? []).toHaveLength(0)
    })
  })
})
