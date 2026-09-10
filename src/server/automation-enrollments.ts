import { DateTime } from 'luxon'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { ConditionNodeData } from '@/lib/automation-graph'
import { evaluateCondition } from '@/lib/automation-graph'
import { validateSteps, type AutomationStep, type AutomationStepList } from '@/lib/automations/steps'
import { resolveWaitUntil } from '@/lib/automations/wait-schedule'
import { executeAction, loadAutomationRecord, type ActionContext } from '@/server/automation-engine'

export type CreateEnrollmentParams = {
  organizationId: string
  automationId: string
  recordType: Database['public']['Enums']['custom_field_entity']
  recordId: string
  rootEventId: string
  depth: number
  triggerPayload: Record<string, unknown>
}

/**
 * Cria a inscrição de um registro numa automação (o estado próprio que a
 * Fase 9.1 dá à execução: em vez de rodar o fluxo inteiro de uma vez, o motor
 * cria uma inscrição por registro e ela sabe em que passo está e quando deve
 * ser retomada).
 *
 * Roda com service role (RLS ignorado) — por isso `organizationId` é
 * filtrado explicitamente em toda consulta do motor, nunca só confiado ao
 * parâmetro recebido.
 */
export async function createEnrollmentWithClient(
  supabase: SupabaseClient<Database>,
  params: CreateEnrollmentParams,
): Promise<{ created: boolean; enrollmentId: string | null; reason?: string }> {
  const { data, error } = await supabase
    .from('automation_enrollments')
    .insert({
      organization_id: params.organizationId,
      automation_id: params.automationId,
      record_type: params.recordType,
      record_id: params.recordId,
      root_event_id: params.rootEventId,
      depth: params.depth,
      trigger_payload: params.triggerPayload as never,
      status: 'active',
    })
    .select('id')
    .single()

  if (error) {
    // 23505 = violação do índice único parcial de inscrição ativa. Não é falha:
    // é a regra `max_active_per_record` funcionando, e ela mora no banco porque
    // dois ticks concorrentes passariam por uma checagem feita em código.
    if (error.code === '23505') {
      return { created: false, enrollmentId: null, reason: 'Registro já está inscrito nesta automação.' }
    }
    return { created: false, enrollmentId: null, reason: error.message }
  }
  return { created: true, enrollmentId: data.id }
}

// ---------------------------------------------------------------------------
// Avanço de uma inscrição (Task 10)
// ---------------------------------------------------------------------------

const MAX_PASSOS_POR_RODADA = 50

type TipoDeRegistro = Database['public']['Enums']['custom_field_entity']

// Cópia local do mapa de `automation-engine.ts` (que não o exporta). Duplicar
// três linhas é mais barato do que refatorar o caminho antigo do motor, que
// está em produção e testado.
const TABELA_POR_TIPO: Record<TipoDeRegistro, 'leads' | 'contacts' | 'companies' | 'deals'> = {
  lead: 'leads', contact: 'contacts', company: 'companies', deal: 'deals',
}

const COLUNA_DE_TAREFA_POR_TIPO: Record<TipoDeRegistro, 'lead_id' | 'contact_id' | 'company_id' | 'deal_id'> = {
  lead: 'lead_id', contact: 'contact_id', company: 'company_id', deal: 'deal_id',
}

export type AdvanceEnrollmentResult = {
  status: 'completed' | 'waiting' | 'failed' | 'cancelled'
  stepsExecuted: number
}

/**
 * Um quadro da pilha de navegação: "estou dentro do caminho `pathId` do
 * se/então `stepId`". É exatamente o que fica gravado em
 * `automation_enrollments.current_path`, e é o que permite retomar de uma
 * espera aninhada sem nenhum estado em memória entre ticks.
 */
type QuadroDeCaminho = { stepId: string; pathId: string }

/**
 * Posição do cursor: a pilha de quadros (onde estou na árvore) e o índice
 * dentro da lista daquele nível. Escolhi pilha + índice em vez de um objeto
 * com métodos porque é serializável tal e qual para o banco — o cursor
 * gravado É a pilha, sem tradução.
 */
type Posicao = { caminho: QuadroDeCaminho[]; index: number }

