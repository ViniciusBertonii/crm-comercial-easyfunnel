import { describe, expect, it } from 'vitest'
import { parseAuthHash } from '@/lib/auth/auth-hash'

describe('parseAuthHash', () => {
  it('extrai a sessão do fluxo implícito', () => {
    const result = parseAuthHash('#access_token=abc&refresh_token=def&type=invite&expires_in=3600')
    expect(result).toEqual({ kind: 'session', accessToken: 'abc', refreshToken: 'def', type: 'invite' })
  })

  it('funciona sem o "#" na frente', () => {
    expect(parseAuthHash('access_token=abc&refresh_token=def')).toMatchObject({ kind: 'session' })
  })

  it('não devolve sessão pela metade', () => {
    expect(parseAuthHash('#access_token=abc').kind).toBe('none')
  })

  it('reconhece link já consumido por scanner de e-mail', () => {
    const result = parseAuthHash('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid')
    expect(result).toEqual({
      kind: 'error',
      code: 'otp_expired',
      message: 'Este link expirou ou já foi usado. Peça um novo para quem te convidou.',
    })
  })

  it('trata erro sem error_code', () => {
    const result = parseAuthHash('#error=server_error')
    expect(result.kind).toBe('error')
  })

  it('devolve none para fragmento vazio', () => {
    expect(parseAuthHash('').kind).toBe('none')
    expect(parseAuthHash('#').kind).toBe('none')
  })

  it('ignora fragmento que não é de auth', () => {
    expect(parseAuthHash('#secao-de-ajuda').kind).toBe('none')
  })
})
