export type EntityType = 'lead' | 'contact' | 'company' | 'deal'

export function tableForEntity(type: EntityType): 'leads' | 'contacts' | 'companies' | 'deals' {
  if (type === 'lead') return 'leads'
  if (type === 'contact') return 'contacts'
  if (type === 'company') return 'companies'
  return 'deals'
}

export function tagJunctionForEntity(type: EntityType): 'lead_tags' | 'contact_tags' | 'company_tags' | 'deal_tags' {
  if (type === 'lead') return 'lead_tags'
  if (type === 'contact') return 'contact_tags'
  if (type === 'company') return 'company_tags'
  return 'deal_tags'
}

export function tagColumnForEntity(type: EntityType): 'lead_id' | 'contact_id' | 'company_id' | 'deal_id' {
  if (type === 'lead') return 'lead_id'
  if (type === 'contact') return 'contact_id'
  if (type === 'company') return 'company_id'
  return 'deal_id'
}