/**
 * Ordena cada lista de passos por `order` (recursivamente). A ordem do array
 * jsonb não é garantida por nada; `order` é o campo autoritativo.
 */
function ordenarArvore(steps: AutomationStepList): AutomationStepList {
  return [...steps]
    .sort((a, b) => a.order - b.order)
    .map((passo) =>
      passo.type === 'if_else'
        ? { ...passo, paths: passo.paths.map((c) => ({ ...c, steps: ordenarArvore(c.steps) })) }
        : passo,
    )
}

/** Resolve a lista de passos apontada por uma pilha de quadros. */
function listaEm(raiz: AutomationStepList, caminho: QuadroDeCaminho[]): AutomationStepList | null {
  let lista = raiz
  for (const quadro of caminho) {
    const passo = lista.find((p) => p.id === quadro.stepId)
    if (!passo || passo.type !== 'if_else') return null
    const escolhido = passo.paths.find((c) => c.id === quadro.pathId)
    if (!escolhido) return null
    lista = escolhido.steps
  }
  return lista
}

function passoEm(raiz: AutomationStepList, posicao: Posicao): AutomationStep | null {
  const lista = listaEm(raiz, posicao.caminho)
  return lista?.[posicao.index] ?? null
}

/**
 * Próximo passo depois de `posicao`: o irmão seguinte; se a sublista acabou,
 * sobe um nível e continua a partir do irmão do se/então que a continha —
 * repetindo até achar alguém ou chegar ao fim da lista raiz (`null`).
 */
function proxima(raiz: AutomationStepList, posicao: Posicao): Posicao | null {
  let caminho = posicao.caminho
  let index = posicao.index + 1

  // Cada volta consome um nível da pilha, que é finita (MAX_NESTING_DEPTH) —
  // não há como laçar aqui.
  for (;;) {
    const lista = listaEm(raiz, caminho)
    if (!lista) return null
    if (index < lista.length) return { caminho, index }
    if (caminho.length === 0) return null

    const quadro = caminho[caminho.length - 1]
    const acima = caminho.slice(0, -1)
    const listaAcima = listaEm(raiz, acima)
    if (!listaAcima) return null
    const indiceDoSeSenao = listaAcima.findIndex((p) => p.id === quadro.stepId)
    if (indiceDoSeSenao < 0) return null
    caminho = acima
    index = indiceDoSeSenao + 1
  }
}

/**
 * Localiza um passo pelo id em qualquer nível da árvore, restringindo a busca
 * à pilha gravada na inscrição. A pilha é a fonte da verdade: dois passos em
 * caminhos diferentes podem ter ids únicos (validateSteps garante), mas
 * procurar pela pilha é O(profundidade) em vez de varrer a árvore.
 */
function localizar(
  raiz: AutomationStepList, caminhoGravado: QuadroDeCaminho[], stepId: string,
): Posicao | null {
  const lista = listaEm(raiz, caminhoGravado)
  if (!lista) return null
  const index = lista.findIndex((p) => p.id === stepId)
  if (index < 0) return null
  return { caminho: caminhoGravado, index }
}

/** Lê a pilha gravada em `current_path`, tolerando jsonb malformado. */
function lerCaminhoGravado(valor: unknown): QuadroDeCaminho[] {
  if (!Array.isArray(valor)) return []
  const quadros: QuadroDeCaminho[] = []
  for (const item of valor) {
    if (item && typeof item === 'object' && typeof (item as QuadroDeCaminho).stepId === 'string'
      && typeof (item as QuadroDeCaminho).pathId === 'string') {
      quadros.push({ stepId: (item as QuadroDeCaminho).stepId, pathId: (item as QuadroDeCaminho).pathId })
    }
  }
  return quadros
}

/**
 * Faz uma inscrição andar: executa passo a passo até a lista acabar, um passo
 * falhar, ou aparecer uma espera — e nesse caso grava onde parou
 * (`current_step_id` + `current_path`) e quando retomar (`resume_at`), e
 * devolve o processo. Nenhum estado sobrevive em memória entre chamadas.
 *
 * Roda com service role (RLS ignorado): por isso a organização da automação e
 * a do registro alvo são conferidas explicitamente antes de qualquer ação.
 */
