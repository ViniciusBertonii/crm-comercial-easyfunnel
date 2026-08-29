// tests/unit/design-tokens.test.ts
import { describe, it, expect } from 'vitest'
import tailwindConfig from '../../tailwind.config'

describe('design tokens', () => {
  it('expõe as escalas de cor accent, gray e semânticas', () => {
    const colors = tailwindConfig.theme?.extend?.colors as Record<string, unknown>
    expect(colors).toHaveProperty('accent')
    expect(colors).toHaveProperty('gray')
    expect(colors).toHaveProperty('success')
    expect(colors).toHaveProperty('danger')
    expect(colors).toHaveProperty('warning')
  })

  it('expõe Manrope e JetBrains Mono como fontes', () => {
    const fontFamily = tailwindConfig.theme?.extend?.fontFamily as Record<string, string[]>
    expect(fontFamily.sans[0]).toBe('Manrope')
    expect(fontFamily.mono[0]).toBe('JetBrains Mono')
  })
})
