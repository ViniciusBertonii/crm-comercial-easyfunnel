import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { AutomationGraph, AutomationTriggerType } from '@/lib/automation-graph'
import { graphToSteps } from '@/lib/automations/graph-to-steps'
import { validateSteps, type AutomationStepList } from '@/lib/automations/steps'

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

// Posições 0..5 (etapas "open") ganham probabilidade crescente; won/lost são fixas.
const STAGE_PROBABILITY_BY_INDEX: Record<number, number> = {
  0: 10, 1: 25, 2: 45, 3: 60, 4: 75, 5: 90, 6: 100, 7: 0,
}

export async function runSeed(admin: SupabaseClient<Database>) {
  const { data: existingOrg } = await admin
    .from('organizations')
    .select('id')
    .eq('slug', DEMO_ORG_SLUG)
    .maybeSingle()

  if (existingOrg) {
    // Org de demo já existe (rodadas anteriores do seed, antes da Fase 7, ou uma
    // segunda chamada). As entidades da Fase 7 (equipes, probabilidade por etapa,
    // negócios históricos, metas) são adicionadas aqui de forma idempotente —
    // cada passo confere o que já existe antes de inserir.
    await ensureFase7Demo(admin, existingOrg.id)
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

  // Cada automação do seed grava `graph` (formato antigo, Fase 6) e `steps`
  // (formato novo da Fase 9.1 — a lista que o motor de fato executa). Para as
  // automações que cabem no grafo, `steps` é derivado de `graph` via
  // `graphToSteps`, o mesmo conversor usado pela migração de dados real — não
  // duplicamos a lógica de conversão aqui.
  //
  // A 4ª automação ("Lead sem resposta") usa `wait`, um tipo de passo que só
  // existe no formato novo (o editor de grafo da Fase 6 não tem nó de
  // espera). Para ela, `steps` é escrito à mão e `graph` é um grafo só-gatilho
  // — inválido como representação fiel do fluxo, mas suficiente para
  // satisfazer a coluna `graph` (ainda `not null`) até ela sair do schema
  // numa fase futura. `steps`, não `graph`, é a fonte da verdade que o motor
  // lê; ver README.
  type AutomationPlanItem = {
    name: string
    triggerType: AutomationTriggerType
    triggerConfig: Record<string, unknown>
    graph: AutomationGraph
    steps?: AutomationStepList
  }

  const AUTOMATIONS_PLAN: AutomationPlanItem[] = [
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
    {
      name: 'Lead sem resposta → espera 2 dias e cobra retorno',
      triggerType: 'lead_created' as const,
      triggerConfig: {},
      // Só-gatilho de propósito — ver comentário acima de AUTOMATIONS_PLAN.
      graph: { nodes: [{ id: 't', type: 'trigger', position: { x: 250, y: 0 }, data: {} }], edges: [] },
      steps: [
        {
          id: 'w1', order: 0, name: 'Aguardar 2 dias', type: 'wait',
          attributes: { mode: 'duration', value: 2, unit: 'days' },
        },
        {
          id: 'a1', order: 1, name: 'Cobrar retorno do lead', type: 'create_task',
          attributes: { title: 'Lead não respondeu em 2 dias — cobrar retorno', type: 'call', dueInDays: 0 },
        },
      ] as AutomationStepList,
    },
  ]

  const automations: { id: string; name: string }[] = []
  for (const a of AUTOMATIONS_PLAN) {
    // `steps` é sempre derivado por (ou validado contra, quando escrito à mão)
    // o mesmo `validateSteps` que o motor usa para ler — cinto e suspensório,
    // igual ao script de migração (`scripts/migrate-graph-to-steps.ts`).
    const stepsCandidatos = a.steps ?? (() => {
      const convertido = graphToSteps(a.graph)
      if (!convertido.ok) {
        throw new Error(`Seed: falha ao converter automação "${a.name}" para steps: ${convertido.reason}`)
      }
      return convertido.steps
    })()
    const validado = validateSteps(stepsCandidatos)
    if (!validado.valid) {
      throw new Error(`Seed: steps inválidos para automação "${a.name}": ${validado.errors.join('; ')}`)
    }

    const { data: automation, error: automationError } = await admin.from('automations').insert({
      organization_id: organization.id, name: a.name, trigger_type: a.triggerType,
      trigger_config: a.triggerConfig as never, graph: a.graph as never, steps: validado.steps as never, created_by: carla,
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

    // Um offset incremental por mensagem (não só `daysAgo`) garante `sent_at` estritamente
    // crescente dentro da conversa mesmo quando várias mensagens do plano compartilham o mesmo
    // `daysAgo` — sem isso a ordem da thread não é determinística (empates resolvidos só pela
    // ordem física de retorno da query). O incremento (1 min) é pequeno o bastante pra nunca
    // inverter a ordem entre grupos de `daysAgo` diferentes.
    for (const [index, m] of conv.messages.entries()) {
      const { error: messageError } = await admin.from('messages').insert({
        organization_id: organization.id,
        conversation_id: createdConversation!.id,
        direction: m.direction,
        body: m.body,
        author_id: m.author_id,
        sent_at: new Date(now - m.daysAgo * dayMs + index * 60_000).toISOString(),
      })
      if (messageError) throw messageError
    }
  }

  await ensureFase7Demo(admin, organization.id)

  return { organizationId: organization.id, created: true }
}

// ---------------------------------------------------------------------------
// Fase 7 (Relatórios): equipes, probabilidade por etapa, negócios históricos
// (com deal_stage_history rico para ~4 deals) e metas de demonstração.
//
// Chamada tanto na criação da org quanto quando a org já existe (backfill) —
// por isso cada passo é "check-then-insert": confere o que já está lá antes
// de escrever, para poder rodar várias vezes sem duplicar nada.
// ---------------------------------------------------------------------------

const DEMO_TEAMS: { name: string; memberEmails: string[] }[] = [
  { name: 'SDR', memberEmails: ['juliana.alves@steelfit.demo'] },
  { name: 'Closers', memberEmails: ['thiago.lima@steelfit.demo', 'bianca.rocha@steelfit.demo'] },
]

const EXTRA_LOSS_REASON_LABELS = ['Sem orçamento no momento', 'Escolheu concorrente']

const EXTRA_CONTACTS: { name: string; email: string; phone: string }[] = [
  { name: 'Fernanda Costa', email: 'fernanda.costa@exemplo.com', phone: '+55 41 99333-1122' },
  { name: 'Gustavo Ramos', email: 'gustavo.ramos@exemplo.com', phone: '+55 41 99222-3344' },
  { name: 'Larissa Tavares', email: 'larissa.tavares@exemplo.com', phone: '+55 41 99111-5566' },
  { name: 'Bruno Azevedo', email: 'bruno.azevedo@exemplo.com', phone: '+55 41 99888-7788' },
  { name: 'Camila Duarte', email: 'camila.duarte@exemplo.com', phone: '+55 41 99777-9900' },
  { name: 'Diego Martins', email: 'diego.martins@exemplo.com', phone: '+55 41 99666-1234' },
]

const DEAL_SOURCES: (string | null)[] = ['Instagram', 'Indicação', 'Site', 'Google Ads', null]

async function ensureFase7Demo(admin: SupabaseClient<Database>, organizationId: string) {
  const day = 86_400_000
  const now = Date.now()

  const { data: demoProfiles, error: demoProfilesError } = await admin
    .from('profiles')
    .select('id, email')
    .in('email', DEMO_USERS.map((u) => u.email))
  if (demoProfilesError) throw demoProfilesError

  const userIdsByEmail: Record<string, string> = Object.fromEntries(
    (demoProfiles ?? []).map((p) => [p.email, p.id])
  )
  const juliana = userIdsByEmail['juliana.alves@steelfit.demo']
  const thiago = userIdsByEmail['thiago.lima@steelfit.demo']
  const bianca = userIdsByEmail['bianca.rocha@steelfit.demo']
  const carla = userIdsByEmail['carla.mendes@steelfit.demo']

  const { data: pipeline, error: pipelineError } = await admin
    .from('pipelines').select('id').eq('organization_id', organizationId).limit(1).single()
  if (pipelineError) throw pipelineError

  const { data: stages, error: stagesError } = await admin
    .from('pipeline_stages').select('id, name, position, stage_type, probability').eq('pipeline_id', pipeline.id)
  if (stagesError) throw stagesError
  const stageByName = Object.fromEntries(stages!.map((s) => [s.name, s]))

  // --- Probabilidade por etapa -------------------------------------------------
  for (const stage of stages!) {
    const target = STAGE_PROBABILITY_BY_INDEX[stage.position]
    if (target === undefined || stage.probability === target) continue
    const { error } = await admin.from('pipeline_stages').update({ probability: target }).eq('id', stage.id)
    if (error) throw error
  }

  // --- Equipes -------------------------------------------------------------
  const { data: existingTeams, error: existingTeamsError } = await admin
    .from('teams').select('id, name').eq('organization_id', organizationId)
  if (existingTeamsError) throw existingTeamsError
  const teamIdByName: Record<string, string> = Object.fromEntries((existingTeams ?? []).map((t) => [t.name, t.id]))

  for (const team of DEMO_TEAMS) {
    let teamId = teamIdByName[team.name]
    if (!teamId) {
      const { data: createdTeam, error: teamError } = await admin
        .from('teams').insert({ organization_id: organizationId, name: team.name }).select().single()
      if (teamError) throw teamError
      teamId = createdTeam!.id
      teamIdByName[team.name] = teamId
    }

    const { data: existingMembers, error: existingMembersError } = await admin
      .from('team_members').select('user_id').eq('team_id', teamId)
    if (existingMembersError) throw existingMembersError
    const existingMemberIds = new Set((existingMembers ?? []).map((m) => m.user_id))

    for (const email of team.memberEmails) {
      const userId = userIdsByEmail[email]
      if (!userId || existingMemberIds.has(userId)) continue
      const { error: memberError } = await admin.from('team_members').insert({ team_id: teamId, user_id: userId })
      if (memberError) throw memberError
    }
  }

  // --- Motivos de perda extras -----------------------------------------------
  const { data: existingLossReasons, error: existingLossReasonsError } = await admin
    .from('loss_reasons').select('id, label').eq('organization_id', organizationId)
  if (existingLossReasonsError) throw existingLossReasonsError
  const lossReasonIdByLabel: Record<string, string> = Object.fromEntries((existingLossReasons ?? []).map((l) => [l.label, l.id]))

  for (const label of EXTRA_LOSS_REASON_LABELS) {
    if (lossReasonIdByLabel[label]) continue
    const { data: created, error } = await admin
      .from('loss_reasons').insert({ organization_id: organizationId, label }).select().single()
    if (error) throw error
    lossReasonIdByLabel[label] = created!.id
  }
  const primeiroMotivoPerda = (existingLossReasons ?? [])[0]?.id ?? Object.values(lossReasonIdByLabel)[0]

  // --- Contatos extras (para os negócios históricos) --------------------------
  const { data: existingContacts, error: existingContactsError } = await admin
    .from('contacts').select('id, email').eq('organization_id', organizationId)
  if (existingContactsError) throw existingContactsError
  const contactIdByEmail: Record<string, string> = Object.fromEntries(
    (existingContacts ?? []).filter((c) => c.email).map((c) => [c.email as string, c.id])
  )

  const owners = [juliana, thiago, bianca]
  for (let i = 0; i < EXTRA_CONTACTS.length; i++) {
    const c = EXTRA_CONTACTS[i]
    if (contactIdByEmail[c.email]) continue
    const { data: created, error } = await admin.from('contacts').insert({
      organization_id: organizationId, name: c.name, email: c.email, phone: c.phone,
      owner_id: owners[i % owners.length],
    }).select().single()
    if (error) throw error
    contactIdByEmail[c.email] = created!.id
  }

  // --- Negócios históricos ------------------------------------------------
  // Espalhados nos últimos 90 dias; ~4 com histórico de etapas rico
  // (deal_stage_history com múltiplas transições), o resto com uma etapa
  // final única (o trigger de deals já cria a linha de histórico aberta).
  type HistoricalDealPlan = {
    title: string
    finalStageName: string
    ownerId: string
    contactEmail: string
    value: number
    source: string | null
    createdDaysAgo: number
    closedDaysAgo?: number
    expectedCloseInDays?: number
    probability?: number
    lossLabel?: string
    richHistory?: { stageName: string; daysAgo: number }[]
  }

  const historicalDeals: HistoricalDealPlan[] = [
    {
      title: 'Fit Express — franquia bairro novo', finalStageName: 'Fechado ganho', ownerId: juliana,
      contactEmail: EXTRA_CONTACTS[0].email, value: 9800, source: 'Indicação', createdDaysAgo: 58, closedDaysAgo: 5,
      richHistory: [
        { stageName: 'Novo Lead', daysAgo: 58 },
        { stageName: 'Contato realizado', daysAgo: 50 },
        { stageName: 'Qualificado', daysAgo: 40 },
        { stageName: 'Reunião agendada', daysAgo: 28 },
        { stageName: 'Proposta enviada', daysAgo: 18 },
        { stageName: 'Negociação', daysAgo: 10 },
        { stageName: 'Fechado ganho', daysAgo: 5 },
      ],
    },
    {
      title: 'Corpo em Forma — plano corporativo', finalStageName: 'Fechado ganho', ownerId: thiago,
      contactEmail: EXTRA_CONTACTS[1].email, value: 15200, source: 'Site', createdDaysAgo: 45, closedDaysAgo: 3,
      richHistory: [
        { stageName: 'Novo Lead', daysAgo: 45 },
        { stageName: 'Qualificado', daysAgo: 35 },
        { stageName: 'Proposta enviada', daysAgo: 15 },
        { stageName: 'Fechado ganho', daysAgo: 3 },
      ],
    },
    {
      title: 'Vida Ativa — turma matinal', finalStageName: 'Fechado perdido', ownerId: bianca,
      contactEmail: EXTRA_CONTACTS[2].email, value: 5400, source: 'Google Ads', createdDaysAgo: 40, closedDaysAgo: 12,
      lossLabel: 'Sem orçamento no momento',
      richHistory: [
        { stageName: 'Novo Lead', daysAgo: 40 },
        { stageName: 'Contato realizado', daysAgo: 32 },
        { stageName: 'Qualificado', daysAgo: 25 },
        { stageName: 'Fechado perdido', daysAgo: 12 },
      ],
    },
    {
      title: 'Ritmo Livre — matrícula família', finalStageName: 'Negociação', ownerId: juliana,
      contactEmail: EXTRA_CONTACTS[3].email, value: 7300, source: 'Instagram', createdDaysAgo: 30,
      expectedCloseInDays: 10, probability: 60,
      richHistory: [
        { stageName: 'Novo Lead', daysAgo: 30 },
        { stageName: 'Qualificado', daysAgo: 20 },
        { stageName: 'Negociação', daysAgo: 8 },
      ],
    },
    { title: 'Move Studio — plano trimestral', finalStageName: 'Fechado ganho', ownerId: thiago, contactEmail: EXTRA_CONTACTS[4].email, value: 4200, source: 'Indicação', createdDaysAgo: 70, closedDaysAgo: 60 },
    { title: 'Energia Total — combo duplo', finalStageName: 'Fechado ganho', ownerId: bianca, contactEmail: EXTRA_CONTACTS[5].email, value: 8900, source: null, createdDaysAgo: 80, closedDaysAgo: 70 },
    { title: 'Pulso Fitness — proposta recusada', finalStageName: 'Fechado perdido', ownerId: juliana, contactEmail: EXTRA_CONTACTS[0].email, value: 3600, source: 'Site', createdDaysAgo: 65, closedDaysAgo: 55, lossLabel: 'Escolheu concorrente' },
    { title: 'Grupo Vitalis — plano família', finalStageName: 'Proposta enviada', ownerId: thiago, contactEmail: EXTRA_CONTACTS[1].email, value: 6100, source: 'Google Ads', createdDaysAgo: 20, expectedCloseInDays: 15, probability: 75 },
    { title: 'Núcleo Saúde — expansão unidade', finalStageName: 'Reunião agendada', ownerId: bianca, contactEmail: EXTRA_CONTACTS[2].email, value: 11000, source: 'Indicação', createdDaysAgo: 14, expectedCloseInDays: 20, probability: 60 },
    { title: 'Foco Total — reativação', finalStageName: 'Contato realizado', ownerId: juliana, contactEmail: EXTRA_CONTACTS[3].email, value: 2900, source: null, createdDaysAgo: 6, expectedCloseInDays: 25, probability: 25 },
  ]

  const { data: existingDeals, error: existingDealsError } = await admin
    .from('deals').select('id, title, stage_entered_at').eq('organization_id', organizationId)
  if (existingDealsError) throw existingDealsError
  const existingDealByTitle = new Map((existingDeals ?? []).map((d) => [d.title, d]))

  for (const plan of historicalDeals) {
    const existingDeal = existingDealByTitle.get(plan.title)
    if (existingDeal) {
      // Negócio já existe (rodada anterior do seed, possivelmente antes do fix do
      // finding #1). Corrige `stage_entered_at` se ele foi gravado com o bug antigo
      // (createdAt em vez do último passo de richHistory) — só se aplica ao negócio
      // aberto com histórico rico (`richHistory` presente e sem `closedDaysAgo`);
      // negócios fechados e "shallow" já estavam corretos e não são tocados aqui.
      if (plan.richHistory && plan.richHistory.length > 0 && plan.closedDaysAgo === undefined) {
        const correctStageEnteredAt = new Date(
          now - plan.richHistory[plan.richHistory.length - 1].daysAgo * day
        ).toISOString()
        if (existingDeal.stage_entered_at !== correctStageEnteredAt) {
          const { error: fixError } = await admin
            .from('deals').update({ stage_entered_at: correctStageEnteredAt }).eq('id', existingDeal.id)
          if (fixError) throw fixError
        }
      }
      continue
    }
    const finalStage = stageByName[plan.finalStageName]
    const createdAt = new Date(now - plan.createdDaysAgo * day).toISOString()
    const closedAt = plan.closedDaysAgo !== undefined ? new Date(now - plan.closedDaysAgo * day).toISOString() : null
    const expectedCloseDate = plan.expectedCloseInDays !== undefined
      ? new Date(now + plan.expectedCloseInDays * day).toISOString().slice(0, 10)
      : null
    const lossReasonId = finalStage.stage_type === 'lost'
      ? (plan.lossLabel ? lossReasonIdByLabel[plan.lossLabel] : primeiroMotivoPerda)
      : null
    // Para negócios com histórico rico ainda abertos (sem closedAt), `stage_entered_at`
    // deve refletir quando o negócio entrou na etapa ATUAL — que é o `daysAgo` do
    // último passo de `richHistory`, não `createdAt` (que é quando entrou na PRIMEIRA
    // etapa da cadeia). Sem isso, negócios como "Ritmo Livre" reportariam tempo parado
    // na etapa igual ao tempo total de vida do negócio. Para fechados e para os
    // "shallow" (sem richHistory) o comportamento não muda: closedAt ?? createdAt.
    const stageEnteredAt = closedAt
      ?? (plan.richHistory && plan.richHistory.length > 0
        ? new Date(now - plan.richHistory[plan.richHistory.length - 1].daysAgo * day).toISOString()
        : createdAt)

    const { data: deal, error: dealError } = await admin.from('deals').insert({
      organization_id: organizationId, title: plan.title, pipeline_id: pipeline.id, stage_id: finalStage.id,
      contact_id: contactIdByEmail[plan.contactEmail], owner_id: plan.ownerId, value: plan.value,
      source: plan.source, created_at: createdAt,
      stage_entered_at: stageEnteredAt,
      closed_at: closedAt,
      expected_close_date: expectedCloseDate,
      probability: plan.probability ?? null,
      loss_reason_id: lossReasonId,
    }).select().single()
    if (dealError) throw dealError

    if (plan.richHistory && plan.richHistory.length > 0) {
      // O trigger de deals já criou uma linha aberta em deal_stage_history no INSERT
      // acima (entered_at = created_at, left_at null). Substituímos por uma cadeia
      // limpa cobrindo toda a progressão real de etapas do negócio.
      const { error: deleteHistoryError } = await admin
        .from('deal_stage_history').delete().eq('deal_id', deal!.id)
      if (deleteHistoryError) throw deleteHistoryError

      const rows = plan.richHistory.map((step, index) => {
        const stage = stageByName[step.stageName]
        const enteredAt = new Date(now - step.daysAgo * day).toISOString()
        const next = plan.richHistory![index + 1]
        // Intermediária: sai quando entra na próxima etapa da cadeia. Última etapa:
        // fica aberta (left_at null), exceto se o negócio fechou (won/lost) — aí
        // sai em closedAt, igual a um deal comum que acabou de fechar.
        const leftAt = next ? new Date(now - next.daysAgo * day).toISOString() : closedAt
        return {
          organization_id: organizationId, deal_id: deal!.id, stage_id: stage.id,
          stage_type: stage.stage_type, entered_at: enteredAt, left_at: leftAt,
        }
      })
      const { error: insertHistoryError } = await admin.from('deal_stage_history').insert(rows)
      if (insertHistoryError) throw insertHistoryError
    }
  }

  // --- Metas de demonstração -------------------------------------------------
  const nowDate = new Date()
  const y = nowDate.getUTCFullYear()
  const m = nowDate.getUTCMonth()
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  const quarterStartMonth = Math.floor(m / 3) * 3
  const quarterStart = iso(new Date(Date.UTC(y, quarterStartMonth, 1)))
  const quarterEnd = iso(new Date(Date.UTC(y, quarterStartMonth + 3, 0)))
  const monthStart = iso(new Date(Date.UTC(y, m, 1)))
  const monthEnd = iso(new Date(Date.UTC(y, m + 1, 0)))
  const lastMonthStart = iso(new Date(Date.UTC(y, m - 1, 1)))
  const lastMonthEnd = iso(new Date(Date.UTC(y, m, 0)))

  // --- Atividades (para a meta "activities_logged" do mês passado já bater) --
  // A meta `activities_logged`/org/mês-passado (abaixo) é lida em
  // `computeGoalProgressWithClient` via `count(activities.occurred_at)` no
  // período. Sem nenhuma linha em `activities` o progresso é sempre 0 — o
  // oposto de "já batida". Semeamos algumas dezenas de atividades datadas
  // dentro do mês passado, o suficiente para superar o alvo (20).
  const ACTIVITIES_LOGGED_TARGET = 20
  const ACTIVITIES_TO_SEED = ACTIVITIES_LOGGED_TARGET + 4 // folga acima do alvo
  const daysInLastMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const lastMonthStartNoonMs = new Date(`${lastMonthStart}T12:00:00.000Z`).getTime()

  const { count: existingLastMonthActivities, error: existingActivitiesError } = await admin
    .from('activities')
    .select('id', { count: 'exact', head: true })
    .eq('organization_id', organizationId)
    .gte('occurred_at', `${lastMonthStart}T00:00:00.000Z`)
    .lte('occurred_at', `${lastMonthEnd}T23:59:59.999Z`)
  if (existingActivitiesError) throw existingActivitiesError

  if ((existingLastMonthActivities ?? 0) < ACTIVITIES_LOGGED_TARGET) {
    const activityTypes: Database['public']['Enums']['activity_type'][] =
      ['call', 'meeting', 'note', 'message', 'follow_up']
    const activityOwners = [juliana, thiago, bianca]
    const toInsert = ACTIVITIES_TO_SEED - (existingLastMonthActivities ?? 0)
    const activityRows = Array.from({ length: toInsert }, (_, i) => ({
      organization_id: organizationId,
      type: activityTypes[i % activityTypes.length],
      occurred_at: new Date(lastMonthStartNoonMs + (i % daysInLastMonth) * day).toISOString(),
      owner_id: activityOwners[i % activityOwners.length],
      observations: 'Atividade demo — seed Fase 7 (meta activities_logged)',
    }))
    const { error: activitiesInsertError } = await admin.from('activities').insert(activityRows)
    if (activitiesInsertError) throw activitiesInsertError
  }

  const { data: wonDeals, error: wonDealsError } = await admin
    .from('deals').select('value').eq('organization_id', organizationId).eq('stage_id', stageByName['Fechado ganho'].id)
  if (wonDealsError) throw wonDealsError
  const wonRevenue = (wonDeals ?? []).reduce((sum, d) => sum + Number(d.value ?? 0), 0)
  const revenueGoalTarget = Math.max(Math.round(wonRevenue * 1.3), 1000)

  const closersTeamId = teamIdByName['Closers']

  type GoalPlan = {
    metric: Database['public']['Enums']['goal_metric']
    targetValue: number
    periodStart: string
    periodEnd: string
    scopeType: 'organization' | 'team' | 'user'
    teamId?: string
    userId?: string
  }

  const goalPlans: GoalPlan[] = [
    { metric: 'revenue_won', targetValue: revenueGoalTarget, periodStart: quarterStart, periodEnd: quarterEnd, scopeType: 'organization' },
    { metric: 'deals_won', targetValue: 5, periodStart: monthStart, periodEnd: monthEnd, scopeType: 'team', teamId: closersTeamId },
    { metric: 'meetings_held', targetValue: 8, periodStart: monthStart, periodEnd: monthEnd, scopeType: 'user', userId: juliana },
    { metric: 'activities_logged', targetValue: 20, periodStart: lastMonthStart, periodEnd: lastMonthEnd, scopeType: 'organization' },
  ]

  const { data: existingGoals, error: existingGoalsError } = await admin
    .from('goals').select('metric, scope_type, period_start').eq('organization_id', organizationId)
  if (existingGoalsError) throw existingGoalsError
  const existingGoalKeys = new Set((existingGoals ?? []).map((g) => `${g.metric}|${g.scope_type}|${g.period_start}`))

  for (const g of goalPlans) {
    const key = `${g.metric}|${g.scopeType}|${g.periodStart}`
    if (existingGoalKeys.has(key)) continue
    if (g.scopeType === 'team' && !g.teamId) continue
    if (g.scopeType === 'user' && !g.userId) continue
    const { error: goalError } = await admin.from('goals').insert({
      organization_id: organizationId, metric: g.metric, target_value: g.targetValue,
      period_start: g.periodStart, period_end: g.periodEnd, scope_type: g.scopeType,
      team_id: g.teamId ?? null, user_id: g.userId ?? null, created_by: carla,
    })
    if (goalError) throw goalError
  }

  await healDuplicateMessageTimestamps(admin, organizationId)
}

/**
 * Auto-cura de rodadas antigas do seed (antes deste fix), no mesmo padrão que a Task 31 da
 * Fase 7 usou para `stage_entered_at`: conversas já semeadas podem ter mensagens com `sent_at`
 * empatado (mesmo `daysAgo` para várias mensagens do plano), deixando a ordem da thread
 * não-determinística. Corrige, por conversa, atribuindo um offset incremental a partir da
 * ordem real de inserção (`created_at`, que o insert original carimbou com `now()` e por isso
 * reflete a ordem verdadeira mesmo quando `sent_at` está empatado).
 */
async function healDuplicateMessageTimestamps(admin: SupabaseClient<Database>, organizationId: string) {
  const { data: conversations, error: conversationsError } = await admin
    .from('conversations').select('id').eq('organization_id', organizationId)
  if (conversationsError) throw conversationsError

  for (const conversation of conversations ?? []) {
    const { data: messages, error: messagesError } = await admin
      .from('messages')
      .select('id, sent_at, created_at')
      .eq('conversation_id', conversation.id)
      .order('sent_at', { ascending: true })
      .order('created_at', { ascending: true })
    if (messagesError) throw messagesError
    if (!messages || messages.length < 2) continue

    const hasTie = new Set(messages.map((m) => m.sent_at)).size !== messages.length
    if (!hasTie) continue

    for (const [index, message] of messages.entries()) {
      const healedSentAt = new Date(new Date(message.sent_at).getTime() + index * 60_000).toISOString()
      if (healedSentAt === message.sent_at) continue
      const { error: updateError } = await admin
        .from('messages').update({ sent_at: healedSentAt }).eq('id', message.id)
      if (updateError) throw updateError
    }
  }
}
