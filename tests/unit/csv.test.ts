import { describe, it, expect } from 'vitest'
import { toCsv } from '@/lib/csv'

type Row = { name: string; value: number | null; note: string }

describe('toCsv', () => {
  it('gera header + linhas separadas por vírgula, com BOM UTF-8 e CRLF', () => {
    const csv = toCsv<Row>(
      [{ name: 'Ana', value: 100, note: 'ok' }],
      [
        { header: 'Nome', value: (r) => r.name },
        { header: 'Valor', value: (r) => r.value },
        { header: 'Nota', value: (r) => r.note },
      ],
    )
    expect(csv).toBe('﻿Nome,Valor,Nota\r\nAna,100,ok')
  })

  it('escapa vírgula, aspas e quebra de linha; null vira campo vazio', () => {
    const csv = toCsv<Row>(
      [{ name: 'Empresa, Filial (SP)', value: null, note: 'linha 1\nlinha "2"' }],
      [
        { header: 'Nome', value: (r) => r.name },
        { header: 'Valor', value: (r) => r.value },
        { header: 'Nota', value: (r) => r.note },
      ],
    )
    expect(csv).toBe('﻿Nome,Valor,Nota\r\n"Empresa, Filial (SP)",,"linha 1\nlinha ""2"""')
  })
})
