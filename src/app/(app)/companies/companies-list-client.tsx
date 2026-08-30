'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { EntityTable, type ColumnConfig, type ColumnState } from '@/components/entity-table/entity-table'
import { BulkActionBar } from '@/components/entity-table/bulk-action-bar'
import { TagPicker } from '@/components/tags/tag-picker'
import { createCompany } from '@/server/companies.actions'
import { createTag, attachTag, detachTag } from '@/server/tags.actions'
import { bulkUpdateOwner, bulkAddTag, bulkRemoveTag, bulkDelete } from '@/server/bulk-actions.actions'

type Tag = { id: string; name: string; color: string }
type Owner = { id: string; name: string }
type Company = { id: string; name: string; domain: string | null; segment: string | null; owner_id: string | null; tags: Tag[] }

const BASE_COLUMNS: Omit<ColumnConfig, 'render'>[] = [
  { key: 'name', label: 'Nome', sortable: true },
  { key: 'domain', label: 'Domínio' },
  { key: 'segment', label: 'Segmento' },
  { key: 'tags', label: 'Tags' },
]

const DEFAULT_COLUMN_STATE: ColumnState = {
  visible: ['name', 'domain', 'segment', 'tags'], order: ['name', 'domain', 'segment', 'tags'], widths: {},
}

export function CompaniesListClient({
  organizationId, companies, tags, owners, initialSort,
}: {
  organizationId: string
  companies: Company[]
  tags: Tag[]
  owners: Owner[]
  initialSort: { field: string; direction: 'asc' | 'desc' }
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()
  const [columnState, setColumnState] = useState<ColumnState>(DEFAULT_COLUMN_STATE)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [drawerOpen, setDrawerOpen] = useState(searchParams.get('new') === '1')
  const [name, setName] = useState('')
  const [domain, setDomain] = useState('')
  const [formError, setFormError] = useState('')
  const [actionError, setActionError] = useState('')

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
          <Link href={`/companies/${row.id}`} className="font-medium text-gray-900 hover:underline">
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
        <h1 className="text-lg font-semibold text-gray-900">Empresas</h1>
        <button type="button" onClick={() => setDrawerOpen(true)} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
          Nova empresa
        </button>
      </div>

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

      {actionError && <p className="text-xs text-danger-600">{actionError}</p>}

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
        emptyState={<p className="text-sm text-gray-500">Você ainda não tem empresas cadastradas.</p>}
      />

      <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova empresa</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateSubmit} className="space-y-3">
            <div>
              <label htmlFor="company-name" className="mb-1 block text-xs text-gray-500">Nome</label>
              <input id="company-name" required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="company-domain" className="mb-1 block text-xs text-gray-500">Domínio</label>
              <input id="company-domain" value={domain} onChange={(e) => setDomain(e.target.value)} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm" />
            </div>
            {formError && <p className="text-xs text-danger-600">{formError}</p>}
            <button type="submit" disabled={isPending} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
              {isPending ? 'Criando...' : 'Criar empresa'}
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
