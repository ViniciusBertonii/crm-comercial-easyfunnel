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
    expect(calls).toEqual([
      [0, 999],
      [1000, 1999],
    ])
  })

  it('propaga o erro da query e para de paginar', async () => {
    const buildQuery = () => ({
      range: async () => ({ data: null, error: { message: 'boom' } }),
    })
    await expect(fetchAllRows(buildQuery)).rejects.toMatchObject({ message: 'boom' })
  })
})
