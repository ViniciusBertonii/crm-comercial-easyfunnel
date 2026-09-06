import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'fs'
import path from 'path'

/**
 * Guarda de regressão: toda consulta de múltiplas linhas nos módulos de relatório passa por
 * fetchAllRows. Sem isso, o PostgREST trunca em max_rows (1000) sem erro nenhum — a classe de bug
 * que a Sub-fase 8.2 existiu para eliminar.
 *
 * Heurística grosseira e aceita (Task 14 / Sub-fase 8.4): checa a presença de `fetchAllRows` e de
 * `.single()`/`.maybeSingle()` no ARQUIVO INTEIRO, não linha a linha. Um arquivo que use
 * `fetchAllRows` numa consulta e não em outra passa o teste. A verificação real é o inventário
 * manual do Step 1 do brief da task.
 */
describe('cobertura de paginação nos relatórios', () => {
  it('nenhuma consulta de múltiplas linhas escapa do fetchAllRows', () => {
    const dir = path.resolve('src/server/reports')
    const offenders: string[] = []

    for (const file of readdirSync(dir).filter((f) => f.endsWith('.ts') && f !== 'pagination.ts')) {
      const src = readFileSync(path.join(dir, file), 'utf8')
      for (const line of src.split('\n')) {
        const isQuery = /\.from\('(\w+)'\)/.test(line)
        const isSingle = /\.single\(\)|\.maybeSingle\(\)/.test(src)
        if (isQuery && !isSingle && !src.includes('fetchAllRows')) offenders.push(`${file}: ${line.trim()}`)
      }
    }

    expect(offenders).toEqual([])
  })
})
