import { z } from 'zod'

export const MAX_NESTING_DEPTH = 5

// Espelha automation_action_type. Os 9 tipos que o motor já executa hoje;
// o catálogo ampliado é da Fase 9.3.
const acaoSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().nonnegative(),
  name: z.string().min(1),
  type: z.enum([
    'create_task', 'reassign', 'move_stage', 'add_tag', 'remove_tag',
    'update_field', 'create_deal', 'log_activity', 'create_alert',
  ]),
  attributes: z.record(z.string(), z.unknown()),
})

const unidadeDuracao = z.enum(['minutes', 'hours', 'days', 'weeks', 'months'])

// Os 4 modos de espera da 9.1. Os modos por evento (contato respondeu, usuário
// respondeu, condição, ação do contato) entram na 9.4 — o campo `mode` é uma
// união aberta a eles sem migration.
const esperaSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().nonnegative(),
  name: z.string().min(1),
  type: z.literal('wait'),
  attributes: z.discriminatedUnion('mode', [
    z.object({ mode: z.literal('duration'), value: z.number().positive(), unit: unidadeDuracao }),
    z.object({
      mode: z.literal('specific_date'),
      date: z.string().min(1), // ISO ou `{{campo}}`
      ifPassed: z.enum(['continue', 'exit']).default('continue'),
    }),
    z.object({
      mode: z.literal('recurring'),
      frequency: z.enum(['weekly', 'monthly', 'yearly']),
      weekdays: z.array(z.number().int().min(1).max(7)).optional(),
      monthDay: z.number().int().min(1).max(31).optional(),
      nthWeekday: z.object({ nth: z.enum(['1', '2', '3', '4', 'last']), weekday: z.number().int().min(1).max(7) }).optional(),
      month: z.number().int().min(1).max(12).optional(),
      time: z.string().regex(/^\d{2}:\d{2}$/),
    }),
    z.object({
      mode: z.literal('appointment'),
      offsetDirection: z.enum(['before', 'after', 'at']),
      offsetValue: z.number().int().nonnegative().default(0),
      offsetUnit: unidadeDuracao.default('minutes'),
    }),
  ]),
  // Transversais, válidos para qualquer modo.
  businessWindow: z.object({
    weekdays: z.array(z.number().int().min(1).max(7)).min(1),
    start: z.string().regex(/^\d{2}:\d{2}$/),
    end: z.string().regex(/^\d{2}:\d{2}$/),
  }).refine((janela) => janela.start < janela.end, {
    // Expediente que cruza a meia-noite (ex.: 22:00–06:00) não é caso de uso
    // deste CRM agora — o algoritmo de `applyBusinessWindow` assume que
    // `start` e `end` caem no mesmo dia civil. Recusar aqui, na gravação, é
    // melhor do que aceitar e calcular um horário de retomada absurdo.
    message: 'A janela de horário comercial precisa começar e terminar no mesmo dia (start < end). Expediente que cruza a meia-noite não é suportado.',
  }).optional(),
  // ATENÇÃO — VALIDADOS, MAS NADA OS IMPLEMENTA AINDA (estado em 2026-09-10,
  // fim da Fase 9.1). O motor (`automation-enrollments.ts`) ignora os dois:
  // uma espera nunca "vence por tempo limite" hoje, então `exit` e `goto`
  // não têm efeito nenhum. A implementação é da FASE 9.4.
  // A UI da Fase 9.2 NÃO deve oferecer estes campos — um campo que o usuário
  // preenche e que não faz nada é pior do que campo ausente.
  onTimeout: z.enum(['continue', 'exit', 'goto']).default('continue'),
  timeoutGotoStepId: z.string().optional(),
})

const condicaoSchema = z.object({
  field: z.string().min(1),
  operator: z.enum(['equals', 'not_equals', 'gt', 'lt', 'gte', 'lte', 'between', 'contains', 'is_empty', 'is_not_empty']),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.union([z.string(), z.number()]))]).optional(),
})

// `z.lazy` porque um caminho contém passos, que podem conter outro se/então.
// `passoSchema` é declarado logo abaixo; a referência aqui só é resolvida dentro
// do callback do `z.lazy`, quando o módulo já terminou de inicializar as três
// constantes — por isso a ordem de declaração (ambas usam `function` hoisting
// implícito do `z.lazy`) não afeta o comportamento em runtime.
const seSenaoSchema: z.ZodType<unknown> = z.lazy(() =>
  z.object({
    id: z.string().min(1),
    order: z.number().int().nonnegative(),
    name: z.string().min(1),
    type: z.literal('if_else'),
    paths: z.array(z.object({
      id: z.string().min(1),
      label: z.string().min(1),
      conditions: z.array(condicaoSchema),
      steps: z.array(passoSchema),
    })).min(2),
  })
)

const passoSchema: z.ZodType<unknown> = z.lazy(() => z.union([acaoSchema, esperaSchema, seSenaoSchema]))

export const automationStepsSchema = z.array(passoSchema)

export type AutomationStep = z.infer<typeof acaoSchema> | z.infer<typeof esperaSchema> | {
  id: string; order: number; name: string; type: 'if_else'; paths: IfElsePath[]
}
export type IfElsePath = { id: string; label: string; conditions: z.infer<typeof condicaoSchema>[]; steps: AutomationStep[] }
export type AutomationStepList = AutomationStep[]

// As duas regras que o zod sozinho não expressa: unicidade global de `id` e
// profundidade máxima. Ambas são percorrendo a árvore uma vez.
function coletarProblemas(steps: AutomationStepList, profundidade: number, vistos: Set<string>, erros: string[]): void {
  if (profundidade > MAX_NESTING_DEPTH) {
    erros.push(`Aninhamento acima do limite de ${MAX_NESTING_DEPTH} níveis.`)
    return
  }
  for (const passo of steps) {
    if (vistos.has(passo.id)) erros.push(`Passo com id repetido: "${passo.id}".`)
    vistos.add(passo.id)
    if (passo.type === 'if_else') {
      // Unicidade do id do CAMINHO dentro do se/então: o cursor de execução
      // guarda a posição como `{ stepId, pathId }` e resolve a retomada
      // procurando o caminho pelo id. Dois caminhos com o mesmo id fariam uma
      // inscrição retomar dentro do caminho errado — silenciosamente.
      const idsDeCaminho = new Set<string>()
      for (const caminho of passo.paths) {
        if (idsDeCaminho.has(caminho.id)) {
          erros.push(`Caminho com id repetido no se/então "${passo.id}": "${caminho.id}".`)
        }
        idsDeCaminho.add(caminho.id)
      }
      for (const caminho of passo.paths) coletarProblemas(caminho.steps, profundidade + 1, vistos, erros)
    }
  }
}

export function validateSteps(
  input: unknown,
): { valid: true; steps: AutomationStepList } | { valid: false; errors: string[] } {
  const parsed = automationStepsSchema.safeParse(input)
  if (!parsed.success) {
    return { valid: false, errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) }
  }
  const steps = parsed.data as AutomationStepList
  const erros: string[] = []
  coletarProblemas(steps, 1, new Set(), erros)
  return erros.length > 0 ? { valid: false, errors: erros } : { valid: true, steps }
}
