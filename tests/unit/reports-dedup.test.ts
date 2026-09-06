import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'

const read = (p: string) => readFileSync(path.resolve(p), 'utf8')

describe('deduplicação da camada de relatórios', () => {
  it('reports/layout.tsx usa resolveViewerMembership em vez de resolver membership à mão', () => {
    const src = read('src/app/(app)/reports/layout.tsx')
    expect(src).toContain('resolveViewerMembership')
    expect(src).not.toMatch(/\.from\('memberships'\)/)
  })

  it('goals.ts não redeclara o resolvedor de membros de equipe', () => {
    const src = read('src/server/goals.ts')
    expect(src).toContain('resolveTeamMemberIdsWithClient')
  })

  it('fetchOwnerNames vive num só lugar e é importado pelos três relatórios', () => {
    for (const f of ['forecast', 'sellers', 'losses']) {
      const src = read(`src/server/reports/${f}.ts`)
      expect(src).toMatch(/import \{[^}]*fetchOwnerNames/)
      expect(src).not.toMatch(/(async )?function fetchOwnerNames/)
    }
  })
})
