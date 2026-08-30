import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

const DEMO_ORG_NAME = 'Steel Fit Academias'
const DEMO_ORG_SLUG = 'steel-fit-academias'

const DEMO_USERS: { email: string; fullName: string; role: 'admin' | 'gestor' | 'vendedor' }[] = [
  { email: 'carla.mendes@steelfit.demo', fullName: 'Carla Mendes', role: 'admin' },
  { email: 'rafael.souza@steelfit.demo', fullName: 'Rafael Souza', role: 'gestor' },
  { email: 'juliana.alves@steelfit.demo', fullName: 'Juliana Alves', role: 'vendedor' },
  { email: 'thiago.lima@steelfit.demo', fullName: 'Thiago Lima', role: 'vendedor' },
  { email: 'bianca.rocha@steelfit.demo', fullName: 'Bianca Rocha', role: 'vendedor' },
]

const DEFAULT_STAGES = [
  'Novo Lead', 'Contato realizado', 'Qualificado', 'Reunião agendada',
  'Proposta enviada', 'Negociação', 'Fechado ganho', 'Fechado perdido',
]

export async function runSeed(admin: SupabaseClient<Database>) {
  const { data: existingOrg } = await admin
    .from('organizations')
    .select('id')
    .eq('slug', DEMO_ORG_SLUG)
    .maybeSingle()

  if (existingOrg) {
    return { organizationId: existingOrg.id, created: false }
  }

  const { data: organization, error: orgError } = await admin
    .from('organizations')
    .insert({ name: DEMO_ORG_NAME, slug: DEMO_ORG_SLUG })
    .select()
    .single()
  if (orgError) throw orgError

  for (const demoUser of DEMO_USERS) {
    const { data: createdUser, error: userError } = await admin.auth.admin.createUser({
      email: demoUser.email,
      password: 'demo-senha-123',
      email_confirm: true,
      user_metadata: { full_name: demoUser.fullName },
    })
    if (userError) throw userError

    const { error: membershipError } = await admin.from('memberships').insert({
      organization_id: organization.id,
      user_id: createdUser.user.id,
      role: demoUser.role,
    })
    if (membershipError) throw membershipError
  }

  const { data: pipeline, error: pipelineError } = await admin
    .from('pipelines')
    .insert({ organization_id: organization.id, name: 'Vendas' })
    .select()
    .single()
  if (pipelineError) throw pipelineError

  const { error: stagesError } = await admin.from('pipeline_stages').insert(
    DEFAULT_STAGES.map((name, index) => ({ pipeline_id: pipeline.id, name, position: index }))
  )
  if (stagesError) throw stagesError

  return { organizationId: organization.id, created: true }
}
