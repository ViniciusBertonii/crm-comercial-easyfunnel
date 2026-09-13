'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { EntityTable, type ColumnConfig, type ColumnState } from '@/components/entity-table/entity-table'
import { FilterBuilder } from '@/components/entity-table/filter-builder'
import { BulkActionBar } from '@/components/entity-table/bulk-action-bar'
import { TagPicker } from '@/components/tags/tag-picker'
import { CompanyCombobox } from '@/components/companies/company-combobox'
import { ContactCombobox } from '@/components/contacts/contact-combobox'
import { createDeal } from '@/server/deals.actions'
import { createTag, attachTag, detachTag } from '@/server/tags.actions'
import { createCompany } from '@/server/companies.actions'
import { createContact } from '@/server/contacts.actions'
import { bulkUpdateOwner, bulkAddTag, bulkRemoveTag, bulkDelete } from '@/server/bulk-actions.actions'
import { createSavedView } from '@/server/saved-views.actions'
import { encodeFilterState, type FilterState } from '@/lib/filter-state'
import { toCsv, downloadCsv } from '@/lib/csv'
import { getLocalDateISO } from '@/lib/dates'
import { BASE_COLUMNS, FILTERABLE_FIELDS } from './deals-fields'

type Tag = { id: string; name: string; color: string }
type Owner = { id: string; name: string }
type Stage = { id: string; name: string; position: number; stage_type: 'open' | 'won' | 'lost' }
type Pipeline = { id: string; name: string; stages: Stage[] }
type Deal = {
  id: string; title: string; value: number | null; stage_name: string
  contact: { id: string; name: string } | null; company: { id: string; name: string } | null
  owner_id: string | null; tags: Tag[]
}
type SavedView = { id: string; name: string; filters: FilterState; columns: ColumnState; sort: { field: string; direction: 'asc' | 'desc' } }

const DEFAULT_COLUMN_STATE: ColumnState = {
  visible: ['title', 'stage_name', 'value', 'tags'], order: ['title', 'stage_name', 'value', 'tags'], widths: {},
}

