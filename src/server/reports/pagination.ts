/**
 * Helper de paginação compartilhado por todo relatório (Fase 8.2 — Item 1).
 *
 * O PostgREST (Supabase) trunca em silêncio, sem erro, qualquer SELECT que devolva
 * mais de 1000 linhas (o teto `max_rows` padrão). `fetchAllRows` pagina em blocos de
 * `PAGE_SIZE` via `.range()`, avançando o offset pelo tamanho REAL de cada página
 * recebida (não por `PAGE_SIZE` fixo) até uma página vir genuinamente vazia. Isso
 * torna o helper imune a um `max_rows` do projeto menor que `PAGE_SIZE` (configurável
 * em Settings → API) — se cada página real vier truncada abaixo de `PAGE_SIZE`, a
 * próxima requisição ainda começa exatamente onde a anterior parou, em vez de pular
 * direto pro próximo múltiplo fixo de `PAGE_SIZE` e perder linhas em silêncio.
 *
 * `buildQuery` é uma FACTORY — chamada de novo a cada página, não um builder já
 * construído — porque os builders do supabase-js mutam ao encadear `.range()`;
 * reconstruir a query do zero a cada iteração evita qualquer ambiguidade de estado
 * entre páginas. Isso casa com o padrão que já existe no código: funções como
 * `scopedDeals(supabase, filters, organizationId)` em `dashboard.ts`/`forecast.ts`/
 * `sellers.ts`/`sources.ts` já são factories que retornam uma query nova a cada
 * chamada — basta envolver a chamada dessas factories numa arrow function.
 *
 * IMPORTANTE: toda query passada aqui precisa de um `.order()` por uma coluna
 * estável (em geral `id`). Sem isso, o Postgres não garante a mesma ordem entre
 * duas execuções separadas de `.range()` (cada página é uma request HTTP própria)
 * — o que poderia pular ou repetir linhas entre páginas. Todo call site desta fase
 * (Tasks 3–12) inclui `.order('id')` por esse motivo.
 */

export const PAGE_SIZE = 1000

type RangeCapableQuery<T> = {
  range(
    from: number,
    to: number,
  ): PromiseLike<{ data: T[] | null; error: { message: string } | null }>
}

// `pageSize` é opcional e só existe para permitir que um teste exercite o loop de paginação
// com poucas linhas (ex.: 5 conversas semeadas, `pageSize: 2`), provando que ele soma além da
// primeira página — semear >1000 linhas reais só para testar isso seria caro demais. Todo call
// site de produção usa o default (`PAGE_SIZE`, o teto real do `max_rows` do PostgREST).
export async function fetchAllRows<T>(
  buildQuery: () => RangeCapableQuery<T>,
  pageSize: number = PAGE_SIZE,
): Promise<T[]> {
  const rows: T[] = []
  let from = 0
  for (;;) {
    const { data, error } = await buildQuery().range(from, from + pageSize - 1)
    if (error) throw error
    const page = data ?? []
    if (page.length === 0) break
    rows.push(...page)
    from += page.length
  }
  return rows
}
