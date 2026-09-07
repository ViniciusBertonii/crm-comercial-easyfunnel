import { describe, it, expect } from 'vitest'
import { adminClient, takeIdentity } from '../helpers/supabase'

const admin = adminClient()

describe('extensão dos enums custom_field_entity e activity_event_type para negócios', () => {
  it('aceita entity_type "deal" em custom_field_definitions', async () => {
    const suffix = Date.now()
    const { client } = await takeIdentity()
    const { data: org, error: orgError } = await client.rpc('create_organization', {
      org_name: 'Enum Deal Org', org_slug: `enum-deal-org-${suffix}`,
    })
    if (orgError) throw orgError
    const orgId = (org as { id: string }).id

    const { data, error } = await client
      .from('custom_field_definitions')
      .insert({ organization_id: orgId, entity_type: 'deal', name: 'Ticket médio', field_type: 'currency' })
      .select()
      .single()

    expect(error).toBeNull()
    expect(data?.entity_type).toBe('deal')
  })

  it('aceita event_type "stage_changed" em activity_log', async () => {
    const suffix = Date.now()
    const { client } = await takeIdentity()
    const { data: org, error: orgError } = await client.rpc('create_organization', {
      org_name: 'Enum Stage Org', org_slug: `enum-stage-org-${suffix}`,
    })
    if (orgError) throw orgError
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'Lead Enum' }).select().single()

    // activity_log só aceita escrita de triggers (security definer) — usar o client admin (service
    // role) aqui contorna a RLS de propósito, só para confirmar que o Postgres aceita o novo valor
    // do enum. O trigger de verdade que grava 'stage_changed' é testado na Task 6.
    const { error } = await admin
      .from('activity_log')
      .insert({ organization_id: orgId, record_type: 'lead', record_id: lead!.id, event_type: 'stage_changed', payload: {} })

    expect(error).toBeNull()
  })
})
