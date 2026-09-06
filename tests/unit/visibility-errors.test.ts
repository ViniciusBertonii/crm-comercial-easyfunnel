import { describe, it, expect } from 'vitest'
import type { PostgrestError } from '@supabase/supabase-js'
import { throwUpdateError, REASSIGN_OUT_OF_SCOPE_MESSAGE } from '@/server/visibility-errors'

const err = (code: string): PostgrestError =>
  ({ code, message: 'x', details: '', hint: '', name: 'PostgrestError' }) as PostgrestError

describe('throwUpdateError', () => {
  it('traduz violação de RLS (42501) para a mensagem de reatribuição', () => {
    expect(() => throwUpdateError(err('42501'), 'fallback')).toThrow(REASSIGN_OUT_OF_SCOPE_MESSAGE)
  })

  it('usa o fallback para qualquer outro código', () => {
    expect(() => throwUpdateError(err('23505'), 'Não foi possível atualizar o negócio.')).toThrow(
      'Não foi possível atualizar o negócio.'
    )
  })

  it('a mensagem é em português e não vaza jargão do Postgres', () => {
    expect(REASSIGN_OUT_OF_SCOPE_MESSAGE).toMatch(/transferir/i)
    expect(REASSIGN_OUT_OF_SCOPE_MESSAGE).not.toMatch(/row-level|policy|42501/i)
  })

  it('não menciona "equipe" — enganoso para escopo own, onde não há equipe alguma', () => {
    expect(REASSIGN_OUT_OF_SCOPE_MESSAGE).not.toMatch(/equipe/i)
  })
})
