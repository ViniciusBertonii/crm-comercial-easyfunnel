import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { THEMES, TOKEN_NAMES, TOKENS } from '@/lib/theme/tokens'
import { contrastRatio } from '@/lib/theme/contrast'
import { parseTheme, isTheme } from '@/lib/theme/theme'

const css = readFileSync(path.resolve(__dirname, '../../src/app/globals.css'), 'utf8')

function cssBlock(selector: string): string {
  const start = css.indexOf(selector)
  if (start === -1) throw new Error(`bloco ${selector} não encontrado no globals.css`)
  const open = css.indexOf('{', start)
  const close = css.indexOf('}', open)
  return css.slice(open + 1, close)
}

function cssValue(block: string, token: string): string | null {
  const match = block.match(new RegExp(`--${token}:\\s*(#[0-9a-fA-F]{6})\\s*;`))
  return match ? match[1].toLowerCase() : null
}

describe('contrastRatio', () => {
  it('bate com os valores de referência do WCAG', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1)
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5)
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 2)
  })
})

describe('tokens de tema', () => {
  it('cada tema define todos os tokens com hex de 6 dígitos', () => {
    for (const theme of THEMES) {
      for (const name of TOKEN_NAMES) {
        expect(TOKENS[theme][name], `${theme}.${name}`).toMatch(/^#[0-9a-f]{6}$/)
      }
    }
  })

  it('o globals.css tem exatamente os mesmos valores do tokens.ts nos dois temas', () => {
    const blocks = { dark: cssBlock(':root[data-theme="dark"]'), light: cssBlock(':root[data-theme="light"]') }
    for (const theme of THEMES) {
      for (const name of TOKEN_NAMES) {
        expect(cssValue(blocks[theme], name), `--${name} em ${theme}`).toBe(TOKENS[theme][name])
      }
    }
  })

  it('o escuro é o padrão quando não há data-theme', () => {
    expect(css).toMatch(/:root,\s*:root\[data-theme="dark"\]\s*\{/)
  })

  describe.each(THEMES)('contraste no tema %s', (theme) => {
    const t = TOKENS[theme]
    const TEXTOS = ['texto-forte', 'texto', 'texto-suave', 'aviso', 'alerta'] as const
    const FUNDOS = ['fundo', 'navegacao', 'superficie', 'superficie-2'] as const

    it.each(TEXTOS.flatMap((texto) => FUNDOS.map((fundo) => [texto, fundo] as const)))(
      '%s sobre %s passa 4,5:1', (texto, fundo) => {
        expect(contrastRatio(t[texto], t[fundo])).toBeGreaterThanOrEqual(4.5)
      })

    it.each(['texto-forte', 'texto'] as const)('%s sobre foco passa 4,5:1', (texto) => {
      expect(contrastRatio(t[texto], t.foco)).toBeGreaterThanOrEqual(4.5)
    })

    it('destaque como texto sobre fundo e superficie passa 4,5:1', () => {
      expect(contrastRatio(t.destaque, t.fundo)).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(t.destaque, t.superficie)).toBeGreaterThanOrEqual(4.5)
    })

    it('sobre-destaque passa 4,5:1 sobre destaque e sobre alerta', () => {
      expect(contrastRatio(t['sobre-destaque'], t.destaque)).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(t['sobre-destaque'], t.alerta)).toBeGreaterThanOrEqual(4.5)
    })

    it.each(['grafico-1', 'grafico-2', 'grafico-3', 'grafico-4', 'grafico-5'] as const)(
      '%s passa 3:1 sobre fundo e superficie', (g) => {
        expect(contrastRatio(t[g], t.fundo)).toBeGreaterThanOrEqual(3)
        expect(contrastRatio(t[g], t.superficie)).toBeGreaterThanOrEqual(3)
      })
  })
})

describe('parseTheme', () => {
  it('aceita dark e light e cai no escuro para qualquer outra coisa', () => {
    expect(parseTheme('light')).toBe('light')
    expect(parseTheme('dark')).toBe('dark')
    expect(parseTheme(undefined)).toBe('dark')
    expect(parseTheme('LIGHT')).toBe('dark')
    expect(parseTheme('')).toBe('dark')
    expect(isTheme('light')).toBe(true)
    expect(isTheme(3)).toBe(false)
  })
})
