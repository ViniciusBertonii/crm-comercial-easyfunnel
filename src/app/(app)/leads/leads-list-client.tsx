'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { EntityTable, type ColumnConfig, type ColumnState } from '@/components/entity-table/entity-table'
import { FilterBuilder, type FilterableField } from '@/components/entity-table/filter-builder'
import { BulkActionBar } from '@/components/entity-table/bulk-action-bar'
import { TagPicker } from '@/components/tags/tag-picker'
import { CompanyCombobox } from '@/components/companies/company-combobox'
import { createLead, checkDuplicates } from '@/server/leads.actions'
import { createCompany } from '@/server/companies.actions'
import { createTag, attachTag, detachTag } from '@/server/tags.actions'
import { bulkUpdateOwner, bulkAddTag, bulkRemoveTag, bulkDelete } from '@/server/bulk-actions.actions'
import { createSavedView } from '@/server/saved-views.actions'
import { encodeFilterState, type FilterState } from '@/lib/filter-state'

type Tag = { id: string; name: string; color: string }
type Owner = { id: string; name: string }
type Company = { id: string; name: string }
type Lead = {
  id: string; name: string; email: string | null; phone: string | null
  status: string; temperature: string; owner_id: string | null; tags: Tag[]
}
type SavedView = { id: string; name: string; filters: FilterState; columns: ColumnState; sort: { field: string; direction: 'asc' | 'desc' } }

const BASE_COLUMNS: Omit<ColumnConfig, 'render'>[] = [
  { key: 'name', label: 'Nome', sortable: true },
  { key: 'email', label: 'E-mail', sortable: true },
  { key: 'phone', label: 'Telefone' },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'temperature', label: 'Temperatura', sortable: true },
  { key: 'tags', label: 'Tags' },
]

export const FILTERABLE_FIELDS: FilterableField[] = [
  { key: 'name', label: 'Nome', type: 'text' },
  { key: 'email', label: 'E-mail', type: 'text' },
  {
    key: 'temperature', label: 'Temperatura', type: 'select',
    options: [{ value: 'frio', label: 'Frio' }, { value: 'morno', label: 'Morno' }, { value: 'quente', label: 'Quente' }],
  },
  {
    key: 'status', label: 'Status', type: 'select',
    options: [
      { value: 'novo', label: 'Novo' }, { value: 'contatado', label: 'Contatado' },
      { value: 'qualificado', label: 'Qualificado' }, { value: 'descartado', label: 'Descartado' },
    ],
  },
]

/** Colunas que a tabela permite ordenar — usada também para validar o `sort` vindo da URL. */
export const SORTABLE_FIELDS = BASE_COLUMNS.filter((c) => c.sortable).map((c) => c.key)

const DEFAULT_COLUMN_STATE: ColumnState = {
  visible: ['name', 'email', 'phone', 'status', 'temperature', 'tags'],
  order: ['name', 'email', 'phone', 'status', 'temperature', 'tags'],
  widths: {},
}

