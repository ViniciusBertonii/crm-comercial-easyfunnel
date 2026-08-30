export type EntityType = 'lead' | 'contact' | 'company'

export function tableForEntity(type: EntityType): 'leads' | 'contacts' | 'companies' {
  return type === 'lead' ? 'leads' : type === 'contact' ? 'contacts' : 'companies'
}

export function tagJunctionForEntity(type: EntityType): 'lead_tags' | 'contact_tags' | 'company_tags' {
  return type === 'lead' ? 'lead_tags' : type === 'contact' ? 'contact_tags' : 'company_tags'
}

export function tagColumnForEntity(type: EntityType): 'lead_id' | 'contact_id' | 'company_id' {
  return type === 'lead' ? 'lead_id' : type === 'contact' ? 'contact_id' : 'company_id'
}
