export type FilterCondition = { field: string; operator: string; value: unknown }
export type FilterState = { combinator: 'and' | 'or'; conditions: FilterCondition[] }

export function encodeFilterState(state: FilterState): string {
  return encodeURIComponent(JSON.stringify(state))
}

export function decodeFilterState(param: string | undefined | null): FilterState | null {
  if (!param) return null
  try {
    const parsed = JSON.parse(decodeURIComponent(param))
    if (
      parsed && typeof parsed === 'object' &&
      (parsed.combinator === 'and' || parsed.combinator === 'or') &&
      Array.isArray(parsed.conditions)
    ) {
      return parsed as FilterState
    }
    return null
  } catch {
    return null
  }
}

type PostgrestQueryLike = {
  eq: (col: string, v: unknown) => PostgrestQueryLike
  neq: (col: string, v: unknown) => PostgrestQueryLike
  gt: (col: string, v: unknown) => PostgrestQueryLike
  lt: (col: string, v: unknown) => PostgrestQueryLike
  ilike: (col: string, v: unknown) => PostgrestQueryLike
  or: (expr: string) => PostgrestQueryLike
}

const OPERATOR_TO_METHOD: Record<string, keyof Omit<PostgrestQueryLike, 'or'>> = {
  eq: 'eq', neq: 'neq', gt: 'gt', lt: 'lt', contains: 'ilike', before: 'lt', after: 'gt',
}

/** Valor real usado na query — `contains` vira um padrão `ilike` com curingas nas pontas. */
function filterValue(operator: string, value: unknown): unknown {
  return operator === 'contains' ? `%${value}%` : value
}

/**
 * Escapa e envolve em aspas duplas um valor para uso dentro da expressão de string do
 * `.or()` da PostgREST (`campo.operador.valor,campo.operador.valor`). Ao contrário de
 * `.eq()`/`.ilike()` etc. — que recebem o valor como parâmetro e são escapados pela
 * própria postgrest-js —, o `.or()` interpola cada valor diretamente nessa string, e a
 * PostgREST trata `,`, `.`, `(`, `)` e `:` como caracteres estruturais dentro dela. Um
 * valor plausível para este CRM como `"(11) 98888-7777"` (telefone) ou `"Empresa, Filial
 * (SP)"` (texto livre em um filtro "contém") quebraria o parsing sem essa proteção —
 * verificado empiricamente contra o Supabase local (ver tests/integration/filter-or-escaping.test.ts).
 * Aspas duplas neutralizam esses caracteres; aspas e barras invertidas literais dentro do
 * valor são, por sua vez, escapadas com barra invertida.
 */
function quoteForOrExpression(value: unknown): string {
  const str = String(value)
  return `"${str.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

export function applyFilterToQuery<T extends PostgrestQueryLike>(query: T, state: FilterState | null): T {
  if (!state || state.conditions.length === 0) return query

  if (state.combinator === 'and') {
    return state.conditions.reduce((q, c) => {
      const method = OPERATOR_TO_METHOD[c.operator] ?? 'eq'
      return q[method](c.field, filterValue(c.operator, c.value)) as T
    }, query)
  }

  const expr = state.conditions
    .map((c) => `${c.field}.${OPERATOR_TO_METHOD[c.operator] ?? 'eq'}.${quoteForOrExpression(filterValue(c.operator, c.value))}`)
    .join(',')
  return query.or(expr) as T
}