export async function advanceEnrollmentWithClient(
  supabase: SupabaseClient<Database>,
  enrollmentId: string,
  options: { now: string; maxStepsPerRun?: number },
): Promise<AdvanceEnrollmentResult> {
  const teto = options.maxStepsPerRun ?? MAX_PASSOS_POR_RODADA
  const agora = options.now

  const { data: inscricao, error } = await supabase
    .from('automation_enrollments')
    .select('*')
    .eq('id', enrollmentId)
    .maybeSingle()
  if (error || !inscricao) return { status: 'failed', stepsExecuted: 0 }

  // Já encerrada (ou cancelada por fora): nada a fazer, e nada a sobrescrever.
  if (inscricao.status === 'completed' || inscricao.status === 'failed' || inscricao.status === 'cancelled') {
    return { status: inscricao.status, stepsExecuted: 0 }
  }

  // Espera ainda não venceu: devolve sem tocar em nada. O tick (Task 11) já
  // filtra por `resume_at`, mas uma chamada direta não pode encurtar a espera.
  if (inscricao.status === 'waiting' && inscricao.resume_at && new Date(inscricao.resume_at) > new Date(agora)) {
    return { status: 'waiting', stepsExecuted: 0 }
  }

  // Checagem de organização nº 1: a automação. O motor roda com service role,
  // que ignora RLS — o `.eq('organization_id', ...)` aqui é a única barreira.
  const { data: automacao } = await supabase
    .from('automations')
    .select('id, steps, timezone, organization_id, is_active')
    .eq('id', inscricao.automation_id)
    .eq('organization_id', inscricao.organization_id)
    .maybeSingle()
  if (!automacao) {
    await encerrarInscricao(supabase, enrollmentId, inscricao.organization_id, 'failed', 'A automação não pertence à organização da inscrição (ou não existe mais).')
    return { status: 'failed', stepsExecuted: 0 }
  }

  // Checagem de organização nº 2: o registro alvo. `loadAutomationRecord` do
  // motor antigo busca só por id, sem filtrar organização — este projeto já
  // teve dois furos cross-org exatamente nessa forma, então aqui o registro é
  // conferido antes de qualquer passo rodar.
  const { data: registroDono } = await supabase
    .from(TABELA_POR_TIPO[inscricao.record_type])
    .select('id')
    .eq('id', inscricao.record_id)
    .eq('organization_id', inscricao.organization_id)
    .maybeSingle()
  if (!registroDono) {
    await encerrarInscricao(supabase, enrollmentId, inscricao.organization_id, 'failed', 'O registro alvo não pertence à organização da inscrição (ou não existe mais).')
    return { status: 'failed', stepsExecuted: 0 }
  }

  // Automação desligada não age sobre quem já está dentro: a inscrição fica
  // parada onde está (sem mexer em `resume_at`, sem executar passo nenhum) e
  // volta a andar se o usuário reativar a automação. Decisão de produto da
  // Fase 9.1 — desligar é "parar de agir", não "cancelar quem já entrou".
  if (!automacao.is_active) {
    return { status: 'waiting', stepsExecuted: 0 }
  }

  // Valida na leitura, não só na gravação: o motor não confia em jsonb que
  // veio do banco — pode ter sido alterado por fora.
  const validacao = validateSteps(automacao.steps)
  if (!validacao.valid) {
    await encerrarInscricao(supabase, enrollmentId, inscricao.organization_id, 'failed', `Passos inválidos: ${validacao.errors.join('; ')}`)
    return { status: 'failed', stepsExecuted: 0 }
  }
  const raiz = ordenarArvore(validacao.steps)

  // Todo `update` terminal desta rodada é condicionado a este valor: se
  // alguém cancelar a inscrição enquanto ela roda, o `update` não casa e o
  // `cancelled` sobrevive em vez de virar `completed`.
  const statusInicial = inscricao.status

  const contexto: ActionContext = {
    organizationId: inscricao.organization_id,
    automationId: inscricao.automation_id,
    recordType: inscricao.record_type,
    recordId: inscricao.record_id,
    rootEventId: inscricao.root_event_id,
    depth: inscricao.depth,
  }

  // O registro (para condições) e o compromisso (para esperas do modo
  // `appointment`) só são lidos se algum passo precisar deles.
  let registro: Record<string, unknown> | null | undefined
  const carregarRegistro = async () => {
    if (registro === undefined) registro = await loadAutomationRecord(supabase, inscricao.organization_id, inscricao.record_type, inscricao.record_id)
    return registro
  }
  let agendamento: string | null | undefined
  const carregarAgendamento = async () => {
    if (agendamento === undefined) {
      agendamento = await buscarProximoAgendamento(supabase, inscricao.organization_id, inscricao.record_type, inscricao.record_id, agora, automacao.timezone)
    }
    return agendamento
  }

  // Onde retomar. `current_step_id` nulo = começar do primeiro passo.
  let posicao: Posicao | null
  if (inscricao.current_step_id) {
    posicao = localizar(raiz, lerCaminhoGravado(inscricao.current_path), inscricao.current_step_id)
    if (!posicao) {
      await encerrarInscricao(supabase, enrollmentId, inscricao.organization_id, 'failed', `O passo "${inscricao.current_step_id}" não existe mais na automação.`)
      return { status: 'failed', stepsExecuted: 0 }
    }
    // Estava parada NUMA espera e a espera venceu: o passo de espera está
    // cumprido, não se reavalia (reavaliar uma espera de duração agendaria
    // outra igual, para sempre). `wait_kind` distingue a parada por espera da
    // parada por teto de passos, que retoma no próprio passo gravado.
    // Comparado com `=== 'time'`, e não com "tem algum valor": a partir da
    // 9.4 existirão esperas por evento (`wait_kind = 'event'`, sem
    // `resume_at`), e um guard genérico as trataria como já cumpridas.
    if (inscricao.status === 'waiting' && inscricao.wait_kind === 'time') {
      const passoDeEspera = passoEm(raiz, posicao)
      if (passoDeEspera?.type === 'wait') {
        await registrarPasso(supabase, inscricao.organization_id, enrollmentId, passoDeEspera.id, 'wait', 'ok', null)
        posicao = proxima(raiz, posicao)
      }
    }
  } else {
    posicao = raiz.length > 0 ? { caminho: [], index: 0 } : null
  }

  let executados = 0
  let visitados = 0

  while (posicao) {
    const passo = passoEm(raiz, posicao)
    if (!passo) break

    if (visitados >= teto) {
      // Teto por rodada: uma automação enorme não pode consumir o tick inteiro
      // de uma organização e travar as demais. Volta já no próximo minuto —
      // `wait_kind` fica nulo de propósito, para que a retomada reexecute
      // ESTE passo em vez de pulá-lo como se fosse espera cumprida.
      await supabase.from('automation_enrollments')
        .update({
          status: 'waiting', current_step_id: passo.id, current_path: posicao.caminho as never,
          resume_at: agora, wait_kind: null, wait_payload: {} as never,
        })
        .eq('id', enrollmentId)
        .eq('organization_id', inscricao.organization_id)
        .eq('status', statusInicial)
      return { status: 'waiting', stepsExecuted: executados }
    }
    visitados++

    if (passo.type === 'wait') {
      let resolucao
      try {
        resolucao = resolveWaitUntil(passo.attributes as Record<string, unknown>, {
          now: agora,
          timezone: automacao.timezone,
          appointmentStartsAt: passo.attributes.mode === 'appointment' ? await carregarAgendamento() : null,
        })
      } catch (err) {
        const mensagem = err instanceof Error ? err.message : 'Erro desconhecido ao resolver a espera.'
        await registrarPasso(supabase, inscricao.organization_id, enrollmentId, passo.id, 'wait', 'erro', mensagem)
        await falharInscricao(supabase, enrollmentId, inscricao.organization_id, statusInicial, passo.id, mensagem)
        return { status: 'failed', stepsExecuted: executados }
      }

      if (resolucao.kind === 'exit') {
        await registrarPasso(supabase, inscricao.organization_id, enrollmentId, passo.id, 'wait', 'ok', null)
        await encerrarInscricao(supabase, enrollmentId, inscricao.organization_id, 'completed', null, { motivo: 'A espera mandou sair da automação.', statusEsperado: statusInicial })
        return { status: 'completed', stepsExecuted: executados }
      }
      if (resolucao.kind === 'time') {
        await supabase.from('automation_enrollments')
          .update({
            status: 'waiting', current_step_id: passo.id, current_path: posicao.caminho as never,
            resume_at: resolucao.resumeAt, wait_kind: 'time',
            wait_payload: { stepId: passo.id, mode: passo.attributes.mode } as never,
          })
          .eq('id', enrollmentId)
          .eq('organization_id', inscricao.organization_id)
          .eq('status', statusInicial)
        return { status: 'waiting', stepsExecuted: executados }
      }
      // 'continue': a espera já venceu no papel, segue direto.
      await registrarPasso(supabase, inscricao.organization_id, enrollmentId, passo.id, 'wait', 'ok', null)
      posicao = proxima(raiz, posicao)
      continue
    }

    if (passo.type === 'if_else') {
      const dados = await carregarRegistro()
      if (!dados) {
        const mensagem = 'O registro alvo não existe mais — não é possível avaliar o se/então.'
        await registrarPasso(supabase, inscricao.organization_id, enrollmentId, passo.id, 'if_else', 'erro', mensagem)
        await falharInscricao(supabase, enrollmentId, inscricao.organization_id, statusInicial, passo.id, mensagem)
        return { status: 'failed', stepsExecuted: executados }
      }
      // Primeiro caminho cujas condições TODAS batem. Um caminho sem condições
      // é o "senão" — bate sempre, por isso a ordem importa.
      const escolhido = passo.paths.find((caminho) =>
        caminho.conditions.every((condicao) => evaluateCondition(condicao as ConditionNodeData, dados)))
      // Qual caminho foi tomado vai em `detail`, não em `error`: é a resposta
      // para "por que este registro parou aqui?", e não é uma falha.
      await registrarPasso(
        supabase, inscricao.organization_id, enrollmentId, passo.id, 'if_else', 'ok', null,
        escolhido ? `Caminho escolhido: ${escolhido.label}` : 'Nenhum caminho bateu — se/então pulado.',
      )
      if (!escolhido || escolhido.steps.length === 0) {
        // Nenhum caminho bate (ou o escolhido é vazio): pula o se/então inteiro.
        posicao = proxima(raiz, posicao)
        continue
      }
      posicao = { caminho: [...posicao.caminho, { stepId: passo.id, pathId: escolhido.id }], index: 0 }
      continue
    }

    const resultado = await executeAction(supabase, contexto, {
      nodeId: passo.id,
      parentNodeId: null,
      actionType: passo.type,
      params: passo.attributes,
    })
    executados++

    await registrarPasso(
      supabase, inscricao.organization_id, enrollmentId, passo.id, passo.type,
      resultado.status === 'success' ? 'ok' : 'erro',
      resultado.status === 'success' ? null : resultado.message,
    )

    if (resultado.status === 'error') {
      await falharInscricao(supabase, enrollmentId, inscricao.organization_id, statusInicial, passo.id, resultado.message)
      return { status: 'failed', stepsExecuted: executados }
    }

    // A ação acabou de mudar o registro: o retrato memoizado está velho. Sem
    // isto, um `if_else` depois de um `add_tag` avalia o registro ANTERIOR à
    // etiqueta que o próprio fluxo aplicou e desce pelo caminho errado, em
    // silêncio. A releitura só acontece se vier outro `if_else` pela frente.
    registro = undefined

    posicao = proxima(raiz, posicao)
  }

  await encerrarInscricao(supabase, enrollmentId, inscricao.organization_id, 'completed', null, { statusEsperado: statusInicial })
  return { status: 'completed', stepsExecuted: executados }
}

