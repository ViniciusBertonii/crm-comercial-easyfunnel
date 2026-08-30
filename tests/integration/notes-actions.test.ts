import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createNoteWithClient, updateNoteWithClient, deleteNoteWithClient,
  togglePinNoteWithClient, listNotesWithClient,
} from '@/server/notes'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}

async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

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
