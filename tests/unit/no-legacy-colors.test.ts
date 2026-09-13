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
    const offenders = files(SRC)
      .filter((file) => !file.endsWith(`${path.sep}server${path.sep}seed.ts`) && !file.includes(`${path.sep}lib${path.sep}theme${path.sep}`))
      .flatMap((file) => readFileSync(file, 'utf8').split('\n').map((line, i) => [file, i + 1, line] as const))
      .filter(([, , line]) => /#[0-9a-fA-F]{6}\b/.test(line))
      .map(([file, n]) => `${path.relative(SRC, file)}:${n}`)
    expect(offenders).toEqual([])
  })
})
