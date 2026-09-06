import { describe, it, expect, beforeAll } from 'vitest'
import { takeIdentity, type TestIdentity } from '../helpers/supabase'

/**
 * Cenário que a RLS sozinha não cobre: um usuário que é membro de DUAS organizações reais. Todas
 * as linhas envolvidas são visíveis para ele, então nenhuma policy dispara — o que precisa impedir
 * a mistura é a validação da relação entre as duas pontas (a tag e o registro etiquetado; a linha
 * de valor e o registro dono). Por isso os dois usuários aqui não são "A vs. B": o usuário A está
 * nas duas organizações, que é o caso em que o furo aparecia.
 */
describe('escritas entre organizações em tags e campos personalizados', () => {
  let clientA: TestIdentity['client']
  let orgAId: string
  let orgBId: string
  let leadBId: string
  let contactBId: string
  let companyBId: string
  let tagAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    // De propósito UMA identidade só: o furo que este arquivo cobre é o de um usuário
    // membro de DUAS orgs (ver o comentário do describe). Não são "A vs. B".
    clientA = (await takeIdentity()).client

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'XOrg A', org_slug: `xorg-a-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id

    const { data: orgB, error: errB } = await clientA.rpc('create_organization', {
      org_name: 'XOrg B', org_slug: `xorg-b-${suffix}`,
    })
    if (errB) throw errB
    orgBId = (orgB as { id: string }).id

    const { data: tag, error: errTag } = await clientA
      .from('tags').insert({ organization_id: orgAId, name: 'Tag da Org A' }).select().single()
    if (errTag) throw errTag
    tagAId = tag.id

    const { data: lead } = await clientA
      .from('leads').insert({ organization_id: orgBId, name: 'Lead da Org B' }).select().single()
    leadBId = lead!.id
    const { data: contact } = await clientA
      .from('contacts').insert({ organization_id: orgBId, name: 'Contato da Org B' }).select().single()
    contactBId = contact!.id
    const { data: company } = await clientA
      .from('companies').insert({ organization_id: orgBId, name: 'Empresa da Org B' }).select().single()
    companyBId = company!.id
  })

  it('não é possível anexar uma tag da org A a um lead da org B', async () => {
    const { error } = await clientA.from('lead_tags').insert({ lead_id: leadBId, tag_id: tagAId })
    expect(error).not.toBeNull()
    const { data } = await clientA.from('lead_tags').select('*').eq('lead_id', leadBId)
    expect(data).toEqual([])
  })

  it('não é possível anexar uma tag da org A a um contato da org B', async () => {
    const { error } = await clientA.from('contact_tags').insert({ contact_id: contactBId, tag_id: tagAId })
    expect(error).not.toBeNull()
  })

  it('não é possível anexar uma tag da org A a uma empresa da org B', async () => {
    const { error } = await clientA.from('company_tags').insert({ company_id: companyBId, tag_id: tagAId })
    expect(error).not.toBeNull()
  })

  it('anexar uma tag da mesma organização continua funcionando', async () => {
    const { data: tagB } = await clientA
      .from('tags').insert({ organization_id: orgBId, name: 'Tag da Org B' }).select().single()
    const { error } = await clientA.from('lead_tags').insert({ lead_id: leadBId, tag_id: tagB!.id })
    expect(error).toBeNull()
  })

  it('não é possível gravar um valor de campo personalizado da org A num registro da org B', async () => {
    const { data: def } = await clientA
      .from('custom_field_definitions')
      .insert({ organization_id: orgAId, entity_type: 'lead', name: 'Campo da Org A', field_type: 'text' })
      .select().single()

    const { error } = await clientA.from('custom_field_values').insert({
      organization_id: orgAId, definition_id: def!.id, record_id: leadBId, value: 'valor' as never,
    })
    expect(error).not.toBeNull()

    const { data } = await clientA.from('custom_field_values').select('*').eq('record_id', leadBId)
    expect(data).toEqual([])
  })

  it('gravar um valor de campo personalizado no registro da própria organização continua funcionando', async () => {
    const { data: def } = await clientA
      .from('custom_field_definitions')
      .insert({ organization_id: orgBId, entity_type: 'lead', name: 'Campo da Org B', field_type: 'text' })
      .select().single()

    const { error } = await clientA.from('custom_field_values').insert({
      organization_id: orgBId, definition_id: def!.id, record_id: leadBId, value: 'valor' as never,
    })
    expect(error).toBeNull()
  })
})
