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

/**
 * Aplica um estado de filtro a uma query, descartando qualquer condição cujo `field` não esteja
 * em `allowedFields`.
 *
 * A allowlist não é opcional porque `state` vem de `decodeFilterState(searchParams.filter)` — ou
 * seja, da URL, sem nenhuma validação de que `field` é uma coluna real e filtrável. No caminho
 * `or` isso é injeção direta: o nome do campo é interpolado cru na string da expressão da
 * PostgREST (mesma superfície já corrigida duas vezes do lado do *valor*), e um `field` como
 * `id.neq.0,organization_id` acrescentaria condições próprias. No caminho `and` o campo vai como
 * argumento de `.eq()/.ilike()/...` e não é interpolado, mas um campo não validado ainda
 * permitiria filtrar por coluna interna que não deveria ser filtrável — por isso a mesma
 * validação vale para os dois caminhos.
 */
export function applyFilterToQuery<T extends PostgrestQueryLike>(
  query: T,
  state: FilterState | null,
  allowedFields: readonly string[]
): T {
  if (!state || state.conditions.length === 0) return query

  const allowed = new Set(allowedFields)
  const conditions = state.conditions.filter((c) => allowed.has(c.field))
  if (conditions.length === 0) return query

  if (state.combinator === 'and') {
    return conditions.reduce((q, c) => {
      const method = OPERATOR_TO_METHOD[c.operator] ?? 'eq'
      return q[method](c.field, filterValue(c.operator, c.value)) as T
    }, query)
  }

  const expr = conditions
    .map((c) => `${c.field}.${OPERATOR_TO_METHOD[c.operator] ?? 'eq'}.${quoteForOrExpression(filterValue(c.operator, c.value))}`)
    .join(',')
  return query.or(expr) as T
}

/**
 * Valida o campo de ordenação vindo da URL contra as colunas ordenáveis da tela. `.order()` recebe
 * o nome da coluna como string e um valor arbitrário devolveria um 400 da PostgREST (ou ordenaria
 * por uma coluna interna); cai para `created_at`, o padrão de todas as listas.
 */
export function resolveSortField(field: string | undefined, sortableFields: readonly string[]): string {
  return field && sortableFields.includes(field) ? field : 'created_at'
}