export function DealsListClient({
  organizationId, currentUserId, deals, tags, owners, pipelines, availableCompanies, availableContacts,
  savedViews, initialFilter, initialSort,
}: {
  organizationId: string
  currentUserId: string
  deals: Deal[]
  tags: Tag[]
  owners: Owner[]
  pipelines: Pipeline[]
  availableCompanies: { id: string; name: string }[]
  availableContacts: { id: string; name: string }[]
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
  const [title, setTitle] = useState('')
  const [pipelineId, setPipelineId] = useState(pipelines[0]?.id ?? '')
  const [stageId, setStageId] = useState(
    pipelines[0]?.stages.find((s) => s.stage_type === 'open')?.id ?? ''
  )
  const [contactId, setContactId] = useState<string | null>(null)
  const [companyId, setCompanyId] = useState<string | null>(null)
  const [value, setValue] = useState('')
  const [formError, setFormError] = useState('')
  const [actionError, setActionError] = useState('')

  // `?new=1` (vindo do menu "Criar" do header e do command palette) precisa abrir o drawer mesmo
  // numa navegação soft para a rota em que já estamos — aí o componente não remonta e um
  // inicializador de useState nunca rodaria de novo. O ajuste é feito durante o render (padrão
  // do React para derivar estado de uma prop que mudou) e não num efeito: num efeito seria um
  // setState em cascata, que o lint da versão atual do React proíbe.
  // `undefined` é sentinela: nenhum valor de searchParams.get() é undefined, então o bloco abaixo
  // sempre roda uma vez na montagem e depois só quando o parâmetro muda de fato — inclusive na
  // navegação soft de /deals para /deals?new=1, em que o componente não remonta.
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
    router.push(`/deals?${params.toString()}`)
  }

  function handleSortChange(sort: { field: string; direction: 'asc' | 'desc' }) {
    const params = new URLSearchParams(searchParams.toString())
    params.set('sort', `${sort.field}:${sort.direction}`)
    router.push(`/deals?${params.toString()}`)
  }

  function handlePipelineChange(nextPipelineId: string) {
    setPipelineId(nextPipelineId)
    const pipeline = pipelines.find((p) => p.id === nextPipelineId)
    setStageId(pipeline?.stages.find((s) => s.stage_type === 'open')?.id ?? '')
  }

  function handleCreateSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!contactId && !companyId) { setFormError('Selecione um contato ou uma empresa.'); return }
    setFormError('')
    startTransition(async () => {
      const result = await createDeal(organizationId, {
        title, pipeline_id: pipelineId, stage_id: stageId, contact_id: contactId, company_id: companyId,
        value: value ? Number(value) : undefined,
      })
      if (!result.ok) { setFormError(result.message); return }
      setDrawerOpen(false)
      setTitle(''); setContactId(null); setCompanyId(null); setValue('')
      router.refresh()
    })
  }

  async function handleSaveView() {
    const viewName = window.prompt('Nome da view')
    if (!viewName) return
    const result = await createSavedView(
      organizationId, currentUserId, 'deal', viewName,
      { filters: filter, columns: columnState, sort: initialSort } as never
    )
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  function handleExportCsv() {
    const csv = toCsv(deals, [
      { header: 'Título', value: (d) => d.title },
      { header: 'Etapa', value: (d) => d.stage_name },
      { header: 'Valor', value: (d) => d.value },
      { header: 'Tags', value: (d) => d.tags.map((t) => t.name).join('; ') },
    ])
    downloadCsv(`negocios-${getLocalDateISO()}.csv`, csv)
  }

  async function handleCreateTag(tagName: string) {
    const result = await createTag(organizationId, tagName)
    if (!result.ok) throw new Error(result.message)
    router.refresh()
    return result.data
  }

  async function handleCreateCompany(name: string) {
    const result = await createCompany(organizationId, { name })
    if (!result.ok) throw new Error(result.message)
    return { id: result.data.id, name: result.data.name }
  }

  async function handleCreateContact(name: string) {
    const result = await createContact(organizationId, { name })
    if (!result.ok) throw new Error(result.message)
    return { id: result.data.id, name: result.data.name }
  }

  const columns: ColumnConfig[] = BASE_COLUMNS.map((column) => {
    if (column.key === 'title') {
      return {
        ...column,
        render: (row) => (
          <Link href={`/deals/${row.id}`} className="font-medium text-texto-forte hover:underline">
            {row.title as string}
          </Link>
        ),
      }
    }
    if (column.key === 'value') {
      return {
        ...column,
        render: (row) => (row.value != null ? (row.value as number).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : ''),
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
              const result = await attachTag('deal', row.id as string, tagId)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onDetach={async (tagId) => {
              const result = await detachTag('deal', row.id as string, tagId)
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

  const selectedPipeline = pipelines.find((p) => p.id === pipelineId)

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-texto-forte">Negócios</h1>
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
            Novo negócio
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
            const result = await bulkUpdateOwner('deal', selectedIds, ownerId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onAddTag={(tagId) => startTransition(async () => {
            const result = await bulkAddTag('deal', selectedIds, tagId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onRemoveTag={(tagId) => startTransition(async () => {
            const result = await bulkRemoveTag('deal', selectedIds, tagId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onDelete={() => startTransition(async () => {
            const result = await bulkDelete('deal', selectedIds)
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
        rows={deals as never}
        getRowId={(row) => row.id as string}
        sort={initialSort}
        onSortChange={handleSortChange}
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        emptyState={<p className="text-sm text-texto-suave">Você ainda não tem negócios cadastrados.</p>}
      />

      <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo negócio</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateSubmit} className="space-y-3">
            <div>
              <label htmlFor="deal-title" className="mb-1 block text-xs text-texto-suave">Título</label>
              <input id="deal-title" required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-md border border-linha px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="deal-pipeline" className="mb-1 block text-xs text-texto-suave">Pipeline</label>
              <select id="deal-pipeline" value={pipelineId} onChange={(e) => handlePipelineChange(e.target.value)} className="w-full rounded-md border border-linha px-3 py-1.5 text-sm">
                {pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="deal-stage" className="mb-1 block text-xs text-texto-suave">Etapa</label>
              <select id="deal-stage" value={stageId} onChange={(e) => setStageId(e.target.value)} className="w-full rounded-md border border-linha px-3 py-1.5 text-sm">
                {selectedPipeline?.stages.filter((s) => s.stage_type === 'open').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <span className="mb-1 block text-xs text-texto-suave">Contato</span>
              <ContactCombobox availableContacts={availableContacts} selectedContactId={contactId} onSelect={setContactId} onCreateContact={handleCreateContact} />
            </div>
            <div>
              <span className="mb-1 block text-xs text-texto-suave">Empresa</span>
              <CompanyCombobox availableCompanies={availableCompanies} selectedCompanyId={companyId} onSelect={setCompanyId} onCreateCompany={handleCreateCompany} />
            </div>
            <div>
              <label htmlFor="deal-value" className="mb-1 block text-xs text-texto-suave">Valor</label>
              <input id="deal-value" type="number" value={value} onChange={(e) => setValue(e.target.value)} className="w-full rounded-md border border-linha px-3 py-1.5 text-sm" />
            </div>
            {formError && <p className="text-xs text-alerta">{formError}</p>}
            <button type="submit" disabled={isPending} className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50">
              {isPending ? 'Criando...' : 'Criar negócio'}
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
