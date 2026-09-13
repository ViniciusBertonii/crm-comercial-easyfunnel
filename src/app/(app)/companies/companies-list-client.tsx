'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { EntityTable, type ColumnConfig, type ColumnState } from '@/components/entity-table/entity-table'
import { FilterBuilder } from '@/components/entity-table/filter-builder'
import { BulkActionBar } from '@/components/entity-table/bulk-action-bar'
import { TagPicker } from '@/components/tags/tag-picker'
import { createCompany } from '@/server/companies.actions'
import { createTag, attachTag, detachTag } from '@/server/tags.actions'
import { bulkUpdateOwner, bulkAddTag, bulkRemoveTag, bulkDelete } from '@/server/bulk-actions.actions'
import { createSavedView } from '@/server/saved-views.actions'
import { encodeFilterState, type FilterState } from '@/lib/filter-state'
import { toCsv, downloadCsv } from '@/lib/csv'
import { getLocalDateISO } from '@/lib/dates'
import { BASE_COLUMNS, FILTERABLE_FIELDS } from './companies-fields'

type Tag = { id: string; name: string; color: string }
type Owner = { id: string; name: string }
type Company = { id: string; name: string; domain: string | null; segment: string | null; owner_id: string | null; tags: Tag[] }
type SavedView = { id: string; name: string; filters: FilterState; columns: ColumnState; sort: { field: string; direction: 'asc' | 'desc' } }

const DEFAULT_COLUMN_STATE: ColumnState = {
  visible: ['name', 'domain', 'segment', 'tags'], order: ['name', 'domain', 'segment', 'tags'], widths: {},
}

