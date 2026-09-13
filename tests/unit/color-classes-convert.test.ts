import { describe, it, expect } from 'vitest'
import { convertSource } from '../../scripts/color-classes/convert'
import { CLASS_MAP, LEGACY_COLOR_PATTERN } from '../../scripts/color-classes/map'

describe('convertSource', () => {
  it('troca classes simples e com variantes, preservando o resto', () => {
    const src = `<div className="flex border-b border-gray-200 text-gray-500 hover:bg-gray-50 md:p-4" />`
    const { output, replaced, unresolved } = convertSource(src)
    expect(output).toBe(`<div className="flex border-b border-linha text-texto-suave hover:bg-superficie-2 md:p-4" />`)
    expect(replaced).toBe(3)
    expect(unresolved).toEqual([])
  })

  it('converte dentro de template literal e de ternário', () => {
    const src = "className={`px-2 ${active ? 'bg-accent text-white' : 'text-gray-600 hover:bg-gray-100'}`}"
    expect(convertSource(src).output).toBe(
      "className={`px-2 ${active ? 'bg-destaque text-sobre-destaque' : 'text-texto-suave hover:bg-superficie-2'}`}",
    )
  })

  it('text-white vira sobre-destaque quando a mesma linha tem fundo de ação', () => {
    expect(convertSource(`"bg-danger-600 text-white"`).output).toBe(`"bg-alerta text-sobre-destaque"`)
    expect(convertSource(`"bg-gray-900 text-white"`).output).toBe(`"bg-destaque text-sobre-destaque"`)
  })

  it('preserva o modificador important (!)', () => {
    expect(convertSource(`className="!bg-gray-400"`).output).toBe(`className="!bg-texto-apagado"`)
  })

  it('text-white sem fundo de ação na mesma linha não é adivinhado', () => {
    const { output, unresolved } = convertSource(`const a = 1\n<span className="rounded px-1 text-white" />`)
    expect(output).toContain('text-white')
    expect(unresolved).toEqual([{ line: 2, className: 'text-white' }])
  })

  it('não mexe em palavra que só se parece com classe', () => {
    const src = `const note = "texto sobre gray-200 e border"; const x = 'bg-transparent border-transparent'`
    expect(convertSource(src).output).toBe(src)
  })

  it('mantém modificador de opacidade', () => {
    expect(convertSource(`"bg-gray-50/50"`).output).toBe(`"bg-superficie-2/50"`)
  })

  it('troca rounded-full por rounded-sm', () => {
    expect(convertSource(`"h-2 rounded-full bg-gray-100"`).output).toBe(`"h-2 rounded-sm bg-superficie-2"`)
  })

  it('classe de cor antiga fora da tabela vira pendência', () => {
    const { unresolved } = convertSource(`"text-gray-950"`)
    expect(unresolved).toEqual([{ line: 1, className: 'text-gray-950' }])
  })

  it('bg-emerald-500 não resolve text-white (regra: nunca texto sobre ok)', () => {
    const { output, unresolved } = convertSource(`"bg-emerald-500 text-white"`)
    expect(output).toBe(`"bg-ok text-white"`)
    expect(unresolved).toEqual([{ line: 1, className: 'text-white' }])
  })

  it('reconhece classes de cor fora da tabela/escala do projeto como pendência', () => {
    const { unresolved } = convertSource(`"text-purple-600 bg-rose-50 border-sky-200"`)
    expect(unresolved).toHaveLength(3)
  })

  it('toda chave da tabela é reconhecida como classe antiga e todo valor não é', () => {
    for (const [from, to] of Object.entries(CLASS_MAP)) {
      if (from === 'rounded-full') continue
      expect(LEGACY_COLOR_PATTERN.test(from), from).toBe(true)
      LEGACY_COLOR_PATTERN.lastIndex = 0
      expect(LEGACY_COLOR_PATTERN.test(to), to).toBe(false)
      LEGACY_COLOR_PATTERN.lastIndex = 0
    }
  })

  it('trava cobre caret, decoration, ring-offset e accent-color sem pegar o accent semântico do shadcn', () => {
    const hit = (value: string) => { LEGACY_COLOR_PATTERN.lastIndex = 0; const r = LEGACY_COLOR_PATTERN.test(value); LEGACY_COLOR_PATTERN.lastIndex = 0; return r }
    for (const legacy of ['caret-gray-500', 'decoration-blue-600', 'ring-offset-white', 'accent-gray-500', 'hover:accent-emerald-600/50']) {
      expect(hit(legacy), legacy).toBe(true)
    }
    for (const allowed of ['accent-destaque', 'caret-destaque', 'ring-offset-fundo', 'decoration-destaque']) {
      expect(hit(allowed), allowed).toBe(false)
    }
    // `bg-accent`/`text-accent-foreground` continuam casando só pelo prefixo bg/text (a exceção
    // de components/ui no teste da trava cuida deles); o prefixo `accent-` não duplica o match.
    LEGACY_COLOR_PATTERN.lastIndex = 0
    expect('bg-accent text-accent-foreground'.match(LEGACY_COLOR_PATTERN)).toEqual(['bg-accent', 'text-accent-foreground'])
  })

  it('text-emerald/success viram texto legível, nunca text-ok', () => {
    expect(convertSource(`"text-emerald-600"`).output).toBe(`"text-texto-forte"`)
    expect(convertSource(`"text-success-600"`).output).toBe(`"text-texto-forte"`)
  })
})
