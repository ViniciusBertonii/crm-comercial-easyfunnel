import { describe, expect, it } from 'vitest'
import { describePasswordUpdateError, validatePassword } from '@/lib/auth/password'

describe('validatePassword', () => {
  it('aceita senha que atende a todas as regras', () => {
    expect(validatePassword('Senha!123')).toBeNull()
  })

  it('recusa senha curta antes de qualquer outra regra', () => {
    expect(validatePassword('Ab!1')).toContain('8 caracteres')
  })

  it.each([
    ['SENHA!1234', 'minúscula'],
    ['senha!1234', 'maiúscula'],
    ['SenhaSenha!', 'número'],
    ['SenhaSenha1', 'símbolo'],
  ])('recusa %s por falta de %s', (password, expected) => {
    expect(validatePassword(password)).toContain(expected)
  })
})

describe('describePasswordUpdateError', () => {
  it('devolve string vazia sem erro', () => {
    expect(describePasswordUpdateError(null)).toBe('')
  })

  it('traduz senha fraca pelo code', () => {
    expect(describePasswordUpdateError({ code: 'weak_password' })).toContain('regras')
  })

  it('traduz senha fraca pela mensagem em inglês quando não há code', () => {
    const message = 'Password should contain at least one character of each'
    expect(describePasswordUpdateError({ message })).toContain('regras')
  })

  it('reconhece senha vazada', () => {
    expect(describePasswordUpdateError({ message: 'This password has been found in a data breach' }))
      .toContain('vazamentos')
  })

  it('reconhece sessão expirada e manda pedir novo link', () => {
    expect(describePasswordUpdateError({ code: 'session_not_found' })).toContain('novo link')
  })

  it('cai numa mensagem genérica em português para erro desconhecido', () => {
    expect(describePasswordUpdateError({ code: 'algo_novo', message: 'boom' }))
      .toBe('Não foi possível salvar a senha. Tente novamente.')
  })
})
