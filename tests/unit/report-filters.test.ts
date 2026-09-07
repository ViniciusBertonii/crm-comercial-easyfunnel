import { describe, it, expect } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { resolveReportFilters } from '@/server/reports/filters'

// 15/set/2026 12:00 local — âncora fixa de todos os testes de período.
const NOW = new Date('2026-09-15T12:00:00')
const DAY = 86_400_000

/**
 * `resolveTeamMemberIdsWithClient` encadeia `.in('team_id', ...).order('team_id').order('user_id')`
 * e pagina com `fetchAllRows` (Task 14), que chama `.range(from, to)` repetidamente até uma página
 * vazia. O mock precisa refletir essa cadeia inteira — inclusive `.range()` — e não só o formato
 * de query de antes da Task 14, senão passa a mentir sobre a interface real do código de produção
 * (foi exatamente esse desalinhamento que causou a Sub-fase 8.4 / Task 15 — Fix round 1: o mock
 * antigo não tinha `.range()`, então qualquer chamada real quebrava e o teste "passava" só porque
 * testava uma interface que o código não usa mais).
 *
 * `resolvePipelineId` (Task 20) encadeia
 * `.from('pipelines').select('id').eq('id', ...).eq('organization_id', ...).maybeSingle()`.
 * O mock precisa refletir os dois caminhos (`teams` e `pipelines`) porque
 * `resolveReportFilters` fala com as duas tabelas dependendo dos params.
 */
function makeSupabase(
  rows: { team_id: string; user_id: string }[],
  validPipelineIds: string[] = ['p1', 'p2'],
  // Escopo de §39 devolvido por `role_visibility_settings`. `null` = organização que nunca
  // configurou, que a função SQL e o servidor tratam como 'all' (mesmo default dos dois lados).
  visibilityScope: 'all' | 'team' | 'own' | null = null,
): SupabaseClient<Database> {
  const teamChain = {
    order: () => teamChain,
    range: (from: number, to: number) => Promise.resolve({ data: rows.slice(from, to + 1), error: null }),
  }
  return {
    from: (table: string) => {
      if (table === 'role_visibility_settings') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: () =>
                  Promise.resolve({
                    data: visibilityScope ? { scope: visibilityScope } : null,
                    error: null,
                  }),
              }),
            }),
          }),
        }
      }
      if (table === 'pipelines') {
        return {
          select: () => ({
            eq: (_col: string, id: string) => ({
              eq: () => ({
                maybeSingle: () =>
                  Promise.resolve({
                    data: validPipelineIds.includes(id) ? { id } : null,
                    error: null,
                  }),
              }),
            }),
          }),
        }
      }
      return {
        select: () => ({
          in: () => teamChain,
        }),
      }
    },
  } as unknown as SupabaseClient<Database>
}

const fakeSupabase = makeSupabase([])
const fakeSupabaseWithTeam = makeSupabase([
  { team_id: 't1', user_id: 'u1' },
  { team_id: 't1', user_id: 'u2' },
])

function spanDays(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / DAY)
}