async function registrarPasso(
  supabase: SupabaseClient<Database>, organizationId: string, enrollmentId: string,
  stepId: string, stepType: string, status: 'ok' | 'erro', erro: string | null,
  detalhe: string | null = null,
) {
  const { error } = await supabase.from('automation_step_runs').insert({
    organization_id: organizationId,
    enrollment_id: enrollmentId,
    step_id: stepId,
    step_type: stepType,
    status,
    error: erro,
    detail: detalhe,
    finished_at: new Date().toISOString(),
  })
  // O histórico não é motivo para abortar a rodada (o efeito do passo já
  // aconteceu), mas perder a gravação em silêncio deixaria o diagnóstico
  // mentindo — e é justamente o que esta tabela existe para evitar.
  if (error) {
    console.error(`[advanceEnrollment] falha ao gravar o histórico do passo ${stepId} da inscrição ${enrollmentId}:`, error)
  }
}

async function falharInscricao(
  supabase: SupabaseClient<Database>, enrollmentId: string, organizationId: string,
  statusEsperado: Database['public']['Enums']['automation_enrollment_status'],
  stepId: string, mensagem: string,
) {
  await supabase.from('automation_enrollments')
    .update({
      status: 'failed', failed_step_id: stepId, last_error: mensagem,
      resume_at: null, wait_kind: null, wait_payload: {} as never, finished_at: new Date().toISOString(),
    })
    .eq('id', enrollmentId)
    .eq('organization_id', organizationId)
    .eq('status', statusEsperado)
}

