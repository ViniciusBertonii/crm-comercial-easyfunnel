// tests/unit/company-detail-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { CompanyDetailClient } from '@/app/(app)/companies/[id]/company-detail-client'

vi.mock('@/server/notes.actions', () => ({
  createNote: vi.fn().mockResolvedValue({ ok: true, data: {} }), deleteNote: vi.fn(), togglePinNote: vi.fn(),
}))
vi.mock('@/server/custom-fields.actions', () => ({ upsertCustomFieldValue: vi.fn() }))
vi.mock('@/server/tags.actions', () => ({ createTag: vi.fn(), attachTag: vi.fn(), detachTag: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

const baseProps = {
  organizationId: 'org-1',
  currentUserId: 'user-1',
  company: { id: 'co1', name: 'Acme Ltda', domain: 'acme.com', tags: [] },
  contacts: [{ id: 'c1', name: 'João Lima', email: 'joao@teste.local' }],
  availableTags: [],
  activityLog: [],
  notes: [],
  customFieldDefinitions: [],
  customFieldValues: [],
}

describe('CompanyDetailClient', () => {
  it('mostra o nome da empresa e os contatos vinculados', () => {
    render(<CompanyDetailClient {...baseProps} />)
    expect(screen.getByText('Acme Ltda')).toBeInTheDocument()
    expect(screen.getByText('João Lima')).toBeInTheDocument()
  })

  it('sem contatos vinculados, mostra empty state', () => {
    render(<CompanyDetailClient {...baseProps} contacts={[]} />)
    expect(screen.getByText(/nenhum contato vinculado ainda/i)).toBeInTheDocument()
  })
})