describe('resolveReportFilters — presets de período', () => {
  it('default é 30 dias e orgWide para gestor', async () => {
    const f = await resolveReportFilters(fakeSupabase, {}, { viewerId: 'g1', role: 'gestor', organizationId: 'org1' }, NOW)
    expect(f.orgWide).toBe(true)
    expect(f.ownerIds).toBeNull()
    expect(f.pipelineId).toBeNull()
    expect(spanDays(f.period.start, f.period.end)).toBe(30)
    expect(f.period.end.getTime()).toBe(NOW.getTime())
  })

  it('period=7d', async () => {
    const f = await resolveReportFilters(fakeSupabase, { period: '7d' }, { viewerId: 'g1', role: 'gestor', organizationId: 'org1' }, NOW)
    expect(spanDays(f.period.start, f.period.end)).toBe(7)
  })

  it('period=90d', async () => {
    const f = await resolveReportFilters(fakeSupabase, { period: '90d' }, { viewerId: 'g1', role: 'gestor', organizationId: 'org1' }, NOW)
    expect(spanDays(f.period.start, f.period.end)).toBe(90)
  })

  it('period=month usa o mês corrente', async () => {
    const f = await resolveReportFilters(fakeSupabase, { period: 'month' }, { viewerId: 'g1', role: 'gestor', organizationId: 'org1' }, NOW)
    expect(f.period.start.getDate()).toBe(1)
    expect(f.period.start.getMonth()).toBe(8) // setembro
    expect(f.period.end.getTime()).toBe(NOW.getTime())
  })

  it('period=quarter usa o trimestre corrente (jul-set → começa em julho)', async () => {
    const f = await resolveReportFilters(fakeSupabase, { period: 'quarter' }, { viewerId: 'g1', role: 'gestor', organizationId: 'org1' }, NOW)
    expect(f.period.start.getDate()).toBe(1)
    expect(f.period.start.getMonth()).toBe(6) // julho
    expect(f.period.end.getTime()).toBe(NOW.getTime())
  })

  it('custom válido usa from/to inclusivo', async () => {
    const f = await resolveReportFilters(
      fakeSupabase,
      { period: 'custom', from: '2026-08-01', to: '2026-08-31' },
      { viewerId: 'g1', role: 'gestor', organizationId: 'org1' },
      NOW,
    )
    expect(f.period.start.getFullYear()).toBe(2026)
    expect(f.period.start.getMonth()).toBe(7)
    expect(f.period.start.getDate()).toBe(1)
    expect(f.period.end.getMonth()).toBe(7)
    expect(f.period.end.getDate()).toBe(31)
    expect(f.period.end.getHours()).toBe(23)
  })

  it('custom inválido cai para 30d', async () => {
    const f = await resolveReportFilters(
      fakeSupabase,
      { period: 'custom', from: 'xx' },
      { viewerId: 'g1', role: 'gestor', organizationId: 'org1' },
      NOW,
    )
    expect(spanDays(f.period.start, f.period.end)).toBe(30)
  })

  it('custom com from > to cai para 30d', async () => {
    const f = await resolveReportFilters(
      fakeSupabase,
      { period: 'custom', from: '2026-09-10', to: '2026-09-01' },
      { viewerId: 'g1', role: 'gestor', organizationId: 'org1' },
      NOW,
    )
    expect(spanDays(f.period.start, f.period.end)).toBe(30)
  })

  it('previousPeriod tem o mesmo tamanho e termina 1ms antes do período', async () => {
    const f = await resolveReportFilters(fakeSupabase, { period: '30d' }, { viewerId: 'g1', role: 'gestor', organizationId: 'org1' }, NOW)
    expect(f.previousPeriod.end.getTime()).toBe(f.period.start.getTime() - 1)
    const cur = f.period.end.getTime() - f.period.start.getTime()
    const prev = f.previousPeriod.end.getTime() - f.previousPeriod.start.getTime()
    expect(prev).toBe(cur)
  })
})

