import { describe, it, expect } from 'vitest'
import { isPublicPath } from '../../middleware'

describe('isPublicPath', () => {
  it('trata /login, /signup e /invite/* como públicas', () => {
    expect(isPublicPath('/login')).toBe(true)
    expect(isPublicPath('/signup')).toBe(true)
    expect(isPublicPath('/invite/abc-123')).toBe(true)
  })

  it('trata rotas do app como protegidas', () => {
    expect(isPublicPath('/')).toBe(false)
    expect(isPublicPath('/leads')).toBe(false)
  })
})
