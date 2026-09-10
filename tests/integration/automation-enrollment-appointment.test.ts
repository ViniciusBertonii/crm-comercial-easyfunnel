import { describe, it, expect, beforeAll } from 'vitest'
import { advanceEnrollmentWithClient } from '@/server/automation-enrollments'
import { criarCenarioDeAutomacao } from '../helpers/automation-scenario'
import { adminClient } from '../helpers/supabase'

// Espera no modo `appointment` contra o compromisso REAL do banco.
//
// Por que este arquivo existe: `calendar_events.starts_at` é `timestamp` SEM
// fuso (hora de parede de São Paulo, materializada pela trigger
// `sync_task_calendar_event` a partir de `due_date + due_time`), enquanto o
// `now` do motor é ISO em UTC. Comparar os dois direto faz o Postgres
// descartar o `Z` em silêncio, e a espera "1h antes da reunião" passa a
// enxergar o compromisso como passado — a inscrição SAI da automação marcada
// como concluída, justamente nas horas anteriores ao compromisso, que é onde
// o caso de uso mora. Os unitários de `resolveWaitUntil` não pegavam isso
// porque alimentavam `appointmentStartsAt` com strings terminadas em `Z`,
// formato que a consulta real nunca devolve.
//
// Este arquivo deve rodar com `TZ_OVERRIDE` apontando para um fuso que não é
// UTC nem São Paulo (ver `vitest.setup.ts`): um erro de conversão precisa
// falhar, não passar por coincidência do fuso da máquina.
const motor = adminClient()

// Relógio deste arquivo: 08:00 em São Paulo (UTC-3) do dia da reunião.
const AGORA = '2027-06-10T11:00:00.000Z'

describe('espera no modo appointment (compromisso real do banco)', () => {
  let cenario: Awaited<ReturnType<typeof criarCenarioDeAutomacao>>

  beforeAll(async () => {
    cenario = await criarCenarioDeAutomacao()
  })

  // Datas em 2027 e `resume_at` no futuro (gravado JÁ na criação, numa única
  // operação, para não deixar janela) pelo mesmo motivo de
  // `automation-tick-enrollments.test.ts`: `automations-tick-route.test.ts`
  // roda em paralelo e dispara um tick GLOBAL no relógio real, que
  // reivindicaria as inscrições daqui no meio das asserções.
  async function inscrever(automationId: string, dealId: string): Promise<string> {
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
        resume_at: AGORA,
      })
      .select('id')
      .single()
    if (error) throw error
    return data.id
  }

  async function criarCompromisso(dealId: string, dueDate: string, dueTime: string) {
    const { data, error } = await motor
      .from('tasks')
      .insert({
        organization_id: cenario.organizationId,
        title: 'Reunião com o cliente',
        type: 'meeting',
        deal_id: dealId,
        due_date: dueDate,
        due_time: dueTime,
      })
      .select('id')
      .single()
    if (error) throw error
    // A trigger materializa o `calendar_event`; conferimos que ele existe
    // antes de asseverar sobre a espera, para não confundir "trigger não
    // rodou" com "a espera errou".
    const { data: evento } = await motor
      .from('calendar_events')
      .select('starts_at')
      .eq('organization_id', cenario.organizationId)
      .eq('task_id', data!.id)
      .single()
    expect(evento?.starts_at).toBeTruthy()
    return evento!.starts_at
  }

  it('agenda a retomada 1h antes da reunião quando o tick roda 2h antes dela', async () => {
    const dealId = await cenario.criarNegocio('Negócio com reunião')
    await criarCompromisso(dealId, '2027-06-10', '10:00:00')

    const automationId = await cenario.criarAutomacao([
      {
        id: 'w1', order: 0, type: 'wait', name: 'Esperar até 1h antes da reunião',
        attributes: { mode: 'appointment', offsetDirection: 'before', offsetValue: 1, offsetUnit: 'hours' },
      },
      { id: 's2', order: 1, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: cenario.tagId } },
    ])
    const enrollmentId = await inscrever(automationId, dealId)

    // 08:00 em São Paulo (UTC-3) = 11:00Z. É exatamente a janela cega do bug:
    // o compromisso (10:00 de parede) fica "antes" de 11:00 naive e some.
    const r = await advanceEnrollmentWithClient(motor, enrollmentId, { now: AGORA })
    expect(r.status).toBe('waiting')

    const { data: inscricao } = await motor
      .from('automation_enrollments')
      .select('status, resume_at, wait_kind')
      .eq('id', enrollmentId)
      .single()
    expect(inscricao?.status).toBe('waiting')
    expect(inscricao?.wait_kind).toBe('time')
    // 1h antes de 10:00 de parede em São Paulo = 09:00 SP = 12:00Z.
    expect(new Date(inscricao!.resume_at!).toISOString()).toBe('2027-06-10T12:00:00.000Z')
  })

  it('só considera compromissos ainda por vir (o de ontem não conta)', async () => {
    const dealId = await cenario.criarNegocio('Negócio com reunião passada e futura')
    await criarCompromisso(dealId, '2027-06-09', '10:00:00')
    const { data: tarefaFutura } = await motor
      .from('tasks')
      .insert({
        organization_id: cenario.organizationId, title: 'Reunião de amanhã', type: 'meeting',
        deal_id: dealId, due_date: '2027-06-11', due_time: '15:00:00',
      })
      .select('id')
      .single()
    expect(tarefaFutura).toBeTruthy()

    const automationId = await cenario.criarAutomacao([
      {
        id: 'w1', order: 0, type: 'wait', name: 'Esperar até a reunião',
        attributes: { mode: 'appointment', offsetDirection: 'at', offsetValue: 0, offsetUnit: 'minutes' },
      },
    ])
    const enrollmentId = await inscrever(automationId, dealId)

    const r = await advanceEnrollmentWithClient(motor, enrollmentId, { now: AGORA })
    expect(r.status).toBe('waiting')
    const { data: inscricao } = await motor
      .from('automation_enrollments').select('resume_at').eq('id', enrollmentId).single()
    // 15:00 de parede em São Paulo no dia 11 = 18:00Z.
    expect(new Date(inscricao!.resume_at!).toISOString()).toBe('2027-06-11T18:00:00.000Z')
  })

  it('sai da automação quando o registro não tem nenhum compromisso futuro', async () => {
    const dealId = await cenario.criarNegocio('Negócio sem reunião')
    const automationId = await cenario.criarAutomacao([
      {
        id: 'w1', order: 0, type: 'wait', name: 'Esperar até a reunião',
        attributes: { mode: 'appointment', offsetDirection: 'before', offsetValue: 1, offsetUnit: 'hours' },
      },
    ])
    const enrollmentId = await inscrever(automationId, dealId)
    const r = await advanceEnrollmentWithClient(motor, enrollmentId, { now: AGORA })
    expect(r.status).toBe('completed')
  })
})
