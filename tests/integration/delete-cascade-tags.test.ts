import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { deleteLeadWithClient } from '@/server/leads'
import { deleteContactWithClient } from '@/server/contacts'
import { deleteCompanyWithClient } from '@/server/companies'
import { createTagWithClient, attachTagWithClient } from '@/server/tags'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('excluir registro com tag anexada não viola activity_log.organization_id', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string
  let tagId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`delcascade-a-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`delcascade-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'DelCascade Org', org_slug: `delcascade-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id
    const tag = await createTagWithClient(clientA as never, orgAId, 'Tag Cascade')
    tagId = tag.id
  })

  it('exclui um lead com tag anexada sem erro', async () => {
    const { data: lead } = await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead Cascade' }).select().single()
    await attachTagWithClient(clientA as never, 'lead', lead!.id, tagId)
    await expect(deleteLeadWithClient(clientA as never, lead!.id)).resolves.not.toThrow()
  })

  it('exclui um contato com tag anexada sem erro', async () => {
    const { data: contact } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato Cascade' }).select().single()
    await attachTagWithClient(clientA as never, 'contact', contact!.id, tagId)
    await expect(deleteContactWithClient(clientA as never, contact!.id)).resolves.not.toThrow()
  })

  it('exclui uma empresa com tag anexada sem erro', async () => {
    const { data: company } = await clientA.from('companies').insert({ organization_id: orgAId, name: 'Empresa Cascade' }).select().single()
    await attachTagWithClient(clientA as never, 'company', company!.id, tagId)
    await expect(deleteCompanyWithClient(clientA as never, company!.id)).resolves.not.toThrow()
  })
})
