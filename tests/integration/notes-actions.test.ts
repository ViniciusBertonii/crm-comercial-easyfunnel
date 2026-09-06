import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createNoteWithClient, updateNoteWithClient, deleteNoteWithClient,
  togglePinNoteWithClient, listNotesWithClient,
} from '@/server/notes'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('notes: CRUD via server functions', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string
  let leadAId: string
  let authorId: string

  beforeAll(async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`noteact-a-${suffix}@teste.local`, 'senha-teste-123')
    authorId = user.id
    clientA = await signIn(`noteact-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'NoteAct Org', org_slug: `noteact-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id
    const { data: lead } = await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead NoteAct' }).select().single()
    leadAId = lead!.id
  })

  it('cria, edita, fixa e exclui uma nota', async () => {
    const note = await createNoteWithClient(clientA as never, orgAId, 'lead', leadAId, authorId, 'Primeira nota')
    expect(note.content).toBe('Primeira nota')
    expect(note.pinned).toBe(false)

    const updated = await updateNoteWithClient(clientA as never, note.id, 'Nota editada')
    expect(updated.content).toBe('Nota editada')

    const pinned = await togglePinNoteWithClient(clientA as never, note.id, true)
    expect(pinned.pinned).toBe(true)

    await deleteNoteWithClient(clientA as never, note.id)
    const remaining = await listNotesWithClient(clientA as never, leadAId)
    expect(remaining.find((n) => n.id === note.id)).toBeUndefined()
  })
})