async function encerrarInscricao(
  supabase: SupabaseClient<Database>, enrollmentId: string, organizationId: string,
  status: 'completed' | 'failed' | 'cancelled', erro: string | null,
  opcoes: { motivo?: string; statusEsperado?: Database['public']['Enums']['automation_enrollment_status'] } = {},
) {
  let consulta = supabase.from('automation_enrollments')
    .update({
      status, last_error: erro, exit_reason: opcoes.motivo ?? null,
      resume_at: null, wait_kind: null, wait_payload: {} as never, finished_at: new Date().toISOString(),
    })
    .eq('id', enrollmentId)
    .eq('organization_id', organizationId)
  if (opcoes.statusEsperado) consulta = consulta.eq('status', opcoes.statusEsperado)
  await consulta
}

/**
 * Início do próximo compromisso do registro, para as esperas do modo
 * `appointment`. `calendar_events` liga-se ao registro pela tarefa, então a
 * busca é em dois passos — ambos filtrados por organização.
 *
 * FUSO (5ª recorrência deste bug no projeto — leia antes de mexer):
 * `calendar_events.starts_at` é `timestamp` SEM fuso, hora de PAREDE,
 * materializada pela trigger `sync_task_calendar_event` como
 * `due_date + due_time`. `agora` chega aqui como ISO em UTC
 * (`2026-09-10T11:00:00.000Z`). Comparar os dois direto faz o Postgres
 * coagir o literal descartando o `Z` EM SILÊNCIO — a reunião das 10:00 de
 * parede fica "antes" das 11:00 naive, a consulta não devolve nada,
 * `resolveWaitUntil` cai no `exit` e a inscrição sai da automação marcada
 * como concluída. A janela cega seriam exatamente as horas antes de cada
 * compromisso, que é onde o caso de uso mora.
 *
 * Por isso `agora` é convertido para hora de parede no fuso da automação
 * antes de virar filtro. O valor devolvido continua sendo a string naive do
 * banco — `resolveWaitUntil` a interpreta com `{ zone: timezone }`, que é a
 * leitura correta.
 */
