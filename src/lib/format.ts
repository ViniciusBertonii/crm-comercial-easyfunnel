/** Formatação dos números da interface, em pt-BR. */

export function formatBRL(value: number | null): string {
  if (value === null) return ''
  const formatted = value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  // Normaliza NBSP (U+00A0) para espaço comum — NBSP invisível causa falha de asserção e busca sem explicação.
  return formatted.replace(/ /g, ' ')
}

/** Forma curta para indicadores e cabeçalhos de etapa: `R$ 114,5 mil`, `R$ 2,4 mi`. */
export function formatCompactBRL(value: number | null): string {
  if (value === null) return ''
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''

  // Arredonda primeiro, depois reavaliza a unidade — evita "R$ 1000 mil" para 999.950.
  if (abs >= 1_000_000) {
    const rounded = Math.round(abs / 1_000_000 * 10) / 10
    const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',')
    return `${sign ? `${sign}R$ ` : 'R$ '}${text} mi`
  }
  if (abs >= 1_000) {
    const rounded = Math.round(abs / 1_000 * 10) / 10
    // Se arredondou para 1000, é 1 mi em vez de 1000 mil.
    if (rounded >= 1000) return `${sign ? `${sign}R$ ` : 'R$ '}1 mi`
    const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',')
    return `${sign ? `${sign}R$ ` : 'R$ '}${text} mil`
  }
  return `${sign ? `${sign}R$ ` : 'R$ '}${Math.round(abs)}`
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

/**
 * Idade do negócio no cabeçalho do painel: "aberto hoje" quando foi criado
 * hoje (frase própria, porque "aberto {formatDays(0)}" viraria o non sequitur
 * "aberto hoje" só por coincidência de palavra — e "aberto {formatDays(N)}"
 * para N>0 daria "aberto 12 dias", sem a preposição "há"). Reaproveita
 * `formatDays` só para a parte numérica plural/singular.
 */
export function formatDealAge(days: number | null): string {
  if (days === null) return '—'
  if (days === 0) return 'aberto hoje'
  return `aberto há ${formatDays(days)}`
}

/** Iniciais para o avatar: primeira e última palavra do nome, em caixa-alta. */
export function initialsOf(name: string | null): string {
  if (!name) return ''
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return ''
  if (parts.length === 1) return parts[0][0].toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}
