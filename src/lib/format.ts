/** Formatação dos números da interface, em pt-BR. */

export function formatBRL(value: number | null): string {
  if (value === null) return ''
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** Forma curta para indicadores e cabeçalhos de etapa: `R$ 114,5 mil`, `R$ 2,4 mi`. */
export function formatCompactBRL(value: number | null): string {
  if (value === null) return ''
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  const short = (n: number, suffix: string) => {
    const rounded = Math.round(n * 10) / 10
    const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',')
    return `R$ ${sign}${text} ${suffix}`
  }
  if (abs >= 1_000_000) return short(abs / 1_000_000, 'mi')
  if (abs >= 1_000) return short(abs / 1_000, 'mil')
  return `R$ ${sign}${Math.round(abs)}`
}

/** `null` vira travessão: sem histórico não é 0%. */
export function formatPercent(value: number | null): string {
  if (value === null) return '—'
  const rounded = Math.round(value * 10) / 10
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',')
  return `${text}%`
}

export function formatDays(days: number | null): string {
  if (days === null) return '—'
  if (days === 0) return 'hoje'
  return `${days} ${days === 1 ? 'dia' : 'dias'}`
}