export function LeadsListClient({
  organizationId, currentUserId, leads, tags, owners, companies, savedViews, initialFilter, initialSort,
}: {
  organizationId: string
  currentUserId: string
  leads: Lead[]
  tags: Tag[]
  owners: Owner[]
  companies: Company[]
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
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [companyId, setCompanyId] = useState<string | null>(null)
  const [duplicates, setDuplicates] = useState<{ type: string; id: string; name: string }[]>([])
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
    router.push(`/leads?${params.toString()}`)
  }

  function handleSortChange(sort: { field: string; direction: 'asc' | 'desc' }) {
    const params = new URLSearchParams(searchParams.toString())
    params.set('sort', `${sort.field}:${sort.direction}`)
    router.push(`/leads?${params.toString()}`)
  }

  async function handleCheckDuplicates(nextEmail: string, nextPhone: string) {
    if (!nextEmail && !nextPhone) {
      setDuplicates([])
      return
    }
    const result = await checkDuplicates(organizationId, { email: nextEmail || undefined, phone: nextPhone || undefined })
    if (result.ok) setDuplicates(result.data)
  }

  function handleCreateSubmit(event: React.FormEvent) {
    event.preventDefault()
    setFormError('')
    startTransition(async () => {
      const result = await createLead(organizationId, {
        name, email: email || undefined, phone: phone || undefined, company_id: companyId,
      })
      if (!result.ok) {
        setFormError(result.message)
        return
      }
      setDrawerOpen(false)
      setName(''); setEmail(''); setPhone(''); setCompanyId(null); setDuplicates([])
      router.refresh()
    })
  }

  async function handleCreateCompany(companyName: string) {
    const result = await createCompany(organizationId, { name: companyName })
    if (!result.ok) throw new Error(result.message)
    router.refresh()
    return { id: result.data.id, name: result.data.name }
  }

  async function handleAttachTag(leadId: string, tagId: string) {
    const result = await attachTag('lead', leadId, tagId)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  async function handleDetachTag(leadId: string, tagId: string) {
    const result = await detachTag('lead', leadId, tagId)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  async function handleCreateTag(name: string) {
    const result = await createTag(organizationId, name)
    if (!result.ok) throw new Error(result.message)
    router.refresh()
    return result.data
  }

  async function handleSaveView() {
    const viewName = window.prompt('Nome da view')
    if (!viewName) return
    const result = await createSavedView(
      organizationId, currentUserId, 'lead', viewName,
      { filters: filter, columns: columnState, sort: initialSort } as never
    )
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  const columns: ColumnConfig[] = BASE_COLUMNS.map((column) => {
    if (column.key === 'name') {
      return {
        ...column,
        render: (row) => (
          <Link href={`/leads/${row.id}`} className="font-medium text-gray-900 hover:underline">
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
            onAttach={(tagId) => handleAttachTag(row.id as string, tagId)}
            onDetach={(tagId) => handleDetachTag(row.id as string, tagId)}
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
        <h1 className="text-lg font-semibold text-gray-900">Leads</h1>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setShowFilters((v) => !v)} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
            Filtros
          </button>
          <button type="button" onClick={handleSaveView} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
            Salvar view
          </button>
          <button
            type="button" onClick={() => setDrawerOpen(true)}
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover"
          >
            Novo lead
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
            const result = await bulkUpdateOwner('lead', selectedIds, ownerId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onAddTag={(tagId) => startTransition(async () => {
            const result = await bulkAddTag('lead', selectedIds, tagId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onRemoveTag={(tagId) => startTransition(async () => {
            const result = await bulkRemoveTag('lead', selectedIds, tagId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onDelete={() => startTransition(async () => {
            const result = await bulkDelete('lead', selectedIds)
            if (!result.ok) { setActionError(result.message); return }
            setSelectedIds([])
            setActionError('')
            router.refresh()
          })}
          onClearSelection={() => setSelectedIds([])}
        />
      )}

      {actionError && <p className="text-xs text-danger-600">{actionError}</p>}

      <EntityTable
        columns={columns}
        columnState={columnState}
        onColumnStateChange={setColumnState}
        rows={leads}
        getRowId={(row) => row.id as string}
        sort={initialSort}
        onSortChange={handleSortChange}
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        emptyState={<p className="text-sm text-gray-500">Você ainda não tem leads. Crie o primeiro para começar.</p>}
      />

      <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo lead</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateSubmit} className="space-y-3">
            <div>
              <label htmlFor="lead-name" className="mb-1 block text-xs text-gray-500">Nome</label>
              <input id="lead-name" required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="lead-email" className="mb-1 block text-xs text-gray-500">E-mail</label>
              <input
                id="lead-email" type="email" value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => handleCheckDuplicates(email, phone)}
                className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="lead-phone" className="mb-1 block text-xs text-gray-500">Telefone</label>
              <input
                id="lead-phone" value={phone}
                onChange={(e) => setPhone(e.target.value)}
                onBlur={() => handleCheckDuplicates(email, phone)}
                className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <span className="mb-1 block text-xs text-gray-500">Empresa</span>
              <CompanyCombobox
                availableCompanies={companies}
                selectedCompanyId={companyId}
                onSelect={setCompanyId}
                onCreateCompany={handleCreateCompany}
              />
            </div>

            {duplicates.length > 0 && (
              <p className="text-xs text-warning-700">
                Já existe um registro com este e-mail ou telefone: <strong>{duplicates.map((d) => d.name).join(', ')}</strong>
              </p>
            )}
            {formError && <p className="text-xs text-danger-600">{formError}</p>}

            <button type="submit" disabled={isPending} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
              {isPending ? 'Criando...' : 'Criar lead'}
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