describe('resolveReportFilters — trava por papel', () => {
  // Fase 8.4 (pós-fase): o escopo passou a vir de `role_visibility_settings` (§39), a mesma fonte
  // da RLS, em vez de uma lista de papéis fixa no código. Antes, `vendedor`/`sdr` eram travados nos
  // próprios dados SEMPRE — inclusive numa organização cuja configuração de visibilidade dizia
  // 'all', em que a RLS já os deixava ler tudo nas listas. Os relatórios eram, portanto, o único
  // lugar do app com uma regra própria.
  it('vendedor com scope "own" é travado nos próprios dados, ignorando owner/team da URL', async () => {
    const f = await resolveReportFilters(
      makeSupabase([{ team_id: 't1', user_id: 'u1' }], ['p1', 'p2'], 'own'),
      { owner: 'outro', team: 't1' },
      { viewerId: 'v1', role: 'vendedor', organizationId: 'org1' },
      NOW,
    )
    expect(f.orgWide).toBe(false)
    expect(f.ownerIds).toEqual(['v1'])
  })

  it('sdr com scope "own" também é travado nos próprios dados', async () => {
    const f = await resolveReportFilters(
      makeSupabase([], ['p1', 'p2'], 'own'),
      { owner: 'outro' },
      { viewerId: 's1', role: 'sdr', organizationId: 'org1' },
      NOW,
    )
    expect(f.orgWide).toBe(false)
    expect(f.ownerIds).toEqual(['s1'])
  })

  it('vendedor com scope "all" continua pessoal — §39 só estreita o teto do papel, nunca amplia', async () => {
    const f = await resolveReportFilters(
      makeSupabase([], ['p1', 'p2'], 'all'),
      {},
      { viewerId: 'v1', role: 'vendedor', organizationId: 'org1' },
      NOW,
    )
    expect(f.orgWide).toBe(false)
    expect(f.ownerIds).toEqual(['v1'])
  })

  it('gestor com scope "own" deixa de ser org-wide — §39 estreita o teto', async () => {
    const f = await resolveReportFilters(
      makeSupabase([], ['p1', 'p2'], 'own'),
      { owner: 'o9' },
      { viewerId: 'g1', role: 'gestor', organizationId: 'org1' },
      NOW,
    )
    expect(f.orgWide).toBe(false)
    expect(f.ownerIds).toEqual(['g1'])
  })

  it('gestor com owner=<id> filtra por aquele dono', async () => {
    const f = await resolveReportFilters(fakeSupabase, { owner: 'o9' }, { viewerId: 'g1', role: 'gestor', organizationId: 'org1' }, NOW)
    expect(f.orgWide).toBe(true)
    expect(f.ownerIds).toEqual(['o9'])
  })

  it('filtro de equipe expande para os memberIds', async () => {
    const f = await resolveReportFilters(fakeSupabaseWithTeam, { team: 't1' }, { viewerId: 'g1', role: 'gestor', organizationId: 'org1' }, NOW)
    expect(f.ownerIds).toEqual(['u1', 'u2'])
  })

  it('equipe vazia vira sentinela nil-uuid (nunca abre o filtro)', async () => {
    const f = await resolveReportFilters(fakeSupabase, { team: 't1' }, { viewerId: 'g1', role: 'gestor', organizationId: 'org1' }, NOW)
    expect(f.ownerIds).toEqual(['00000000-0000-0000-0000-000000000000'])
  })

  it('owner tem precedência sobre team', async () => {
    const f = await resolveReportFilters(
      fakeSupabaseWithTeam,
      { owner: 'o9', team: 't1' },
      { viewerId: 'g1', role: 'gestor', organizationId: 'org1' },
      NOW,
    )
    expect(f.ownerIds).toEqual(['o9'])
  })
})

describe('resolveReportFilters — params diversos', () => {
  it('pipeline=<id> vira pipelineId', async () => {
    const f = await resolveReportFilters(fakeSupabase, { pipeline: 'p1' }, { viewerId: 'g1', role: 'gestor', organizationId: 'org1' }, NOW)
    expect(f.pipelineId).toBe('p1')
  })

  it('param repetido (array) usa o primeiro elemento', async () => {
    const f = await resolveReportFilters(
      fakeSupabase,
      { period: ['7d', '90d'], pipeline: ['p1', 'p2'] },
      { viewerId: 'g1', role: 'gestor', organizationId: 'org1' },
      NOW,
    )
    expect(spanDays(f.period.start, f.period.end)).toBe(7)
    expect(f.pipelineId).toBe('p1')
  })

  it('period desconhecido cai para 30d', async () => {
    const f = await resolveReportFilters(fakeSupabase, { period: 'lolwut' }, { viewerId: 'g1', role: 'gestor', organizationId: 'org1' }, NOW)
    expect(spanDays(f.period.start, f.period.end)).toBe(30)
  })
})
