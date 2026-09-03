import { describe, it, expect } from 'vitest'
import { fetchAllRows } from '@/server/reports/pagination'

type Row = { id: number }

function makePagedQuery(pages: Row[][], calls?: [number, number][]) {
  let call = 0
  return () => ({
    range: async (from: number, to: number) => {
      if (calls) calls.push([from, to])
      const page = pages[call] ?? []
      call += 1
      return { data: page, error: null }
    },
  })
}

describe('fetchAllRows', () => {
  it('concatena páginas completas até achar uma incompleta', async () => {
    const page1 = Array.from({ length: 1000 }, (_, i) => ({ id: i }))
    const page2 = Array.from({ length: 400 }, (_, i) => ({ id: 1000 + i }))
    const rows = await fetchAllRows(makePagedQuery([page1, page2]))
    expect(rows).toHaveLength(1400)
    expect(rows[0]).toEqual({ id: 0 })
    expect(rows[1399]).toEqual({ id: 1399 })
  })

  it('para na primeira página quando ela já vem vazia', async () => {
    const rows = await fetchAllRows(makePagedQuery([[]]))
    expect(rows).toEqual([])
  })

  it('para exatamente numa página cheia seguida de vazia, sem chamada extra desnecessária', async () => {
    const page1 = Array.from({ length: 1000 }, (_, i) => ({ id: i }))
    const calls: [number, number][] = []
    const rows = await fetchAllRows(makePagedQuery([page1, []], calls))
    expect(rows).toHaveLength(1000)
    expect(calls).toEqual([
      [0, 999],
      [1000, 1999],
    ])
  })

  it('usa os offsets de .range() corretos por página', async () => {
    const page1 = Array.from({ length: 1000 }, (_, i) => ({ id: i }))
    const page2 = Array.from({ length: 5 }, (_, i) => ({ id: 1000 + i }))
    const calls: [number, number][] = []
    await fetchAllRows(makePagedQuery([page1, page2], calls))
    // page2 tem 5 linhas (não zero) — o helper não pode parar nela, precisa pedir a
    // próxima faixa a partir de 1005 (1000 + 5) e só concluir quando ela vier vazia.
    expect(calls).toEqual([
      [0, 999],
      [1000, 1999],
      [1005, 2004],
    ])
  })

  it('não para numa página truncada abaixo de PAGE_SIZE (max_rows do servidor menor que PAGE_SIZE) — continua a partir do offset real', async () => {
    // Simula um projeto Supabase com `max_rows` configurado abaixo de PAGE_SIZE (1000):
    // toda página real vem menor que PAGE_SIZE mesmo havendo mais linhas por vir.
    const page1 = Array.from({ length: 300 }, (_, i) => ({ id: i })) // ids 0-299
    const page2 = Array.from({ length: 50 }, (_, i) => ({ id: 300 + i })) // ids 300-349
    const page3: Row[] = [] // resposta genuinamente vazia — só aqui o helper deve parar
    const calls: [number, number][] = []
    const rows = await fetchAllRows(makePagedQuery([page1, page2, page3], calls))

    expect(rows).toHaveLength(350)
    expect(rows[0]).toEqual({ id: 0 })
    expect(rows[349]).toEqual({ id: 349 })

    // Cada nova chamada começa exatamente onde a resposta anterior parou (soma do
    // que já foi recebido), nunca em múltiplos fixos de PAGE_SIZE.
    expect(calls).toEqual([
      [0, 999],
      [300, 1299],
      [350, 1349],
    ])
  })

  it('propaga o erro da query e para de paginar', async () => {
    const buildQuery = () => ({
      range: async () => ({ data: null, error: { message: 'boom' } }),
    })
    await expect(fetchAllRows(buildQuery)).rejects.toMatchObject({ message: 'boom' })
  })
})