export function CompaniesListClient({
  organizationId, currentUserId, companies, tags, owners, savedViews, initialFilter, initialSort,
}: {
  organizationId: string
  currentUserId: string
  companies: Company[]
  tags: Tag[]
  owners: Owner[]
  savedViews: SavedView[]
  initialFilter: FilterState | null
  initialSort: { field: string; direction: 'asc' | 'desc' }
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const pathname = usePathname()
  const [isPending, startTransition] = useTransition()
  const [columnState, setColumnState] = useState<ColumnState>(DEFAULT_COLUMN_STATE)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [filter, setFilter] = useState<FilterState>(initialFilter ?? { combinator: 'and', conditions: [] })
  const [showFilters, setShowFilters] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [name, setName] = useState('')
  const [domain, setDomain] = useState('')
  const [formError, setFormError] = useState('')
  const [actionError, setActionError] = useState('')

  // `?new=1` (vindo do menu "Criar" do header e do command palette) precisa abrir o drawer mesmo
  // numa navegação soft para a rota em que já estamos — aí o componente não remonta e um
  // inicializador de useState nunca rodaria de novo. O ajuste é feito durante o render (padrão
  // do React para derivar estado de uma prop que mudou) e não num efeito: num efeito seria um
  // setState em cascata, que o lint da versão atual do React proíbe.
  // `undefined` é sentinela: nenhum valor de searchParams.get() é undefined, então o bloco abaixo
  // sempre roda uma vez na montagem e depois só quando o parâmetro muda de fato — inclusive na
  // navegação soft de /leads para /leads?new=1, em que o componente não remonta.
  const newParam = searchParams.get('new')
  const [seenNewParam, setSeenNewParam] = useState<string | null | undefined>(undefined)
  if (newParam !== seenNewParam) {
    setSeenNewParam(newParam)
    if (newParam === '1') setDrawerOpen(true)
  }

  // Depois de abrir, o parâmetro sai da URL: senão ele seria carregado adiante por cada
  // atualização de filtro/ordenação e reabriria o drawer num reload ou num link compartilhado.
  useEffect(() => {
    if (newParam !== '1') return
    const params = new URLSearchParams(searchParams.toString())
    params.delete('new')
    const query = params.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [newParam, searchParams, pathname, router])

  function applyFilter(nextFilter: FilterState) {
    setFilter(nextFilter)
    const params = new URLSearchParams(searchParams.toString())
    params.set('filter', encodeFilterState(nextFilter))
    router.push(`/companies?${params.toString()}`)
  }

  function handleSortChange(sort: { field: string; direction: 'asc' | 'desc' }) {
    const params = new URLSearchParams(searchParams.toString())
    params.set('sort', `${sort.field}:${sort.direction}`)
    router.push(`/companies?${params.toString()}`)
  }

  function handleCreateSubmit(event: React.FormEvent) {
    event.preventDefault()
    setFormError('')
    startTransition(async () => {
      const result = await createCompany(organizationId, { name, domain: domain || undefined })
      if (!result.ok) { setFormError(result.message); return }
      setDrawerOpen(false)
      setName(''); setDomain('')
      router.refresh()
    })
  }

  async function handleSaveView() {
    const viewName = window.prompt('Nome da view')
    if (!viewName) return
    const result = await createSavedView(
      organizationId, currentUserId, 'company', viewName,
      { filters: filter, columns: columnState, sort: initialSort } as never
    )
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  function handleExportCsv() {
    const csv = toCsv(companies, [
      { header: 'Nome', value: (c) => c.name },
      { header: 'Domínio', value: (c) => c.domain },
      { header: 'Segmento', value: (c) => c.segment },
      { header: 'Tags', value: (c) => c.tags.map((t) => t.name).join('; ') },
    ])
    downloadCsv(`empresas-${getLocalDateISO()}.csv`, csv)
  }

  async function handleCreateTag(tagName: string) {
    const result = await createTag(organizationId, tagName)
    if (!result.ok) throw new Error(result.message)
    router.refresh()
    return result.data
  }

  const columns: ColumnConfig[] = BASE_COLUMNS.map((column) => {
    if (column.key === 'name') {
      return {
        ...column,
        render: (row) => (
          <Link href={`/companies/${row.id}`} className="font-medium text-texto-forte hover:underline">
            {row.name as string}
          </Link>
        ),
      }
    }
    if (column.key === 'tags') {
      return {
        ...column,
        render: (row) => (
          <TagPicker
            availableTags={tags}
            attachedTagIds={(row.tags as Tag[]).map((t) => t.id)}
            onAttach={async (tagId) => {
              const result = await attachTag('company', row.id as string, tagId)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onDetach={async (tagId) => {
              const result = await detachTag('company', row.id as string, tagId)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onCreateTag={handleCreateTag}
          />
        ),
      }
    }
    return column
  })

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-texto-forte">Empresas</h1>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setShowFilters((v) => !v)} className="rounded-md border border-linha px-3 py-1.5 text-sm text-texto hover:bg-superficie-2">
            Filtros
          </button>
          <button type="button" onClick={handleSaveView} className="rounded-md border border-linha px-3 py-1.5 text-sm text-texto hover:bg-superficie-2">
            Salvar view
          </button>
          <button type="button" onClick={handleExportCsv} className="rounded-md border border-linha px-3 py-1.5 text-sm text-texto hover:bg-superficie-2">
            Exportar CSV
          </button>
          <button type="button" onClick={() => setDrawerOpen(true)} className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90">
            Nova empresa
          </button>
        </div>
      </div>

      {showFilters && <FilterBuilder fields={FILTERABLE_FIELDS} value={filter} onChange={applyFilter} />}

      {selectedIds.length > 0 && (
        <BulkActionBar
          count={selectedIds.length}
          owners={owners}
          tags={tags}
          onUpdateOwner={(ownerId) => startTransition(async () => {
            const result = await bulkUpdateOwner('company', selectedIds, ownerId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onAddTag={(tagId) => startTransition(async () => {
            const result = await bulkAddTag('company', selectedIds, tagId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onRemoveTag={(tagId) => startTransition(async () => {
            const result = await bulkRemoveTag('company', selectedIds, tagId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onDelete={() => startTransition(async () => {
            const result = await bulkDelete('company', selectedIds)
            if (!result.ok) { setActionError(result.message); return }
            setSelectedIds([])
            setActionError('')
            router.refresh()
          })}
          onClearSelection={() => setSelectedIds([])}
        />
      )}

      {actionError && <p className="text-xs text-alerta">{actionError}</p>}

      <EntityTable
        columns={columns}
        columnState={columnState}
        onColumnStateChange={setColumnState}
        rows={companies}
        getRowId={(row) => row.id as string}
        sort={initialSort}
        onSortChange={handleSortChange}
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        emptyState={<p className="text-sm text-texto-suave">Você ainda não tem empresas cadastradas.</p>}
      />

      <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova empresa</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateSubmit} className="space-y-3">
            <div>
              <label htmlFor="company-name" className="mb-1 block text-xs text-texto-suave">Nome</label>
              <input id="company-name" required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-md border border-linha px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="company-domain" className="mb-1 block text-xs text-texto-suave">Domínio</label>
              <input id="company-domain" value={domain} onChange={(e) => setDomain(e.target.value)} className="w-full rounded-md border border-linha px-3 py-1.5 text-sm" />
            </div>
            {formError && <p className="text-xs text-alerta">{formError}</p>}
            <button type="submit" disabled={isPending} className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50">
              {isPending ? 'Criando...' : 'Criar empresa'}
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
