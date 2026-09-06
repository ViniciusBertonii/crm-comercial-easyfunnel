import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createTagWithClient, attachTagWithClient, detachTagWithClient } from '@/server/tags'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('tags: criar, anexar e remover', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string
  let leadAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`tagact-a-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`tagact-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'TagAct Org', org_slug: `tagact-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id
    const { data: lead } = await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead TagAct' }).select().single()
    leadAId = lead!.id
  })

  it('cria uma tag', async () => {
    const tag = await createTagWithClient(clientA as never, orgAId, 'Prioridade', '#b45309')
    expect(tag.name).toBe('Prioridade')
  })

  it('anexa e remove uma tag de um lead', async () => {
    const tag = await createTagWithClient(clientA as never, orgAId, 'Follow-up', '#12867c')
    await attachTagWithClient(clientA as never, 'lead', leadAId, tag.id)

    const { data: attached } = await clientA.from('lead_tags').select('*').eq('lead_id', leadAId).eq('tag_id', tag.id)
    expect(attached).toHaveLength(1)

    await detachTagWithClient(clientA as never, 'lead', leadAId, tag.id)
    const { data: detached } = await clientA.from('lead_tags').select('*').eq('lead_id', leadAId).eq('tag_id', tag.id)
    expect(detached).toEqual([])
  })
})
