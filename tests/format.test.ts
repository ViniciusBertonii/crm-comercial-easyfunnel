import { describe, expect, it } from 'vitest'
import { formatBRL, formatCompactBRL, formatPercent, formatDays, initialsOf } from '@/lib/format'

describe('formatBRL', () => {
  it('formata em reais com duas casas', () => {
    expect(formatBRL(1234.5)).toBe('R$ 1.234,50')
  })
  it('trata nulo como vazio', () => {
    expect(formatBRL(null)).toBe('')
  })
  it('formata negativo com sinal antes do R$', () => {
    expect(formatBRL(-1234.5)).toBe('-R$ 1.234,50')
  })
})

describe('formatCompactBRL', () => {
  it('encurta milhares e milhões sem casas sobrando', () => {
    expect(formatCompactBRL(0)).toBe('R$ 0')
    expect(formatCompactBRL(950)).toBe('R$ 950')
    expect(formatCompactBRL(114500)).toBe('R$ 114,5 mil')
    expect(formatCompactBRL(9000)).toBe('R$ 9 mil')
    expect(formatCompactBRL(2400000)).toBe('R$ 2,4 mi')
  })
  it('trata nulo como vazio', () => {
    expect(formatCompactBRL(null)).toBe('')
  })
  it('arredonda para unidade seguinte na fronteira (999.950)', () => {
    expect(formatCompactBRL(999950)).toBe('R$ 1 mi')
    expect(formatCompactBRL(999949)).toBe('R$ 999,9 mil')
  })
  it('formata negativo com sinal antes do R$', () => {
    expect(formatCompactBRL(-114500)).toBe('-R$ 114,5 mil')
  })
})

describe('formatPercent', () => {
  it('mostra travessão quando não há número', () => {
    expect(formatPercent(null)).toBe('—')
  })
  it('corta a casa decimal inútil', () => {
    expect(formatPercent(30)).toBe('30%')
    expect(formatPercent(30.5)).toBe('30,5%')
  })
})

describe('formatDays', () => {
  it('escreve os dias por extenso, no singular e no plural', () => {
    expect(formatDays(0)).toBe('hoje')
    expect(formatDays(1)).toBe('1 dia')
    expect(formatDays(12)).toBe('12 dias')
  })
  it('mostra travessão sem número', () => {
    expect(formatDays(null)).toBe('—')
  })
})

describe('initialsOf', () => {
  it('usa a primeira e a última palavra do nome', () => {
    expect(initialsOf('Joana Dias Ribeiro')).toBe('JR')
    expect(initialsOf('Rui')).toBe('R')
  })
  it('devolve vazio sem nome', () => {
    expect(initialsOf(null)).toBe('')
    expect(initialsOf('   ')).toBe('')
  })
})
