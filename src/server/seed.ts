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

  const userIdsByEmail: Record<string, string> = {}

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

    userIdsByEmail[demoUser.email] = createdUser.user.id
  }

  const { data: pipeline, error: pipelineError } = await admin
    .from('pipelines')
    .insert({ organization_id: organization.id, name: 'Vendas' })
    .select()
    .single()
  if (pipelineError) throw pipelineError

  // Índices 6 ("Fechado ganho") e 7 ("Fechado perdido") de DEFAULT_STAGES precisam do stage_type
  // certo — sem isso nenhuma automação deal_won/deal_lost dispararia para a org de demonstração
  // (gap pré-existente desde a Fase 2, nunca notado porque nada dependia disso até agora).
  const STAGE_TYPE_BY_INDEX: Record<number, 'open' | 'won' | 'lost'> = { 6: 'won', 7: 'lost' }
  const { data: stages, error: stagesError } = await admin.from('pipeline_stages').insert(
    DEFAULT_STAGES.map((name, index) => ({
      pipeline_id: pipeline.id, name, position: index, stage_type: STAGE_TYPE_BY_INDEX[index] ?? 'open',
    }))
  ).select()
  if (stagesError) throw stagesError

  const juliana = userIdsByEmail['juliana.alves@steelfit.demo']
  const thiago = userIdsByEmail['thiago.lima@steelfit.demo']

  const { data: contacts, error: contactsError } = await admin.from('contacts').insert([
    { organization_id: organization.id, name: 'Marina Prado', email: 'marina.prado@exemplo.com', phone: '+55 41 99888-1020', owner_id: juliana },
    { organization_id: organization.id, name: 'Eduardo Nunes', email: 'eduardo.nunes@exemplo.com', phone: '+55 41 99777-3040', owner_id: juliana },
    { organization_id: organization.id, name: 'Patrícia Gomes', email: 'patricia.gomes@exemplo.com', phone: '+55 41 99666-5060', owner_id: thiago },
  ]).select()
  if (contactsError) throw contactsError

  const { data: leads, error: leadsError } = await admin.from('leads').insert([
    { organization_id: organization.id, name: 'Rodrigo Castro', email: 'rodrigo.castro@exemplo.com', phone: '+55 41 99555-7080', owner_id: thiago },
    { organization_id: organization.id, name: 'Aline Ferreira', email: 'aline.ferreira@exemplo.com', phone: '+55 41 99444-9010', owner_id: juliana },
  ]).select()
  if (leadsError) throw leadsError

  const { data: lossReason, error: lossReasonError } = await admin.from('loss_reasons').insert({
    organization_id: organization.id, label: 'Preço muito alto',
  }).select().single()
  if (lossReasonError) throw lossReasonError

  const stageByName = Object.fromEntries(stages!.map((s) => [s.name, s]))
  const dealsPlan = [
    { title: 'Academia Zona Sul — plano anual', stageName: 'Novo Lead', contactId: contacts![0].id, ownerId: juliana, value: 4800, daysInStage: 12 },
    { title: 'Studio Fit — 20 matrículas', stageName: 'Qualificado', contactId: contacts![1].id, ownerId: juliana, value: 12000, daysInStage: 2 },
    { title: 'Personal Center — parceria', stageName: 'Fechado ganho', contactId: contacts![2].id, ownerId: thiago, value: 6500, daysInStage: 1 },
    { title: 'Box CrossFit Norte — proposta recusada', stageName: 'Fechado perdido', contactId: contacts![0].id, ownerId: thiago, value: 3000, daysInStage: 5 },
  ]

  const deals: { id: string; title: string }[] = []
  for (const d of dealsPlan) {
    const stage = stageByName[d.stageName]
    const enteredAt = new Date(Date.now() - d.daysInStage * 86_400_000).toISOString()
    const { data: deal, error: dealError } = await admin.from('deals').insert({
      organization_id: organization.id, title: d.title, pipeline_id: pipeline.id, stage_id: stage.id,
      contact_id: d.contactId, owner_id: d.ownerId, value: d.value, stage_entered_at: enteredAt,
      loss_reason_id: stage.stage_type === 'lost' ? lossReason.id : null,
      closed_at: stage.stage_type === 'won' || stage.stage_type === 'lost' ? enteredAt : null,
    }).select().single()
    if (dealError) throw dealError
    deals.push(deal!)
  }

  const { data: reativarTag, error: tagError } = await admin.from('tags').insert({
    organization_id: organization.id, name: 'Reativar', color: '#dc2626',
  }).select().single()
  if (tagError) throw tagError

  const carla = userIdsByEmail['carla.mendes@steelfit.demo']
  const rafael = userIdsByEmail['rafael.souza@steelfit.demo']

  const AUTOMATIONS_PLAN = [
    {
      name: 'Lead novo → tarefa de contato + alerta',
      triggerType: 'lead_created' as const,
      triggerConfig: {},
      graph: {
        nodes: [
          { id: 't', type: 'trigger', position: { x: 250, y: 0 }, data: {} },
          { id: 'a1', type: 'action', position: { x: 100, y: 150 }, data: { actionType: 'create_task', params: { title: 'Ligar para o lead recém-chegado', type: 'call', dueInDays: 1 } } },
          { id: 'a2', type: 'action', position: { x: 400, y: 150 }, data: { actionType: 'create_alert', params: { recipientId: juliana, title: 'Novo lead! Responda rápido' } } },
        ],
        edges: [{ id: 'e1', source: 't', target: 'a1' }, { id: 'e2', source: 't', target: 'a2' }],
      },
    },
    {
      name: 'Negócio parado 7 dias → redistribui ou marca pra reativar',
      triggerType: 'deal_idle' as const,
      triggerConfig: { idle_days: 7 },
      graph: {
        nodes: [
          { id: 't', type: 'trigger', position: { x: 250, y: 0 }, data: {} },
          { id: 'c1', type: 'condition', position: { x: 250, y: 150 }, data: { field: 'record.value', operator: 'gt', value: 5000 } },
          { id: 'a1', type: 'action', position: { x: 100, y: 300 }, data: { actionType: 'reassign', params: { mode: 'round_robin', memberIds: [carla, rafael] } } },
          { id: 'a2', type: 'action', position: { x: 400, y: 300 }, data: { actionType: 'add_tag', params: { tagId: reativarTag.id } } },
        ],
        edges: [
          { id: 'e1', source: 't', target: 'c1' },
          { id: 'e2', source: 'c1', target: 'a1', sourceHandle: 'true' },
          { id: 'e3', source: 'c1', target: 'a2', sourceHandle: 'false' },
        ],
      },
    },
    {
      name: 'Negócio ganho → onboarding',
      triggerType: 'deal_won' as const,
      triggerConfig: {},
      graph: {
        nodes: [
          { id: 't', type: 'trigger', position: { x: 250, y: 0 }, data: {} },
          { id: 'a1', type: 'action', position: { x: 100, y: 150 }, data: { actionType: 'create_task', params: { title: 'Iniciar onboarding do cliente', type: 'meeting', dueInDays: 2 } } },
          { id: 'a2', type: 'action', position: { x: 400, y: 150 }, data: { actionType: 'log_activity', params: { activityType: 'note', result: 'Negócio fechado — cliente pronto pra onboarding' } } },
        ],
        edges: [{ id: 'e1', source: 't', target: 'a1' }, { id: 'e2', source: 't', target: 'a2' }],
      },
    },
  ]

  const automations: { id: string; name: string }[] = []
  for (const a of AUTOMATIONS_PLAN) {
    const { data: automation, error: automationError } = await admin.from('automations').insert({
      organization_id: organization.id, name: a.name, trigger_type: a.triggerType,
      trigger_config: a.triggerConfig, graph: a.graph, created_by: carla,
    }).select().single()
    if (automationError) throw automationError
    automations.push(automation!)
  }

  const wonDeal = deals.find((d) => d.title.startsWith('Personal Center'))!
  const { error: runError } = await admin.from('automation_runs').insert({
    organization_id: organization.id, automation_id: automations[2].id, record_type: 'deal', record_id: wonDeal.id,
    root_event_id: crypto.randomUUID(), status: 'success',
    path: [
      { node_id: 'a1', action_type: 'create_task', result: 'success' },
      { node_id: 'a2', action_type: 'log_activity', result: 'success' },
    ],
  })
  if (runError) throw runError

  const { error: notificationsError } = await admin.from('notifications').insert([
    { organization_id: organization.id, recipient_id: juliana, type: 'automation_alert', title: 'Novo lead! Responda rápido', is_read: false },
    { organization_id: organization.id, recipient_id: carla, type: 'task_due', title: 'Tarefa vencendo hoje: Iniciar onboarding do cliente', is_read: false },
    { organization_id: organization.id, recipient_id: carla, type: 'assigned_to_record', title: 'Você foi atribuído a um registro', is_read: true },
  ])
  if (notificationsError) throw notificationsError

  const dayMs = 86_400_000
  const now = Date.now()
  type SeedConv = {
    subject: { contact_id: string } | { lead_id: string }
    channel: Database['public']['Enums']['conversation_channel']
    assignee_id: string
    messages: { direction: Database['public']['Enums']['message_direction']; body: string; author_id: string | null; daysAgo: number }[]
  }

  const plan: SeedConv[] = [
    {
      subject: { contact_id: contacts![0].id }, channel: 'whatsapp', assignee_id: juliana,
      messages: [
        { direction: 'outbound', body: 'Oi Marina! Aqui é a Juliana da Steel Fit. Tudo bem?', author_id: juliana, daysAgo: 6 },
        { direction: 'inbound', body: 'Oi Juliana! Tudo e você? Queria saber dos planos.', author_id: null, daysAgo: 6 },
        { direction: 'outbound', body: 'Temos o trimestral e o anual. Te mando os valores?', author_id: juliana, daysAgo: 5 },
        { direction: 'inbound', body: 'Pode mandar!', author_id: null, daysAgo: 5 },
        { direction: 'outbound', body: 'Enviado por e-mail agora. Qualquer dúvida me chama.', author_id: juliana, daysAgo: 2 },
      ],
    },
    {
      subject: { contact_id: contacts![1].id }, channel: 'email', assignee_id: juliana,
      messages: [
        { direction: 'outbound', body: 'Eduardo, segue a proposta em anexo. Validade de 7 dias.', author_id: juliana, daysAgo: 4 },
        { direction: 'inbound', body: 'Recebido. Vou analisar com meu sócio e retorno.', author_id: null, daysAgo: 3 },
      ],
    },
    {
      subject: { contact_id: contacts![2].id }, channel: 'instagram_dm', assignee_id: thiago,
      messages: [
        { direction: 'inbound', body: 'Vi o post de vocês, ainda tem a promo de matrícula?', author_id: null, daysAgo: 2 },
        { direction: 'outbound', body: 'Tem sim! Vai até sexta. Quer que eu reserve pra você?', author_id: thiago, daysAgo: 2 },
        { direction: 'inbound', body: 'Quero!', author_id: null, daysAgo: 1 },
      ],
    },
    {
      subject: { lead_id: leads![0].id }, channel: 'whatsapp', assignee_id: thiago,
      messages: [
        { direction: 'outbound', body: 'Rodrigo, tudo certo? Você preencheu o formulário no site.', author_id: thiago, daysAgo: 3 },
        { direction: 'inbound', body: 'Isso! Queria treinar de manhã, vocês abrem cedo?', author_id: null, daysAgo: 3 },
        { direction: 'outbound', body: 'Abrimos 6h todos os dias úteis.', author_id: thiago, daysAgo: 3 },
        { direction: 'inbound', body: 'Perfeito, vou passar aí amanhã pra conhecer.', author_id: null, daysAgo: 1 },
      ],
    },
  ]

  for (const conv of plan) {
    const { data: createdConversation, error: conversationError } = await admin.from('conversations').insert({
      organization_id: organization.id,
      ...conv.subject,
      channel: conv.channel,
      assignee_id: conv.assignee_id,
    }).select().single()
    if (conversationError) throw conversationError

    for (const m of conv.messages) {
      const { error: messageError } = await admin.from('messages').insert({
        organization_id: organization.id,
        conversation_id: createdConversation!.id,
        direction: m.direction,
        body: m.body,
        author_id: m.author_id,
        sent_at: new Date(now - m.daysAgo * dayMs).toISOString(),
      })
      if (messageError) throw messageError
    }
  }

  return { organizationId: organization.id, created: true }
}