async function buscarProximoAgendamento(
  supabase: SupabaseClient<Database>, organizationId: string,
  recordType: TipoDeRegistro, recordId: string, agora: string, timezone: string,
): Promise<string | null> {
  const agoraNoFuso = DateTime.fromISO(agora, { zone: timezone })
  if (!agoraNoFuso.isValid) throw new Error(`Não foi possível interpretar "${agora}" no fuso "${timezone}".`)
  const agoraHoraDeParede = agoraNoFuso.toFormat("yyyy-MM-dd'T'HH:mm:ss")

  const { data: tarefas } = await supabase
    .from('tasks')
    .select('id')
    .eq('organization_id', organizationId)
    .eq(COLUNA_DE_TAREFA_POR_TIPO[recordType], recordId)
  if (!tarefas || tarefas.length === 0) return null

  const { data: evento } = await supabase
    .from('calendar_events')
    .select('starts_at')
    .eq('organization_id', organizationId)
    .in('task_id', tarefas.map((t) => t.id))
    // ATENÇÃO — FILTRO INERTE HOJE (estado em 2026-09-10, fim da Fase 9.1):
    // `calendar_event_status` foi criado com default `agendado` e NENHUM
    // ponto do produto escreve `status` — não há UI nem RPC que marque um
    // compromisso como cancelado. O filtro fica porque é a semântica
    // correta assim que a escrita existir, mas não conte com ele para nada
    // hoje.
    .neq('status', 'cancelado')
    .gte('starts_at', agoraHoraDeParede)
    .order('starts_at', { ascending: true })
    .limit(1)
    .maybeSingle()
  return evento?.starts_at ?? null
}

