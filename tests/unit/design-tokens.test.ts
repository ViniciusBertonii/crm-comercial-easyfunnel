// tests/unit/design-tokens.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import tailwindConfig from '../../tailwind.config'
import { TOKEN_NAMES } from '@/lib/theme/tokens'

describe('design tokens', () => {
  it('expõe todos os tokens semânticos como cor utilitária do Tailwind', () => {
    const css = readFileSync(path.resolve(__dirname, '../../src/app/globals.css'), 'utf8')
    for (const name of TOKEN_NAMES) {
      expect(css, `--color-${name}`).toContain(`--color-${name}: var(--${name});`)
    }
  })

  it('não expõe mais as escalas de cor antigas', () => {
    const colors = tailwindConfig.theme?.extend?.colors as Record<string, unknown> | undefined
    expect(colors).toBeUndefined()
  })

  it('expõe Manrope e JetBrains Mono como fontes', () => {
    const fontFamily = tailwindConfig.theme?.extend?.fontFamily as Record<string, string[]>
    expect(fontFamily.sans[0]).toBe('Manrope')
    expect(fontFamily.mono[0]).toBe('JetBrains Mono')
  })
})
