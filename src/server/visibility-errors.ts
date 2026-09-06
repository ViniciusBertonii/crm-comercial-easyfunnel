import type { PostgrestError } from '@supabase/supabase-js'

/** SQLSTATE do Postgres para violação de policy de RLS (insufficient_privilege). */
const RLS_VIOLATION = '42501'

export const REASSIGN_OUT_OF_SCOPE_MESSAGE =
  'Você não pode transferir este registro para um responsável fora da sua área de visibilidade.'

/**
 * Traduz o erro de um update para português. A violação de WITH CHECK só acontece quando o
 * `owner_id` novo cai fora da visibilidade do chamador (Fase 8.4) — qualquer outro erro segue
 * usando a mensagem específica da entidade.
 */
export function throwUpdateError(error: PostgrestError, fallback: string): never {
  if (error.code === RLS_VIOLATION) throw new Error(REASSIGN_OUT_OF_SCOPE_MESSAGE)
  throw new Error(fallback)
}