// ---------------------------------------------------------------------------
// Tick das inscrições (Task 11)
// ---------------------------------------------------------------------------

// Teto SECUNDÁRIO do lote. O teto principal é o orçamento de tempo abaixo.
// Como o cron dispara a cada minuto, a fila drena sozinha — o que estoura o
// tempo é tentar esvaziá-la de uma vez.
const LOTE_PADRAO_DE_INSCRICOES = 25

// Teto PRINCIPAL: quanto tempo o laço pode gastar antes de devolver o que
// sobrou para o próximo tick.
//
// Por que orçamento de tempo e não simplesmente um lote menor: o teto da
// função é 60s (`maxDuration` na rota — limite do plano hobby da Vercel), mas
// o caso comum é de 1 a 3 passos por inscrição, e uma inscrição pode chegar a
// MAX_PASSOS_POR_RODADA. Um lote fixo pequeno o bastante para o pior caso
// raro faria a fila crescer EM SILÊNCIO no dia normal; um orçamento de tempo
// protege o pior caso sem punir o comum, porque se adapta ao custo real das
// inscrições em vez de chutar uma média.
//
// 45s é o teto de quem chama esta função DIRETO (testes, scripts). Na rota do
// tick quem manda é o `deadline` absoluto que ela passa — compartilhado com a
// drenagem dos `automation_jobs`, que acontece na MESMA requisição —, porque
// dois orçamentos independentes somados estouram os 60s da plataforma.
const ORCAMENTO_DE_TEMPO_MS = 45_000

export type ProcessDueEnrollmentsResult = {
  processed: number
  completed: number
  waiting: number
  failed: number
}

/**
 * Pega um lote de inscrições vencidas e avança cada uma.
 *
 * A seleção é um claim atômico com lease (`automation_claim_enrollments`), não
 * um `select`: duas invocações sobrepostas do `pg_cron` pegariam a mesma
 * inscrição e rodariam os mesmos passos duas vezes — e as ações são inserts
 * puros, sem dedupe (tarefa, negócio e alerta duplicados na tela do cliente).
 *
 * `organizationId` opcional segue o padrão de `enqueueDealIdleJobs`: sem ele o
 * tick é global, que é como o cron de produção roda.
 */
