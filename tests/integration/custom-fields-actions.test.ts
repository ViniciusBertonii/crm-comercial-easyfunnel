import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createCustomFieldDefinitionWithClient,
  upsertCustomFieldValueWithClient,
  listCustomFieldValuesWithClient,
  deleteCustomFieldValueWithClient,
} from '@/server/custom-fields'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('custom fields: definições e valores via server functions', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string
  let leadAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`cfact-a-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`cfact-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'CFAct Org', org_slug: `cfact-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id
    const { data: lead } = await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead CFAct' }).select().single()
    leadAId = lead!.id
  })

  it('cria uma definição de custom field', async () => {
    const def = await createCustomFieldDefinitionWithClient(clientA as never, orgAId, {
      entity_type: 'lead', name: 'Orçamento estimado', field_type: 'currency',
    })
    expect(def.name).toBe('Orçamento estimado')
  })

  it('grava e lista o valor de um custom field para um registro', async () => {
    const def = await createCustomFieldDefinitionWithClient(clientA as never, orgAId, {
      entity_type: 'lead', name: 'Segmento', field_type: 'text',
    })
    await upsertCustomFieldValueWithClient(clientA as never, orgAId, def.id, leadAId, 'Varejo')

    const values = await listCustomFieldValuesWithClient(clientA as never, leadAId)
    const match = values.find((v) => v.definition_id === def.id)
    expect(match?.value).toBe('Varejo')
  })

  it('upsert de valor existente atualiza em vez de duplicar', async () => {
    const def = await createCustomFieldDefinitionWithClient(clientA as never, orgAId, {
      entity_type: 'lead', name: 'Prioridade Interna', field_type: 'checkbox',
    })
    await upsertCustomFieldValueWithClient(clientA as never, orgAId, def.id, leadAId, true)
    await upsertCustomFieldValueWithClient(clientA as never, orgAId, def.id, leadAId, false)

    const values = await listCustomFieldValuesWithClient(clientA as never, leadAId)
    const matches = values.filter((v) => v.definition_id === def.id)
    expect(matches).toHaveLength(1)
    expect(matches[0].value).toBe(false)
  })

  it('limpar um campo numérico remove a linha de valor em vez de gravar null', async () => {
    const def = await createCustomFieldDefinitionWithClient(clientA as never, orgAId, {
      entity_type: 'lead', name: 'Valor do contrato', field_type: 'number',
    })
    await upsertCustomFieldValueWithClient(clientA as never, orgAId, def.id, leadAId, 1500)

    // O caminho antigo (upsert de null) é rejeitado pelo trigger de tipo — a coluna é
    // `not null` e exige jsonb_typeof = 'number' para este tipo de campo.
    await expect(
      upsertCustomFieldValueWithClient(clientA as never, orgAId, def.id, leadAId, null)
    ).rejects.toThrow()

    await deleteCustomFieldValueWithClient(clientA as never, def.id, leadAId)
    const values = await listCustomFieldValuesWithClient(clientA as never, leadAId)
    expect(values.filter((v) => v.definition_id === def.id)).toHaveLength(0)
  })

  it('limpar um campo que nunca teve valor não é erro', async () => {
    const def = await createCustomFieldDefinitionWithClient(clientA as never, orgAId, {
      entity_type: 'lead', name: 'Campo Nunca Preenchido', field_type: 'number',
    })
    await expect(
      deleteCustomFieldValueWithClient(clientA as never, def.id, leadAId)
    ).resolves.toBeUndefined()
  })
})
