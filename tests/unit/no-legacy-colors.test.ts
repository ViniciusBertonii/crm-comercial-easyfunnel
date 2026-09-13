import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { LEGACY_COLOR_PATTERN } from '../../scripts/color-classes/map'

const SRC = path.resolve(__dirname, '../../src')

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) return files(full)
    return /\.(ts|tsx)$/.test(name) ? [full] : []
  })
}

describe('trava de cores (Fase V)', () => {
  it('nenhum arquivo de src/ usa classe da paleta antiga', () => {
    const offenders: string[] = []
    for (const file of files(SRC)) {
      const lines = readFileSync(file, 'utf8').split('\n')
      lines.forEach((line, i) => {
        LEGACY_COLOR_PATTERN.lastIndex = 0
        for (const match of line.matchAll(LEGACY_COLOR_PATTERN)) {
          // `accent`/`accent-foreground` dos primitivos shadcn são variáveis semânticas, não a paleta
          if (file.includes(`${path.sep}components${path.sep}ui${path.sep}`) && /(^|:)(bg|text)-accent(-foreground)?$/.test(match[0])) continue
          offenders.push(`${path.relative(SRC, file)}:${i + 1} ${match[0]}`)
        }
      })
    }
    expect(offenders).toEqual([])
  })

  it('nenhum arquivo de src/ usa hex de cor fora de dados de seed', () => {
    // chart.tsx (shadcn): os hex são SELETORES de atributo (`[stroke='#ccc']`, `[stroke='#fff']`)
    // que acham as cores padrão que o Recharts injeta no SVG e as trocam por tokens — não pintam nada.
    const allowed = [`${path.sep}components${path.sep}ui${path.sep}chart.tsx`]
    const offenders = files(SRC)
      .filter((file) => !file.endsWith(`${path.sep}server${path.sep}seed.ts`) && !file.includes(`${path.sep}lib${path.sep}theme${path.sep}`))
      .filter((file) => !allowed.some((suffix) => file.endsWith(suffix)))
      .flatMap((file) => readFileSync(file, 'utf8').split('\n').map((line, i) => [file, i + 1, line] as const))
      .filter(([, , line]) => /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/.test(line))
      .map(([file, n]) => `${path.relative(SRC, file)}:${n}`)
    expect(offenders).toEqual([])
  })

  it('nenhum arquivo de src/ usa função de cor (rgb/hsl/oklch) fora dos primitivos e do tema', () => {
    const offenders = files(SRC)
      .filter((file) => !file.includes(`${path.sep}components${path.sep}ui${path.sep}`) && !file.includes(`${path.sep}lib${path.sep}theme${path.sep}`))
      .flatMap((file) => readFileSync(file, 'utf8').split('\n').map((line, i) => [file, i + 1, line] as const))
      .filter(([, , line]) => /\b(?:rgba?|hsla?|oklch)\(/.test(line))
      .map(([file, n]) => `${path.relative(SRC, file)}:${n}`)
    expect(offenders).toEqual([])
  })

  it('nenhum arquivo de src/ usa `ok` como cor de texto (regra: nunca texto sobre/como ok)', () => {
    const offenders: string[] = []
    for (const file of files(SRC)) {
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        for (const match of line.matchAll(/(?<![\w-])(?:[a-z-]+:)*!?text-ok(?:\/\d{1,3})?(?![\w-])/g)) {
          offenders.push(`${path.relative(SRC, file)}:${i + 1} ${match[0]}`)
        }
      })
    }
    expect(offenders).toEqual([])
  })
})