export async function processDueEnrollments(
  supabase: SupabaseClient<Database>,
  // `deadline`: instante ABSOLUTO em que esta fila tem que parar, calculado
  // pela rota do tick e COMPARTILHADO com a fila de `automation_jobs`. As
  // duas rodam na mesma requisição e dividem o teto de 60s da Vercel; com um
  // orçamento próprio cada, somadas passam do teto, a plataforma mata a
  // função no meio e as inscrições em voo ficam com `claimed_at` carimbado —
  // 15 minutos de lease sem ninguém avançá-las.
  options: { now: string; batchLimit?: number; organizationId?: string; timeBudgetMs?: number; deadline?: number },
): Promise<ProcessDueEnrollmentsResult> {
  const limite = options.batchLimit ?? LOTE_PADRAO_DE_INSCRICOES
  const orcamentoMs = options.timeBudgetMs ?? ORCAMENTO_DE_TEMPO_MS
  const inicio = Date.now()
  // O mais apertado dos dois vence: o orçamento próprio protege quem chama a
  // função direto (testes, scripts), o `deadline` protege a requisição.
  const limiteDeTempo = Math.min(inicio + orcamentoMs, options.deadline ?? Number.POSITIVE_INFINITY)

  const { data, error } = await supabase.rpc('automation_claim_enrollments', {
    p_limit: limite,
    p_now: options.now,
    p_organization_id: options.organizationId ?? undefined,
  })
  if (error) throw new Error(`Não foi possível reivindicar inscrições vencidas: ${error.message}`)

  const contagem: ProcessDueEnrollmentsResult = { processed: 0, completed: 0, waiting: 0, failed: 0 }
  const inscricoes = data ?? []
  for (let i = 0; i < inscricoes.length; i++) {
    const inscricao = inscricoes[i]

    // Orçamento conferido ANTES de começar cada avanço, nunca no meio de um:
    // interromper no meio deixaria uma inscrição parcialmente avançada, que é
    // exatamente o que o lease existe para não precisar acontecer.
    if (Date.now() >= limiteDeTempo) {
      // As que nem começaram têm o lease devolvido AGORA. Sem isto elas
      // esperariam os 15 minutos do lease sem motivo nenhum — o tick seguinte
      // vem em um minuto e pode pegá-las.
      await Promise.all(inscricoes.slice(i).map((restante) => devolverLease(supabase, restante, restante.claimed_at)))
      console.warn(`[processDueEnrollments] orçamento de tempo esgotado com ${inscricoes.length - i} inscrição(ões) do lote ainda por avançar; elas voltam no próximo tick.`)
      break
    }

    // Renova o lease imediatamente antes de avançar ESTA inscrição. O claim
    // carimbou o lote inteiro de uma vez, mas o avanço é em série: sem
    // renovar, a última do lote carrega um lease que começou a contar antes
    // de qualquer trabalho nela e pode vencer no meio do próprio avanço — e
    // aí o tick seguinte a reivindica legitimamente e duplica os efeitos.
    //
    // A renovação é condicionada ao lease que ESTE processo reclamou, então
    // ela também é a checagem de posse: se não casar, o lease já venceu e
    // outro tick é o dono — desistimos desta inscrição em vez de rodar em
    // paralelo com ele.
    const leaseRenovado = new Date().toISOString()
    const { data: renovadas, error: erroDeRenovacao } = await supabase
      .from('automation_enrollments')
      .update({ claimed_at: leaseRenovado })
      .eq('id', inscricao.id)
      .eq('organization_id', inscricao.organization_id)
      .eq('claimed_at', inscricao.claimed_at!)
      .select('id')
    if (erroDeRenovacao || !renovadas || renovadas.length === 0) {
      console.warn(`[processDueEnrollments] lease da inscrição ${inscricao.id} não é mais nosso; pulando para não processá-la em dobro.`)
      continue
    }

    try {
      const r = await advanceEnrollmentWithClient(supabase, inscricao.id, { now: options.now })
      if (r.status === 'completed') contagem.completed++
      else if (r.status === 'waiting') contagem.waiting++
      else if (r.status === 'failed') contagem.failed++
    } catch (err) {
      // Uma inscrição que explode não pode derrubar o lote inteiro: as outras
      // do lote já não seriam processadas e ficariam presas até o lease vencer.
      // Conta como falha da rodada; a inscrição em si continua no estado que
      // estava e volta no próximo tick.
      contagem.failed++
      console.error(`[processDueEnrollments] falha inesperada ao avançar a inscrição ${inscricao.id}:`, err)
    } finally {
      // Devolve o lease SEMPRE — inclusive quando o avanço explodiu. Sem isto,
      // a inscrição só voltaria a andar quando o lease expirasse.
      await devolverLease(supabase, inscricao, leaseRenovado)
    }
    contagem.processed++
  }

  return contagem
}

/**
 * Devolve o lease de uma inscrição — mas SÓ se ele ainda for nosso.
 *
 * `valorEsperado` é o `claimed_at` que este processo detém. Um `update`
 * incondicional zeraria o `claimed_at` de outro tick que já tivesse
 * reclamado a inscrição depois da expiração, abrindo-a para um terceiro —
 * transformando "duas execuções" em N.
 */
async function devolverLease(
  supabase: SupabaseClient<Database>,
  inscricao: { id: string; organization_id: string },
  valorEsperado: string | null,
) {
  if (!valorEsperado) return
  const { error } = await supabase
    .from('automation_enrollments')
    .update({ claimed_at: null })
    .eq('id', inscricao.id)
    .eq('organization_id', inscricao.organization_id)
    .eq('claimed_at', valorEsperado)
  if (error) {
    console.error(`[processDueEnrollments] falha ao devolver o lease da inscrição ${inscricao.id} (ela volta quando o lease expirar):`, error)
  }
}
