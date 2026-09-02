'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import type { ReportRole } from '@/lib/reports/shared'

type Option = { id: string; name: string }

const PERIOD_OPTIONS = [
  { value: '7d', label: 'Últimos 7 dias' },
  { value: '30d', label: 'Últimos 30 dias' },
  { value: '90d', label: 'Últimos 90 dias' },
  { value: 'month', label: 'Mês atual' },
  { value: 'quarter', label: 'Trimestre atual' },
  { value: 'custom', label: 'Personalizado' },
] as const

const SELECT_CLASS =
  'rounded-md border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-900'
const LABEL_CLASS = 'flex flex-col gap-1 text-xs font-medium text-gray-500'

function isOrgWideRole(role: ReportRole): boolean {
  return role === 'admin' || role === 'gestor' || role === 'visualizador'
}

export function ReportFilters({
  role,
  sellers,
  teams,
  pipelines,
}: {
  role: ReportRole
  sellers: Option[]
  teams: Option[]
  pipelines: Option[]
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const period = searchParams.get('period') ?? '30d'
  const orgWide = isOrgWideRole(role)

  function apply(updates: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString())
    for (const [key, value] of Object.entries(updates)) {
      if (value === null || value === '') params.delete(key)
      else params.set(key, value)
    }
    const query = params.toString()
    router.push(query ? `${pathname}?${query}` : pathname)
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className={LABEL_CLASS}>
        Período
        <select
          className={SELECT_CLASS}
          value={period}
          onChange={(e) => {
            const next = e.target.value
            apply(next === 'custom' ? { period: next } : { period: next, from: null, to: null })
          }}
        >
          {PERIOD_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      {period === 'custom' && (
        <>
          <label className={LABEL_CLASS}>
            De
            <input
              type="date"
              className={SELECT_CLASS}
              value={searchParams.get('from') ?? ''}
              onChange={(e) => apply({ from: e.target.value || null })}
            />
          </label>
          <label className={LABEL_CLASS}>
            Até
            <input
              type="date"
              className={SELECT_CLASS}
              value={searchParams.get('to') ?? ''}
              onChange={(e) => apply({ to: e.target.value || null })}
            />
          </label>
        </>
      )}

      {orgWide && (
        <>
          <label className={LABEL_CLASS}>
            Vendedor
            <select
              className={SELECT_CLASS}
              value={searchParams.get('owner') ?? ''}
              onChange={(e) => apply({ owner: e.target.value || null })}
            >
              <option value="">Todos os vendedores</option>
              {sellers.map((seller) => (
                <option key={seller.id} value={seller.id}>
                  {seller.name}
                </option>
              ))}
            </select>
          </label>

          <label className={LABEL_CLASS}>
            Equipe
            <select
              className={SELECT_CLASS}
              value={searchParams.get('team') ?? ''}
              onChange={(e) => apply({ team: e.target.value || null })}
            >
              <option value="">Todas as equipes</option>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          </label>

          <label className={LABEL_CLASS}>
            Pipeline
            <select
              className={SELECT_CLASS}
              value={searchParams.get('pipeline') ?? ''}
              onChange={(e) => apply({ pipeline: e.target.value || null })}
            >
              <option value="">Todos os pipelines</option>
              {pipelines.map((pipeline) => (
                <option key={pipeline.id} value={pipeline.id}>
                  {pipeline.name}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
    </div>
  )
}
