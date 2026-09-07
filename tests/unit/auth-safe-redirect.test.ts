import { describe, expect, it } from 'vitest'
import { safeRedirect } from '@/lib/auth/safe-redirect'

describe('safeRedirect', () => {
  it('mantém um caminho interno', () => {
    expect(safeRedirect('/invite/abc123')).toBe('/invite/abc123')
    expect(safeRedirect('/negocios?etapa=2')).toBe('/negocios?etapa=2')
  })

  it('volta para a raiz sem valor', () => {
    expect(safeRedirect(null)).toBe('/')
    expect(safeRedirect('')).toBe('/')
  })

  it.each([
    'https://evil.com',
    '//evil.com',
    '/\\evil.com',
    '/\t/evil.com',
    '/\n/evil.com',
    'javascript:alert(1)',
    'negocios',
  ])('recusa %j', (value) => {
    expect(safeRedirect(value)).toBe('/')
  })
})
