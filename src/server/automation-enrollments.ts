import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type CreateEnrollmentParams = {
  organizationId: string
  automationId: string
  recordType: Database['public']['Enums']['custom_field_entity']
  recordId: string
  rootEventId: string
  depth: number
  triggerPayload: Record<string, unknown>
}

/**
 * Cria a inscrição de um registro numa automação (o estado próprio que a
 * Fase 9.1 dá à execução: em vez de rodar o fluxo inteiro de uma vez, o motor
 * cria uma inscrição por registro e ela sabe em que passo está e quando deve
 * ser retomada).
 *
 * Roda com service role (RLS ignorado) — por isso `organizationId` é
 * filtrado explicitamente em toda consulta do motor, nunca só confiado ao
 * parâmetro recebido.
 */
export async function createEnrollmentWithClient(
  supabase: SupabaseClient<Database>,
  params: CreateEnrollmentParams,
): Promise<{ created: boolean; enrollmentId: string | null; reason?: string }> {
  const { data, error } = await supabase
    .from('automation_enrollments')
    .insert({
      organization_id: params.organizationId,
      automation_id: params.automationId,
      record_type: params.recordType,
      record_id: params.recordId,
      root_event_id: params.rootEventId,
      depth: params.depth,
      trigger_payload: params.triggerPayload as never,
      status: 'active',
    })
    .select('id')
    .single()

  if (error) {
    // 23505 = violação do índice único parcial de inscrição ativa. Não é falha:
    // é a regra `max_active_per_record` funcionando, e ela mora no banco porque
    // dois ticks concorrentes passariam por uma checagem feita em código.
    if (error.code === '23505') {
      return { created: false, enrollmentId: null, reason: 'Registro já está inscrito nesta automação.' }
    }
    return { created: false, enrollmentId: null, reason: error.message }
  }
  return { created: true, enrollmentId: data.id }
}
