# Fase V.2 — Pipeline (Funil reto + cartão K1 + arrasto + painel lateral)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o kanban genérico do Pipeline pelo quadro "Funil reto" da Fase V — cabeçalho com indicadores reais, etapas de largura proporcional, cartão K1, arrasto com `dnd-kit` e espaço de destino, e painel lateral do negócio com dados e conversa.

**Architecture:** Toda regra de layout e de leitura vira função pura em `src/lib/pipeline/`, testável sem DOM. O carregamento vira uma função `...WithClient` em `src/server/pipeline-board.ts` que reaproveita `computeForecast`, `computeFunnel` e `rankDealsNeedingAttention` — nenhum cálculo é refeito por outro caminho. A UI é composta de componentes pequenos em `src/components/pipeline/`, e o painel lateral reaproveita o carregamento do detalhe do negócio (extraído da página `deals/[id]`) e os componentes de conversa que já existem.

**Tech Stack:** Next.js 16.3.3 (App Router), React 19.2.8, Tailwind v4, `@dnd-kit/core@6.3.1` + `@dnd-kit/modifiers@9.0.0`, Supabase, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-09-12-fase-v-identidade-visual-design.md` (Bloco C, e Bloco A para as regras visuais)

## Global Constraints

- **Este NÃO é o Next.js que você conhece.** Antes de escrever qualquer código de rota, renderização ou navegação, leia o guia correspondente em `node_modules/next/dist/docs/` (ver `AGENTS.md`).
- **RLS é o único isolamento multi-tenant.** Nenhuma checagem de organização em código de aplicação. Teste de isolamento sempre com **dois usuários reais em duas organizações reais**, contra o Supabase de verdade — nunca mockando o cliente Supabase.
- **Server Actions retornam `ActionResult<T>`** (`{ ok: true, data }` ou `{ ok: false, message }`) e **nunca** `throw`. Quem chama verifica `result.ok`; nunca `try/catch` em volta da chamada.
- **`'use server'` não divide arquivo com outras exportações.** Funções puras em `nome.ts`; Server Actions em `nome.actions.ts` com `'use server'` no topo do arquivo.
- **Cores só por token semântico.** Proibida qualquer classe de cor fixa do Tailwind (`bg-gray-50`, `text-emerald-600`…) e qualquer hex literal — o teste `tests/unit/no-legacy-colors.test.ts` falha. Tokens disponíveis: `fundo`, `navegacao`, `superficie`, `superficie-2`, `foco`, `linha`, `linha-forte`, `texto-forte`, `texto`, `texto-suave`, `texto-apagado`, `destaque`, `sobre-destaque`, `sobre-etiqueta`, `ok`, `aviso`, `alerta`, `grafico-1..5`.
- **Nunca texto sobre `ok`.** `text-ok` é proibido pelo guard (contraste insuficiente no tema escuro).
- **Regras visuais (A.2), sem exceção:** proibido gradiente, glow, sombra decorativa e pílula. Sombra **apenas** no cartão levantado durante o arrasto e em superfícies sobrepostas (painel lateral, menus, diálogos). Raio de canto de 0 a 4px. Estrutura por linhas de 1px. **Todo número em JetBrains Mono** (`font-mono`) com `tabular-nums`. Rótulos de seção em mono, caixa-alta, `tracking-[0.12em]`, `texto-apagado`. Ícones lucide com `strokeWidth={1.7}`, nunca preenchidos nem coloridos.
- **Nome do cliente:** sempre `13.5px`, peso 700, `texto-forte`, quebrando em até **duas** linhas antes de reticências. Requisito literal do usuário — não "melhore" isso.
- **Os dois temas.** Tudo que for construído precisa ficar legível em `dark` e em `light`; nada pode depender de uma cor só existir num tema.
- **Verificação obrigatória ao fim de cada task:** `npx tsc --noEmit`, `npm run lint` sem erro novo e a suíte dos arquivos tocados. `npm run build` e a suíte completa rodam como chamada Bash **bloqueante** com timeout alto, **nunca** em background.
- **`npm run seed` e `.env.local` apontam para a nuvem de produção — jamais rodar.** Só `seed:local` / `.env.test`.
- **Nenhuma migration nesta sub-fase.** Se você achar que precisa de uma, pare e reporte.

## Decisões deste plano além da spec

1. **`isDealStalled` é um predicado único, usado pelo indicador "Travados" e pelo friso do cartão.** A spec descreve o friso por três razões (`stuck_in_stage`, `no_recent_activity`, `overdue_task`) e o indicador só por "parados". Usar critérios diferentes produziria "8 travados" no topo com 30 frisos de alerta no quadro — incoerência que aparece na primeira demonstração. **Custo se estiver errado:** o indicador conta mais negócios do que "travado" sugere; muda-se o predicado num lugar só.
2. **A conversão do encaixe é `count[i] / count[i-1]`**, derivada do `dropoffPct` de `computeFunnel` (`100 - dropoffPct`), não um cálculo novo. Quando `dropoffPct` é `null` (etapa anterior sem entradas nos 90 dias), mostra `—`.
3. **"Conversão geral" é `pctOfTop` da última etapa aberta** do funil de 90 dias — a fração do topo que chegou ao fim do funil aberto. Etapas `won`/`lost` ficam fora, como `computeFunnel` já assume.
4. **O painel lateral carrega pelo servidor, via `?negocio=<id>` na própria rota `/pipeline`.** Não há rota paralela nem action de carregamento: `PipelinePage` lê o parâmetro e carrega o detalhe. É o caminho que o App Router já oferece, mantém o estado compartilhável e faz `Esc`/voltar funcionarem de graça. **Custo se estiver errado:** abrir o painel custa um round-trip; se ficar lento, troca-se por uma rota paralela sem mudar os componentes.
5. **`@dnd-kit/sortable` não entra.** Não existe ordenação manual (não há coluna de posição em `deals`), então `core` + `modifiers` bastam. Verificado nesta sessão: `@dnd-kit/core@6.3.1` monta `DndContext`/`useDraggable`/`useDroppable` com `PointerSensor` e `KeyboardSensor` no React 19.2.8 sem erro nem aviso de console, e `tsc --noEmit` passa.
7. **O painel lateral reaproveita o carregamento e os componentes compartilhados do detalhe do negócio, mas não o formulário inteiro.** `DealDetailClient` é um componente de edição de ~310 linhas; embutí-lo num painel de 2/3 de largura duplicaria formulários e daria duas telas de edição divergindo. O painel mostra os dados em leitura com as ações que a spec pede (mover etapa, Ganho, Perdido, "+ tarefa"), reusa `EntityTasksPanel`, `TagPicker`, `CustomFieldsPanel` e `Timeline`, e manda para `/deals/[id]` pelo botão "Abrir página ↗" quando o usuário quer editar tudo. **Custo se estiver errado:** um campo que o usuário queria editar sem sair do quadro exige um clique a mais; acrescenta-se o campo depois, sem refazer nada.

6. **`KanbanBoard` (`src/components/kanban/kanban-board.tsx`) é removido ao fim da Task 6.** Ele só é usado pelo Pipeline; manter os dois é manter dois quadros divergindo.

---

## Estrutura de arquivos

**Criar:**
- `src/lib/pipeline/board.ts` — funções puras: larguras das etapas, ordem da coluna, posição do espaço de destino, `isDealStalled`, formatação de dias.
- `src/lib/pipeline/indicators.ts` — funções puras dos quatro indicadores e da conversão de encaixe, a partir dos resultados de `computeForecast`/`computeFunnel`.
- `src/server/pipeline-board.ts` — `loadPipelineBoardWithClient(supabase, { organizationId, pipelineId, now? })`.
- `src/server/deal-detail.ts` — `loadDealDetailWithClient(supabase, dealId)`, extraído da página do negócio.
- `src/components/pipeline/board-header.tsx` — faixa de indicadores + seletor de pipeline + favorito.
- `src/components/pipeline/stage-column.tsx` — cabeçalho da etapa, encaixe de conversão, lista de cartões.
- `src/components/pipeline/deal-card.tsx` — cartão K1.
- `src/components/pipeline/board.tsx` — `DndContext`, espaço de destino, movimento otimista, diálogo de perda.
- `src/components/pipeline/deal-drawer.tsx` — casca do painel lateral (URL, `Esc`, foco).
- `src/components/pipeline/deal-drawer-data.tsx` — coluna esquerda do painel.
- `src/components/pipeline/deal-drawer-conversation.tsx` — coluna direita do painel.
- `src/components/pipeline/stage-ruler.tsx` — régua de etapas clicável.
- Testes espelhando cada um em `tests/`.

**Modificar:**
- `src/app/(app)/pipeline/page.tsx` — passa a usar `loadPipelineBoardWithClient` e a carregar o negócio do painel.
- `src/app/(app)/pipeline/pipeline-kanban-client.tsx` → renomeado para `pipeline-board-client.tsx`.
- `src/app/(app)/deals/[id]/page.tsx` — passa a usar `loadDealDetailWithClient`.

**Remover:**
- `src/components/kanban/kanban-board.tsx` e seu teste (Task 6).

---
### Task 1: Funções puras do quadro

**Files:**
- Create: `src/lib/pipeline/board.ts`
- Test: `tests/pipeline-board-lib.test.ts`

**Interfaces:**
- Consumes: `AttentionReason` de `src/lib/home.ts`.
- Produces: `type BoardDeal`, `STALLED_REASONS`, `isDealStalled(reasons)`, `computeStageWidths(values, available, min?)`, `sortStageDeals(deals)`, `dropIndex(dealsWithoutDragged, dragged)`, `daysSince(iso, now)`.

- [ ] **Step 1: Escreva o teste que falha**

Crie `tests/pipeline-board-lib.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import {
  STALLED_REASONS,
  isDealStalled,
  computeStageWidths,
  sortStageDeals,
  dropIndex,
  daysSince,
  type BoardDeal,
} from '@/lib/pipeline/board'

function deal(over: Partial<BoardDeal> & { id: string }): BoardDeal {
  return {
    id: over.id,
    title: 'Negócio',
    stageId: 'stage-1',
    clientName: 'Cliente',
    value: 0,
    ownerName: null,
    stageEnteredAt: '2026-09-01T00:00:00.000Z',
    reasons: [],
    nextTask: null,
    unreadCount: 0,
    tags: [],
    ...over,
  }
}

describe('isDealStalled', () => {
  it('marca parado, sem atividade e tarefa atrasada', () => {
    expect(STALLED_REASONS).toEqual(['stuck_in_stage', 'no_recent_activity', 'overdue_task'])
    expect(isDealStalled(['stuck_in_stage'])).toBe(true)
    expect(isDealStalled(['no_recent_activity'])).toBe(true)
    expect(isDealStalled(['overdue_task'])).toBe(true)
  })

  it('não marca as razões que são só contexto', () => {
    expect(isDealStalled([])).toBe(false)
    expect(isDealStalled(['closing_soon', 'high_value', 'no_upcoming_task'])).toBe(false)
  })
})

describe('computeStageWidths', () => {
  it('reparte só o espaço que sobra depois dos mínimos, proporcional ao valor', () => {
    // 3 etapas, mínimo 272 => 816 de mínimo; sobram 300 para repartir em 50/30/20.
    expect(computeStageWidths([500, 300, 200], 1116, 272)).toEqual([422, 362, 332])
  })

  it('deixa no mínimo a etapa com valor zero', () => {
    expect(computeStageWidths([100, 0], 744, 272)).toEqual([472, 272])
  })

  it('deixa todas no mínimo quando nenhuma tem valor', () => {
    expect(computeStageWidths([0, 0], 1000, 272)).toEqual([272, 272])
  })

  it('deixa todas no mínimo quando o espaço não cabe (o quadro rola)', () => {
    expect(computeStageWidths([500, 300, 200], 400, 272)).toEqual([272, 272, 272])
  })

  it('devolve lista vazia sem etapas', () => {
    expect(computeStageWidths([], 1000, 272)).toEqual([])
  })

  it('nunca perde nem cria pixel: a soma bate com o disponível', () => {
    const widths = computeStageWidths([7, 11, 13], 1000, 272)
    expect(widths.reduce((a, b) => a + b, 0)).toBe(1000)
  })
})

describe('sortStageDeals', () => {
  it('põe quem pede atenção primeiro e depois ordena por maior valor', () => {
    const deals = [
      deal({ id: 'calmo-alto', value: 900 }),
      deal({ id: 'parado-baixo', value: 100, reasons: ['stuck_in_stage'] }),
      deal({ id: 'calmo-baixo', value: 50 }),
      deal({ id: 'parado-alto', value: 500, reasons: ['overdue_task'] }),
    ]
    expect(sortStageDeals(deals).map((d) => d.id)).toEqual([
      'parado-alto', 'parado-baixo', 'calmo-alto', 'calmo-baixo',
    ])
  })

  it('trata valor nulo como zero e desempata por id para ser estável', () => {
    const deals = [deal({ id: 'b', value: null }), deal({ id: 'a', value: null })]
    expect(sortStageDeals(deals).map((d) => d.id)).toEqual(['a', 'b'])
  })

  it('não altera a lista recebida', () => {
    const deals = [deal({ id: 'a', value: 1 }), deal({ id: 'b', value: 2 })]
    sortStageDeals(deals)
    expect(deals.map((d) => d.id)).toEqual(['a', 'b'])
  })
})

describe('dropIndex', () => {
  it('devolve a posição exata em que o cartão vai ficar na coluna de destino', () => {
    const destino = [
      deal({ id: 'x', value: 800, reasons: ['stuck_in_stage'] }),
      deal({ id: 'y', value: 600 }),
      deal({ id: 'z', value: 100 }),
    ]
    expect(dropIndex(destino, deal({ id: 'novo', value: 300 }))).toBe(2)
    expect(dropIndex(destino, deal({ id: 'novo', value: 900, reasons: ['overdue_task'] }))).toBe(0)
    expect(dropIndex(destino, deal({ id: 'novo', value: 1 }))).toBe(3)
  })

  it('devolve 0 numa coluna vazia', () => {
    expect(dropIndex([], deal({ id: 'novo', value: 10 }))).toBe(0)
  })
})

describe('daysSince', () => {
  it('conta dias inteiros completos', () => {
    const now = new Date('2026-09-13T12:00:00.000Z')
    expect(daysSince('2026-09-13T11:00:00.000Z', now)).toBe(0)
    expect(daysSince('2026-09-12T11:00:00.000Z', now)).toBe(1)
    expect(daysSince('2026-08-14T12:00:00.000Z', now)).toBe(30)
  })

  it('devolve 0 para data futura ou inválida', () => {
    const now = new Date('2026-09-13T12:00:00.000Z')
    expect(daysSince('2026-09-20T00:00:00.000Z', now)).toBe(0)
    expect(daysSince('nao-e-data', now)).toBe(0)
  })
})
```

- [ ] **Step 2: Rode o teste e confirme que falha**

Run: `npx vitest run tests/pipeline-board-lib.test.ts`
Expected: FAIL — `Failed to resolve import "@/lib/pipeline/board"`.

- [ ] **Step 3: Escreva a implementação**

Crie `src/lib/pipeline/board.ts`:

```ts
import type { AttentionReason } from '@/lib/home'

/**
 * Regras puras do quadro do Pipeline (Fase V.2 — Bloco C da spec).
 *
 * Sem I/O e sem DOM: o servidor monta os dados, este módulo decide largura,
 * ordem e posição. É o que torna o soltar previsível — o cartão vai parar
 * exatamente onde o espaço de destino mostrou.
 */

export type BoardDeal = {
  id: string
  title: string
  stageId: string
  /** Empresa, ou contato quando o negócio não tem empresa (A.2.6). */
  clientName: string
  value: number | null
  ownerName: string | null
  stageEnteredAt: string
  reasons: AttentionReason[]
  nextTask: { id: string; title: string; dueDate: string | null } | null
  unreadCount: number
  tags: { id: string; name: string; color: string }[]
}

/**
 * As três razões que acendem o friso de alerta do cartão e alimentam o
 * indicador "Travados". As outras razões de `rankDealsNeedingAttention`
 * (`closing_soon`, `high_value`, `no_upcoming_task`) são contexto, não
 * problema: `no_upcoming_task` sozinha marcaria quase todo negócio do quadro.
 */
export const STALLED_REASONS = ['stuck_in_stage', 'no_recent_activity', 'overdue_task'] as const

export function isDealStalled(reasons: AttentionReason[]): boolean {
  return reasons.some((r) => (STALLED_REASONS as readonly string[]).includes(r))
}

const DAY_MS = 86_400_000

/** Dias inteiros completos desde `iso`. 0 para futuro ou data inválida. */
export function daysSince(iso: string, now: Date = new Date()): number {
  const start = new Date(iso).getTime()
  if (Number.isNaN(start)) return 0
  const diff = now.getTime() - start
  if (diff <= 0) return 0
  return Math.floor(diff / DAY_MS)
}

/**
 * Largura de cada etapa aberta. Cada uma recebe `min`; o que sobra do espaço
 * disponível é repartido em proporção ao valor em aberto. Etapa sem valor fica
 * no mínimo. Se os mínimos já não cabem, todas ficam no mínimo e o quadro rola
 * na horizontal.
 *
 * A sobra da divisão inteira vai para a etapa de maior valor, para que a soma
 * feche exatamente com `available` e não apareça uma fresta de 1-2px no fim.
 */
export function computeStageWidths(values: number[], available: number, min = 272): number[] {
  if (values.length === 0) return []

  const widths = values.map(() => min)
  const extra = available - min * values.length
  if (extra <= 0) return widths

  const total = values.reduce((sum, v) => sum + Math.max(0, v), 0)
  if (total <= 0) return widths

  let distributed = 0
  for (let i = 0; i < values.length; i++) {
    const share = Math.floor((Math.max(0, values[i]) / total) * extra)
    widths[i] += share
    distributed += share
  }

  const remainder = extra - distributed
  if (remainder > 0) {
    let biggest = 0
    for (let i = 1; i < values.length; i++) {
      if (Math.max(0, values[i]) > Math.max(0, values[biggest])) biggest = i
    }
    widths[biggest] += remainder
  }

  return widths
}

/**
 * Ordem fixa da coluna: primeiro quem pede atenção, depois maior valor.
 * Não existe ordem manual (não há coluna de posição em `deals`), então esta é
 * a única ordem — e é o que faz o espaço de destino poder prometer a posição.
 * Desempate por `id` para a ordem ser estável entre renderizações.
 */
export function sortStageDeals(deals: BoardDeal[]): BoardDeal[] {
  return [...deals].sort((a, b) => {
    const stalledA = isDealStalled(a.reasons)
    const stalledB = isDealStalled(b.reasons)
    if (stalledA !== stalledB) return stalledA ? -1 : 1
    const valueA = a.value ?? 0
    const valueB = b.value ?? 0
    if (valueA !== valueB) return valueB - valueA
    return a.id.localeCompare(b.id)
  })
}

/**
 * Índice em que `dragged` vai ficar na coluna de destino, dada a mesma ordem
 * de `sortStageDeals`. `dealsWithoutDragged` são os cartões da coluna de
 * destino sem o cartão arrastado.
 */
export function dropIndex(dealsWithoutDragged: BoardDeal[], dragged: BoardDeal): number {
  const ordered = sortStageDeals([...dealsWithoutDragged, dragged])
  return ordered.findIndex((d) => d.id === dragged.id)
}
```

- [ ] **Step 4: Rode o teste e confirme que passa**

Run: `npx vitest run tests/pipeline-board-lib.test.ts`
Expected: PASS, todos os casos.

- [ ] **Step 5: Verifique e faça o commit**

```bash
npx tsc --noEmit && npm run lint
git add src/lib/pipeline/board.ts tests/pipeline-board-lib.test.ts
git commit -m "feat(pipeline): regras puras do quadro (larguras, ordem, espaco de destino)"
```

---
### Task 2: Indicadores do cabeçalho, derivados das funções que já existem

A spec é explícita: **reaproveitar `computeForecast` e `computeFunnel`, não recalcular por outro caminho.** Este módulo só traduz o resultado delas para os quatro números do cabeçalho e para a conversão de encaixe entre etapas.

**Files:**
- Create: `src/lib/pipeline/indicators.ts`
- Test: `tests/pipeline-indicators.test.ts`

**Interfaces:**
- Consumes: `ForecastResult` de `src/lib/reports/forecast.ts`, `FunnelResult` de `src/lib/reports/funnel.ts`, `BoardDeal`/`isDealStalled` de `src/lib/pipeline/board.ts`.
- Produces: `type BoardIndicators`, `computeBoardIndicators({ forecast, funnel, openDeals })`, `stageEntryConversions(funnel)`.

- [ ] **Step 1: Escreva o teste que falha**

Crie `tests/pipeline-indicators.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { computeBoardIndicators, stageEntryConversions } from '@/lib/pipeline/indicators'
import type { BoardDeal } from '@/lib/pipeline/board'
import type { ForecastResult } from '@/lib/reports/forecast'
import type { FunnelResult } from '@/lib/reports/funnel'

const forecast: ForecastResult = {
  totals: { pipelineTotal: 114500, weighted: 41300, likely: 60000, closed: 22000 },
  byOwner: [],
  byMonth: [],
  unprobabilized: 0,
}

const funnel: FunnelResult = {
  steps: [
    { label: 'Entrada', count: 100, pctOfTop: 100, dropoffPct: null },
    { label: 'Qualificação', count: 60, pctOfTop: 60, dropoffPct: 40 },
    { label: 'Proposta', count: 30, pctOfTop: 30, dropoffPct: 50 },
  ],
}

function deal(over: Partial<BoardDeal> & { id: string }): BoardDeal {
  return {
    id: over.id, title: 'N', stageId: 's', clientName: 'C', value: 0, ownerName: null,
    stageEnteredAt: '2026-09-01T00:00:00.000Z', reasons: [], nextTask: null, unreadCount: 0, tags: [],
    ...over,
  }
}

describe('computeBoardIndicators', () => {
  it('tira Em aberto e Previsão do forecast, sem recalcular', () => {
    const result = computeBoardIndicators({ forecast, funnel, openDeals: [] })
    expect(result.openValue).toBe(114500)
    expect(result.forecastWeighted).toBe(41300)
  })

  it('usa o pctOfTop da última etapa aberta como conversão geral', () => {
    expect(computeBoardIndicators({ forecast, funnel, openDeals: [] }).overallConversionPct).toBe(30)
  })

  it('devolve null na conversão geral quando não há histórico no topo', () => {
    const vazio: FunnelResult = {
      steps: [
        { label: 'Entrada', count: 0, pctOfTop: 0, dropoffPct: null },
        { label: 'Proposta', count: 0, pctOfTop: 0, dropoffPct: null },
      ],
    }
    expect(computeBoardIndicators({ forecast, funnel: vazio, openDeals: [] }).overallConversionPct).toBeNull()
  })

  it('devolve null na conversão geral com menos de duas etapas', () => {
    const uma: FunnelResult = { steps: [{ label: 'Entrada', count: 9, pctOfTop: 100, dropoffPct: null }] }
    expect(computeBoardIndicators({ forecast, funnel: uma, openDeals: [] }).overallConversionPct).toBeNull()
  })

  it('soma valor e quantidade só dos abertos travados', () => {
    const result = computeBoardIndicators({
      forecast,
      funnel,
      openDeals: [
        deal({ id: 'a', value: 1000, reasons: ['stuck_in_stage'] }),
        deal({ id: 'b', value: 500, reasons: ['overdue_task'] }),
        deal({ id: 'c', value: 9000, reasons: ['closing_soon', 'no_upcoming_task'] }),
        deal({ id: 'd', value: null, reasons: ['no_recent_activity'] }),
      ],
    })
    expect(result.stalledValue).toBe(1500)
    expect(result.stalledCount).toBe(3)
  })
})

describe('stageEntryConversions', () => {
  it('devolve a conversão de cada encaixe como o complemento da queda', () => {
    expect(stageEntryConversions(funnel)).toEqual([null, 60, 50])
  })

  it('devolve null no encaixe cuja etapa anterior não teve entradas', () => {
    const semHistorico: FunnelResult = {
      steps: [
        { label: 'Entrada', count: 0, pctOfTop: 0, dropoffPct: null },
        { label: 'Proposta', count: 0, pctOfTop: 0, dropoffPct: null },
      ],
    }
    expect(stageEntryConversions(semHistorico)).toEqual([null, null])
  })
})
```

- [ ] **Step 2: Rode o teste e confirme que falha**

Run: `npx vitest run tests/pipeline-indicators.test.ts`
Expected: FAIL — `Failed to resolve import "@/lib/pipeline/indicators"`.

- [ ] **Step 3: Escreva a implementação**

Crie `src/lib/pipeline/indicators.ts`:

```ts
import { isDealStalled, type BoardDeal } from './board'
import type { ForecastResult } from '@/lib/reports/forecast'
import type { FunnelResult } from '@/lib/reports/funnel'

/**
 * Os quatro indicadores do cabeçalho do quadro (spec C.1).
 *
 * Nada aqui recalcula valor ou conversão: `Em aberto` e `Previsão` saem de
 * `computeForecast`, `Conversão geral` e os encaixes saem de `computeFunnel`.
 * Só `Travados` é somado aqui, e a partir do mesmo predicado que acende o
 * friso do cartão — o número do topo tem que explicar os frisos do quadro.
 */

export type BoardIndicators = {
  openValue: number
  forecastWeighted: number
  /** `null` quando não há histórico suficiente — a UI mostra "—", nunca "0%". */
  overallConversionPct: number | null
  stalledValue: number
  stalledCount: number
}

export function computeBoardIndicators(input: {
  forecast: ForecastResult
  funnel: FunnelResult
  /** Só os negócios das etapas abertas do pipeline exibido. */
  openDeals: BoardDeal[]
}): BoardIndicators {
  const { forecast, funnel, openDeals } = input

  const stalled = openDeals.filter((d) => isDealStalled(d.reasons))

  const steps = funnel.steps
  const overallConversionPct =
    steps.length < 2 || steps[0].count === 0 ? null : steps[steps.length - 1].pctOfTop

  return {
    openValue: forecast.totals.pipelineTotal,
    forecastWeighted: forecast.totals.weighted,
    overallConversionPct,
    stalledValue: stalled.reduce((sum, d) => sum + (d.value ?? 0), 0),
    stalledCount: stalled.length,
  }
}

/**
 * Conversão no encaixe entre etapas consecutivas: a fração que passou da etapa
 * anterior para esta. É o complemento da queda que `computeFunnel` já calcula —
 * `null` na primeira etapa e sempre que a etapa anterior não teve entradas no
 * período (a UI mostra "—", nunca "0%").
 */
export function stageEntryConversions(funnel: FunnelResult): (number | null)[] {
  return funnel.steps.map((step) =>
    step.dropoffPct === null ? null : Math.round((100 - step.dropoffPct) * 10) / 10,
  )
}
```

- [ ] **Step 4: Rode o teste e confirme que passa**

Run: `npx vitest run tests/pipeline-indicators.test.ts`
Expected: PASS.

- [ ] **Step 5: Verifique e faça o commit**

```bash
npx tsc --noEmit && npm run lint
git add src/lib/pipeline/indicators.ts tests/pipeline-indicators.test.ts
git commit -m "feat(pipeline): indicadores do cabecalho derivados de forecast e funnel"
```

---
### Task 3: Carregamento do quadro no servidor

**Files:**
- Create: `src/server/pipeline-board.ts`
- Test: `tests/integration/pipeline-board.test.ts`

**Interfaces:**
- Consumes: `computeForecast` (`src/lib/reports/forecast.ts`), `computeFunnel` (`src/lib/reports/funnel.ts`), `rankDealsNeedingAttention` (`src/lib/home.ts`), `computeBoardIndicators`/`stageEntryConversions` (Task 2), `BoardDeal`/`daysSince` (Task 1).
- Produces: `type BoardStage`, `type PipelineBoardData`, `loadPipelineBoardWithClient(supabase, { organizationId, pipelineId, now? })`.

**Notas de contexto que o servidor precisa saber:**
- `rankDealsNeedingAttention` **descarta** os negócios sem nenhuma razão. O quadro precisa das razões de **todos** os abertos, inclusive lista vazia — monte um `Map<dealId, reasons>` a partir do retorno e use `?? []`.
- `deals.value` é `numeric`: o cliente Supabase devolve `number | null`.
- `deals_contact_or_company_required` garante contato **ou** empresa, então `clientName` nunca fica vazio.
- Nenhuma query filtra organização em código: o `.eq('organization_id', …)` existe para escopo de consulta, **a RLS é quem isola**. O teste prova isso com duas organizações reais.

- [ ] **Step 1: Escreva o teste que falha**

Crie `tests/integration/pipeline-board.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createOrganizationWithClient } from '@/server/organizations'
import { loadPipelineBoardWithClient } from '@/server/pipeline-board'
import { takeIdentity, adminClient } from '../helpers/supabase'

const admin = adminClient()

async function buildPipeline(client: ReturnType<typeof adminClient>, organizationId: string, label: string) {
  const { data: pipeline } = await admin
    .from('pipelines').insert({ organization_id: organizationId, name: `Funil ${label}` }).select('id').single()
  const { data: stages } = await admin.from('pipeline_stages').insert([
    { pipeline_id: pipeline!.id, name: 'Entrada', position: 1, stage_type: 'open', probability: 10 },
    { pipeline_id: pipeline!.id, name: 'Proposta', position: 2, stage_type: 'open', probability: 50 },
    { pipeline_id: pipeline!.id, name: 'Ganho', position: 3, stage_type: 'won' },
    { pipeline_id: pipeline!.id, name: 'Perdido', position: 4, stage_type: 'lost' },
  ]).select('id, name, stage_type, position')
  return { pipelineId: pipeline!.id, stages: stages! }
}

describe('loadPipelineBoardWithClient', () => {
  it('monta etapas, cartões e indicadores do pipeline do usuário', async () => {
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `Board Org ${Date.now()}`)
    const { pipelineId, stages } = await buildPipeline(admin, org.id, 'A')
    const entrada = stages.find((s) => s.name === 'Entrada')!
    const proposta = stages.find((s) => s.name === 'Proposta')!

    const { data: company } = await admin
      .from('companies').insert({ organization_id: org.id, name: 'Acme Ltda' }).select('id').single()
    const { data: contact } = await admin
      .from('contacts').insert({ organization_id: org.id, name: 'Joana Dias' }).select('id').single()

    const trintaDiasAtras = new Date(Date.now() - 30 * 86_400_000).toISOString()

    const { data: deals } = await admin.from('deals').insert([
      {
        organization_id: org.id, title: 'Implantação anual', pipeline_id: pipelineId, stage_id: entrada.id,
        company_id: company!.id, value: 10000, probability: 40, owner_id: owner.id,
        stage_entered_at: trintaDiasAtras,
      },
      {
        organization_id: org.id, title: 'Piloto', pipeline_id: pipelineId, stage_id: proposta.id,
        contact_id: contact!.id, value: 2000, probability: 50, owner_id: owner.id,
      },
    ]).select('id, title')

    const board = await loadPipelineBoardWithClient(owner.client, { organizationId: org.id, pipelineId })

    // Etapas abertas vêm ordenadas por position, com valor e contagem próprios.
    const abertas = board.stages.filter((s) => s.stageType === 'open')
    expect(abertas.map((s) => s.name)).toEqual(['Entrada', 'Proposta'])
    expect(abertas[0].openValue).toBe(10000)
    expect(abertas[0].openCount).toBe(1)
    expect(abertas[0].avgDaysInStage).toBe(30)

    // O cartão mostra a empresa; sem empresa, o contato (A.2.6).
    const anual = board.deals.find((d) => d.title === 'Implantação anual')!
    const piloto = board.deals.find((d) => d.title === 'Piloto')!
    expect(anual.clientName).toBe('Acme Ltda')
    expect(piloto.clientName).toBe('Joana Dias')

    // 30 dias parado sem atividade e sem tarefa: friso de alerta.
    expect(anual.reasons).toContain('stuck_in_stage')
    expect(anual.reasons).toContain('no_recent_activity')

    // Indicadores: Em aberto é a soma dos abertos; Previsão é ponderada pela probabilidade.
    expect(board.indicators.openValue).toBe(12000)
    expect(board.indicators.forecastWeighted).toBe(10000 * 0.4 + 2000 * 0.5)
    expect(board.indicators.stalledCount).toBeGreaterThanOrEqual(1)

    expect(deals).toHaveLength(2)
  }, 30_000)

  it('traz o próximo passo e o selo de conversas não lidas', async () => {
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `Board Org ${Date.now()}`)
    const { pipelineId, stages } = await buildPipeline(admin, org.id, 'B')
    const entrada = stages.find((s) => s.name === 'Entrada')!

    const { data: contact } = await admin
      .from('contacts').insert({ organization_id: org.id, name: 'Rui Melo' }).select('id').single()
    const { data: deal } = await admin.from('deals').insert({
      organization_id: org.id, title: 'Renovação', pipeline_id: pipelineId, stage_id: entrada.id,
      contact_id: contact!.id, value: 500, owner_id: owner.id,
    }).select('id').single()

    await admin.from('tasks').insert([
      { organization_id: org.id, title: 'Ligar amanhã', deal_id: deal!.id, due_date: '2030-01-02', status: 'pending' },
      { organization_id: org.id, title: 'Ligar hoje', deal_id: deal!.id, due_date: '2030-01-01', status: 'pending' },
      { organization_id: org.id, title: 'Já feita', deal_id: deal!.id, due_date: '2029-01-01', status: 'completed' },
    ])
    await admin.from('conversations').insert({
      organization_id: org.id, contact_id: contact!.id, channel: 'email', unread_count: 3,
    })

    const board = await loadPipelineBoardWithClient(owner.client, { organizationId: org.id, pipelineId })
    const card = board.deals.find((d) => d.title === 'Renovação')!

    expect(card.nextTask?.title).toBe('Ligar hoje') // a de prazo mais próximo, e nunca uma concluída
    expect(card.unreadCount).toBe(3)
  }, 30_000)

  it('não vaza nada entre organizações: a RLS é o único isolamento', async () => {
    const a = await takeIdentity()
    const orgA = await createOrganizationWithClient(a.client, `Board A ${Date.now()}`)
    const { pipelineId: pipelineA, stages: stagesA } = await buildPipeline(admin, orgA.id, 'RLS-A')
    const { data: contactA } = await admin
      .from('contacts').insert({ organization_id: orgA.id, name: 'Segredo A' }).select('id').single()
    await admin.from('deals').insert({
      organization_id: orgA.id, title: 'Negócio secreto de A', pipeline_id: pipelineA,
      stage_id: stagesA.find((s) => s.name === 'Entrada')!.id, contact_id: contactA!.id, value: 99999,
    })

    const b = await takeIdentity()
    await createOrganizationWithClient(b.client, `Board B ${Date.now()}`)

    // B pede exatamente o pipeline de A, com o organization_id de A. A RLS tem que
    // devolver um quadro vazio, não os dados de A.
    const board = await loadPipelineBoardWithClient(b.client, { organizationId: orgA.id, pipelineId: pipelineA })
    expect(board.stages).toEqual([])
    expect(board.deals).toEqual([])
    expect(board.indicators.openValue).toBe(0)
  }, 30_000)
})
```

- [ ] **Step 2: Rode o teste e confirme que falha**

Run: `npx vitest run tests/integration/pipeline-board.test.ts`
Expected: FAIL — `Failed to resolve import "@/server/pipeline-board"`.

- [ ] **Step 3: Escreva a implementação**

Crie `src/server/pipeline-board.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { computeForecast, type ForecastDealRow } from '@/lib/reports/forecast'
import { computeFunnel, type FunnelEntryRow } from '@/lib/reports/funnel'
import { rankDealsNeedingAttention, type AttentionReason } from '@/lib/home'
import { getLocalDateISO } from '@/lib/dates'
import { daysSince, type BoardDeal } from '@/lib/pipeline/board'
import { computeBoardIndicators, stageEntryConversions, type BoardIndicators } from '@/lib/pipeline/indicators'

/**
 * Carrega tudo que o quadro do Pipeline mostra (Fase V.2 — spec C.1/C.2).
 *
 * Os indicadores saem de `computeForecast`/`computeFunnel` e as razões de
 * atenção de `rankDealsNeedingAttention` — as mesmas funções da Home e dos
 * Relatórios. Nada é recalculado por um segundo caminho, senão o quadro e o
 * relatório discordam na frente do cliente.
 *
 * O isolamento entre organizações é da RLS: os `.eq('organization_id', …)`
 * daqui são escopo de consulta, não barreira.
 */

const FUNNEL_WINDOW_DAYS = 90

export type BoardStage = {
  id: string
  name: string
  position: number
  stageType: 'open' | 'won' | 'lost'
  /** Soma dos abertos nesta etapa (0 em etapas won/lost). */
  openValue: number
  openCount: number
  /** Média de dias na etapa dos abertos; `null` quando a etapa está vazia. */
  avgDaysInStage: number | null
  /** Conversão vinda da etapa anterior nos últimos 90 dias; `null` sem histórico. */
  entryConversionPct: number | null
  /** Total fechado no mês corrente — só em etapas won/lost. */
  closedThisMonth: number
}

export type PipelineBoardData = {
  stages: BoardStage[]
  deals: BoardDeal[]
  indicators: BoardIndicators
}

const EMPTY_INDICATORS: BoardIndicators = {
  openValue: 0, forecastWeighted: 0, overallConversionPct: null, stalledValue: 0, stalledCount: 0,
}

function startOfLocalMonth(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
}

export async function loadPipelineBoardWithClient(
  supabase: SupabaseClient<Database>,
  input: { organizationId: string; pipelineId: string; now?: Date },
): Promise<PipelineBoardData> {
  const { organizationId, pipelineId } = input
  const now = input.now ?? new Date()

  const { data: stagesRaw, error: stagesError } = await supabase
    .from('pipeline_stages')
    .select('id, name, position, stage_type, probability')
    .eq('pipeline_id', pipelineId)
    .order('position')
  if (stagesError) throw stagesError
  if (!stagesRaw || stagesRaw.length === 0) {
    return { stages: [], deals: [], indicators: EMPTY_INDICATORS }
  }

  const { data: dealsRaw, error: dealsError } = await supabase
    .from('deals')
    .select('id, title, stage_id, value, probability, expected_close_date, closed_at, owner_id, stage_entered_at, contact_id, contacts(name), companies(name), profiles(full_name, email), deal_tags(tags(id, name, color))')
    .eq('organization_id', organizationId)
    .eq('pipeline_id', pipelineId)
  if (dealsError) throw dealsError

  const stageById = new Map(stagesRaw.map((s) => [s.id, s]))
  const rows = dealsRaw ?? []
  const openRows = rows.filter((r) => stageById.get(r.stage_id)?.stage_type === 'open')
  const openIds = openRows.map((r) => r.id)
  const contactIds = [...new Set(openRows.map((r) => r.contact_id).filter((id): id is string => id !== null))]

  // --- Sinais de atenção: mesmas consultas da Home, mesmo ranqueador. ---
  const activities = openIds.length
    ? (await supabase.from('activities').select('deal_id, occurred_at')
        .in('deal_id', openIds).order('occurred_at', { ascending: false })).data ?? []
    : []
  const latestActivityByDeal = new Map<string, string>()
  for (const a of activities) {
    if (a.deal_id && !latestActivityByDeal.has(a.deal_id)) latestActivityByDeal.set(a.deal_id, a.occurred_at)
  }

  const openTasks = openIds.length
    ? (await supabase.from('tasks').select('id, title, deal_id, due_date')
        .in('deal_id', openIds).eq('status', 'pending')).data ?? []
    : []
  const today = getLocalDateISO(now)
  const overdueDealIds = new Set(
    openTasks.filter((t) => t.deal_id && t.due_date && t.due_date < today).map((t) => t.deal_id as string),
  )
  const upcomingDealIds = new Set(
    openTasks.filter((t) => t.deal_id && t.due_date && t.due_date >= today).map((t) => t.deal_id as string),
  )

  // Próximo passo: a pendente de prazo mais próximo. Sem prazo entra por último —
  // uma tarefa sem data não é o próximo passo enquanto houver uma com data.
  const nextTaskByDeal = new Map<string, BoardDeal['nextTask']>()
  for (const task of [...openTasks].sort((a, b) => {
    if (a.due_date === b.due_date) return a.id.localeCompare(b.id)
    if (!a.due_date) return 1
    if (!b.due_date) return -1
    return a.due_date < b.due_date ? -1 : 1
  })) {
    if (!task.deal_id || nextTaskByDeal.has(task.deal_id)) continue
    nextTaskByDeal.set(task.deal_id, { id: task.id, title: task.title, dueDate: task.due_date })
  }

  const conversations = contactIds.length
    ? (await supabase.from('conversations').select('contact_id, unread_count').in('contact_id', contactIds)).data ?? []
    : []
  const unreadByContact = new Map<string, number>()
  for (const c of conversations) {
    if (!c.contact_id) continue
    unreadByContact.set(c.contact_id, (unreadByContact.get(c.contact_id) ?? 0) + c.unread_count)
  }

  // `rankDealsNeedingAttention` descarta quem não tem razão nenhuma; o quadro
  // precisa de todos os abertos, então o retorno vira um mapa consultado com `?? []`.
  const ranked = rankDealsNeedingAttention(
    openRows.map((r) => ({
      id: r.id, title: r.title, value: r.value, ownerId: r.owner_id,
      expectedCloseDate: r.expected_close_date, stageEnteredAt: r.stage_entered_at,
      latestActivityAt: latestActivityByDeal.get(r.id) ?? null,
      hasOverdueTask: overdueDealIds.has(r.id),
      hasUpcomingTask: upcomingDealIds.has(r.id),
    })),
    now,
  )
  const reasonsByDeal = new Map<string, AttentionReason[]>(ranked.map((r) => [r.deal.id, r.reasons]))

  const deals: BoardDeal[] = openRows.map((r) => {
    const owner = r.profiles as { full_name: string | null; email: string } | null
    const company = r.companies as { name: string } | null
    const contact = r.contacts as { name: string } | null
    return {
      id: r.id,
      title: r.title,
      stageId: r.stage_id,
      clientName: company?.name ?? contact?.name ?? '',
      value: r.value,
      ownerName: owner ? (owner.full_name ?? owner.email) : null,
      stageEnteredAt: r.stage_entered_at,
      reasons: reasonsByDeal.get(r.id) ?? [],
      nextTask: nextTaskByDeal.get(r.id) ?? null,
      unreadCount: r.contact_id ? (unreadByContact.get(r.contact_id) ?? 0) : 0,
      tags: (r.deal_tags ?? []).map((dt: { tags: { id: string; name: string; color: string } }) => dt.tags),
    }
  })

  // --- Funil dos últimos 90 dias, só sobre as etapas abertas. ---
  const openStages = stagesRaw.filter((s) => s.stage_type === 'open')
  const windowStart = new Date(now.getTime() - FUNNEL_WINDOW_DAYS * 86_400_000)
  const history = openStages.length
    ? (await supabase.from('deal_stage_history').select('deal_id, stage_id, entered_at')
        .eq('organization_id', organizationId)
        .in('stage_id', openStages.map((s) => s.id))
        .gte('entered_at', windowStart.toISOString())).data ?? []
    : []
  const funnel = computeFunnel({
    stages: openStages.map((s) => ({ stageId: s.id, stageName: s.name, position: s.position })),
    entries: history.map((h): FunnelEntryRow => ({ dealId: h.deal_id, stageId: h.stage_id, enteredAt: h.entered_at })),
    filters: { period: { start: windowStart, end: now }, previousPeriod: { start: windowStart, end: now }, ownerIds: null, pipelineId, orgWide: true },
  })
  const conversions = stageEntryConversions(funnel)
  const conversionByStageId = new Map(openStages.map((s, i) => [s.id, conversions[i] ?? null]))

  // --- Forecast do mês corrente: dá Em aberto, Previsão e o fechado do mês. ---
  const monthStart = startOfLocalMonth(now)
  const forecast = computeForecast({
    deals: rows.map((r): ForecastDealRow => ({
      id: r.id, value: r.value, ownerId: r.owner_id,
      stageType: stageById.get(r.stage_id)?.stage_type ?? 'open',
      closedAt: r.closed_at, expectedCloseDate: r.expected_close_date,
      probability: r.probability, stageProbability: stageById.get(r.stage_id)?.probability ?? null,
    })),
    filters: { period: { start: monthStart, end: now }, previousPeriod: { start: monthStart, end: now }, ownerIds: null, pipelineId, orgWide: true },
    ownerNames: {},
  })

  const closedThisMonthByStage = new Map<string, number>()
  for (const r of rows) {
    const stage = stageById.get(r.stage_id)
    if (!stage || stage.stage_type === 'open') continue
    if (!r.closed_at || new Date(r.closed_at).getTime() < monthStart.getTime()) continue
    closedThisMonthByStage.set(stage.id, (closedThisMonthByStage.get(stage.id) ?? 0) + (r.value ?? 0))
  }

  const stages: BoardStage[] = stagesRaw.map((s) => {
    const stageDeals = deals.filter((d) => d.stageId === s.id)
    const ages = stageDeals.map((d) => daysSince(d.stageEnteredAt, now))
    return {
      id: s.id,
      name: s.name,
      position: s.position,
      stageType: s.stage_type,
      openValue: stageDeals.reduce((sum, d) => sum + (d.value ?? 0), 0),
      openCount: stageDeals.length,
      avgDaysInStage: ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : null,
      entryConversionPct: conversionByStageId.get(s.id) ?? null,
      closedThisMonth: closedThisMonthByStage.get(s.id) ?? 0,
    }
  })

  return {
    stages,
    deals,
    indicators: computeBoardIndicators({ forecast, funnel, openDeals: deals }),
  }
}
```

- [ ] **Step 4: Rode o teste e confirme que passa**

Run: `npx vitest run tests/integration/pipeline-board.test.ts`
Expected: PASS nos três casos, inclusive o de isolamento.

- [ ] **Step 5: Verifique e faça o commit**

```bash
npx tsc --noEmit && npm run lint
git add src/server/pipeline-board.ts tests/integration/pipeline-board.test.ts
git commit -m "feat(pipeline): carregamento do quadro reaproveitando forecast, funil e atencao"
```

---
### Task 4: Formatação de números e faixa de indicadores (Funil reto)

O cabeçalho é a primeira coisa que o cliente vê na demonstração. Todo número vai em JetBrains Mono com `tabular-nums` (A.2.4) e todo rótulo em mono caixa-alta (A.2.5).

**Files:**
- Create: `src/lib/format.ts`, `src/components/pipeline/board-header.tsx`
- Test: `tests/format.test.ts`, `tests/pipeline-board-header.test.tsx`

**Interfaces:**
- Produces: `formatBRL(value)`, `formatCompactBRL(value)`, `formatPercent(value)`, `formatDays(days)`; `BoardHeader` com as props abaixo.

- [ ] **Step 1: Escreva o teste da formatação**

Crie `tests/format.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { formatBRL, formatCompactBRL, formatPercent, formatDays } from '@/lib/format'

describe('formatBRL', () => {
  it('formata em reais com duas casas', () => {
    expect(formatBRL(1234.5)).toBe('R$ 1.234,50')
  })
  it('trata nulo como vazio', () => {
    expect(formatBRL(null)).toBe('')
  })
})

describe('formatCompactBRL', () => {
  it('encurta milhares e milhões sem casas sobrando', () => {
    expect(formatCompactBRL(0)).toBe('R$ 0')
    expect(formatCompactBRL(950)).toBe('R$ 950')
    expect(formatCompactBRL(114500)).toBe('R$ 114,5 mil')
    expect(formatCompactBRL(9000)).toBe('R$ 9 mil')
    expect(formatCompactBRL(2400000)).toBe('R$ 2,4 mi')
  })
  it('trata nulo como vazio', () => {
    expect(formatCompactBRL(null)).toBe('')
  })
})

describe('formatPercent', () => {
  it('mostra travessão quando não há número', () => {
    expect(formatPercent(null)).toBe('—')
  })
  it('corta a casa decimal inútil', () => {
    expect(formatPercent(30)).toBe('30%')
    expect(formatPercent(30.5)).toBe('30,5%')
  })
})

describe('formatDays', () => {
  it('escreve os dias por extenso, no singular e no plural', () => {
    expect(formatDays(0)).toBe('hoje')
    expect(formatDays(1)).toBe('1 dia')
    expect(formatDays(12)).toBe('12 dias')
  })
  it('mostra travessão sem número', () => {
    expect(formatDays(null)).toBe('—')
  })
})
```

- [ ] **Step 2: Rode e confirme que falha**

Run: `npx vitest run tests/format.test.ts`
Expected: FAIL — módulo inexistente.

- [ ] **Step 3: Implemente a formatação**

Crie `src/lib/format.ts`:

```ts
/** Formatação dos números da interface, em pt-BR. */

export function formatBRL(value: number | null): string {
  if (value === null) return ''
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** Forma curta para indicadores e cabeçalhos de etapa: `R$ 114,5 mil`, `R$ 2,4 mi`. */
export function formatCompactBRL(value: number | null): string {
  if (value === null) return ''
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  const short = (n: number, suffix: string) => {
    const rounded = Math.round(n * 10) / 10
    const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',')
    return `R$ ${sign}${text} ${suffix}`
  }
  if (abs >= 1_000_000) return short(abs / 1_000_000, 'mi')
  if (abs >= 1_000) return short(abs / 1_000, 'mil')
  return `R$ ${sign}${Math.round(abs)}`
}

/** `null` vira travessão: sem histórico não é 0%. */
export function formatPercent(value: number | null): string {
  if (value === null) return '—'
  const rounded = Math.round(value * 10) / 10
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',')
  return `${text}%`
}

export function formatDays(days: number | null): string {
  if (days === null) return '—'
  if (days === 0) return 'hoje'
  return `${days} ${days === 1 ? 'dia' : 'dias'}`
}
```

- [ ] **Step 4: Rode e confirme que passa**

Run: `npx vitest run tests/format.test.ts`
Expected: PASS.

- [ ] **Step 5: Escreva o teste do cabeçalho**

Crie `tests/pipeline-board-header.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BoardHeader } from '@/components/pipeline/board-header'

const indicators = {
  openValue: 114500, forecastWeighted: 41300, overallConversionPct: 30,
  stalledValue: 18000, stalledCount: 4,
}

function renderHeader(over: Partial<React.ComponentProps<typeof BoardHeader>> = {}) {
  return render(
    <BoardHeader
      pipelines={[{ id: 'p1', name: 'Vendas' }, { id: 'p2', name: 'Parcerias' }]}
      selectedPipelineId="p1"
      isFavorite={false}
      indicators={indicators}
      onSelectPipeline={vi.fn()}
      onToggleFavorite={vi.fn()}
      {...over}
    />,
  )
}

describe('BoardHeader', () => {
  it('mostra os quatro indicadores com rótulo e valor', () => {
    renderHeader()
    expect(screen.getByText('Em aberto')).toBeInTheDocument()
    expect(screen.getByText('R$ 114,5 mil')).toBeInTheDocument()
    expect(screen.getByText('Previsão')).toBeInTheDocument()
    expect(screen.getByText('R$ 41,3 mil')).toBeInTheDocument()
    expect(screen.getByText('Conversão geral')).toBeInTheDocument()
    expect(screen.getByText('30%')).toBeInTheDocument()
    expect(screen.getByText('Travados')).toBeInTheDocument()
    expect(screen.getByText('R$ 18 mil')).toBeInTheDocument()
  })

  it('diz quantos negócios estão travados, para o número ter significado', () => {
    renderHeader()
    expect(screen.getByText('4 negócios')).toBeInTheDocument()
  })

  it('mostra travessão na conversão sem histórico, nunca 0%', () => {
    renderHeader({ indicators: { ...indicators, overallConversionPct: null } })
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.queryByText('0%')).not.toBeInTheDocument()
  })

  it('põe todo número em mono com tabular-nums', () => {
    renderHeader()
    const valor = screen.getByText('R$ 114,5 mil')
    expect(valor.className).toContain('font-mono')
    expect(valor.className).toContain('tabular-nums')
  })

  it('troca de pipeline e marca o favorito', async () => {
    const onSelectPipeline = vi.fn()
    const onToggleFavorite = vi.fn()
    renderHeader({ onSelectPipeline, onToggleFavorite })

    await userEvent.selectOptions(screen.getByLabelText('Selecionar pipeline'), 'p2')
    expect(onSelectPipeline).toHaveBeenCalledWith('p2')

    await userEvent.click(screen.getByRole('button', { name: 'Definir como pipeline padrão' }))
    expect(onToggleFavorite).toHaveBeenCalled()
  })
})
```

- [ ] **Step 6: Rode e confirme que falha**

Run: `npx vitest run tests/pipeline-board-header.test.tsx`
Expected: FAIL — `@/components/pipeline/board-header` não existe.

- [ ] **Step 7: Implemente o cabeçalho**

Crie `src/components/pipeline/board-header.tsx`:

```tsx
'use client'

import { Star } from 'lucide-react'
import { formatCompactBRL, formatPercent } from '@/lib/format'
import type { BoardIndicators } from '@/lib/pipeline/indicators'

/** Rótulo de seção (A.2.5): mono, caixa-alta, espaçado, `texto-apagado`. */
const LABEL = 'font-mono text-[10px] uppercase tracking-[0.12em] text-texto-apagado'
/** Todo número da interface (A.2.4). */
const NUMBER = 'font-mono tabular-nums'

function Indicator({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 border-l border-linha px-4 first:border-l-0 first:pl-0">
      <span className={LABEL}>{label}</span>
      <span className={`${NUMBER} text-[19px] font-extrabold leading-none text-texto-forte`}>{value}</span>
      {hint ? <span className={`${NUMBER} text-[11px] text-texto-suave`}>{hint}</span> : null}
    </div>
  )
}

export function BoardHeader({
  pipelines, selectedPipelineId, isFavorite, indicators, onSelectPipeline, onToggleFavorite,
}: {
  pipelines: { id: string; name: string }[]
  selectedPipelineId: string | null
  isFavorite: boolean
  indicators: BoardIndicators
  onSelectPipeline: (pipelineId: string) => void
  onToggleFavorite: () => void
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-linha pb-4">
      <div className="flex flex-wrap items-end gap-0">
        <Indicator label="Em aberto" value={formatCompactBRL(indicators.openValue)} />
        <Indicator label="Previsão" value={formatCompactBRL(indicators.forecastWeighted)} hint="ponderada" />
        <Indicator label="Conversão geral" value={formatPercent(indicators.overallConversionPct)} hint="90 dias" />
        <Indicator
          label="Travados"
          value={formatCompactBRL(indicators.stalledValue)}
          hint={`${indicators.stalledCount} ${indicators.stalledCount === 1 ? 'negócio' : 'negócios'}`}
        />
      </div>

      <div className="flex items-center gap-2">
        <select
          aria-label="Selecionar pipeline"
          value={selectedPipelineId ?? ''}
          onChange={(e) => onSelectPipeline(e.target.value)}
          className="rounded-sm border border-linha bg-superficie px-3 py-1.5 text-sm text-texto"
        >
          {pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button
          type="button"
          aria-label={isFavorite ? 'Remover como pipeline padrão' : 'Definir como pipeline padrão'}
          aria-pressed={isFavorite}
          onClick={onToggleFavorite}
          className={isFavorite ? 'text-destaque' : 'text-texto-apagado hover:text-texto-suave'}
        >
          <Star aria-hidden="true" strokeWidth={1.7} className="h-4 w-4" />
        </button>
      </div>
    </header>
  )
}
```

O `hint` de "Travados" existe porque um valor em reais sozinho não diz quantos negócios estão parados — e é o número que o friso dos cartões explica.

- [ ] **Step 8: Rode e confirme que passa**

Run: `npx vitest run tests/pipeline-board-header.test.tsx tests/format.test.ts`
Expected: PASS.

- [ ] **Step 9: Verifique e faça o commit**

```bash
npx tsc --noEmit && npm run lint && npx vitest run tests/unit/no-legacy-colors.test.ts
git add src/lib/format.ts src/components/pipeline/board-header.tsx tests/format.test.ts tests/pipeline-board-header.test.tsx
git commit -m "feat(pipeline): faixa de indicadores do cabecalho Funil reto"
```

---
### Task 5: Cartão K1

Ordem de leitura obrigatória (spec C.2): **quem é o cliente → o que está sendo vendido → quanto vale → quem cuida → o que fazer.** O nome do cliente segue a regra A.2.6 ao pé da letra: 13,5px, peso 700, `texto-forte`, até duas linhas antes de reticências. Não aumente, não diminua.

**Files:**
- Create: `src/components/pipeline/deal-card.tsx`
- Modify: `src/lib/format.ts` (acrescenta `initialsOf`)
- Test: `tests/pipeline-deal-card.test.tsx`, `tests/format.test.ts` (acrescenta o bloco de `initialsOf`)

**Interfaces:**
- Consumes: `BoardDeal`, `isDealStalled`, `daysSince` (Task 1); `formatBRL`, `formatDays` (Task 4).
- Produces: `DealCard` com props `{ deal, now, onOpen }`; `initialsOf(name)`.

- [ ] **Step 1: Acrescente o teste de `initialsOf` em `tests/format.test.ts`**

```ts
import { formatBRL, formatCompactBRL, formatPercent, formatDays, initialsOf } from '@/lib/format'

describe('initialsOf', () => {
  it('usa a primeira e a última palavra do nome', () => {
    expect(initialsOf('Joana Dias Ribeiro')).toBe('JR')
    expect(initialsOf('Rui')).toBe('R')
  })
  it('devolve vazio sem nome', () => {
    expect(initialsOf(null)).toBe('')
    expect(initialsOf('   ')).toBe('')
  })
})
```

(Substitua a linha de `import` existente no arquivo pela acima; os outros blocos continuam como estão.)

- [ ] **Step 2: Implemente `initialsOf` em `src/lib/format.ts`**

```ts
/** Iniciais para o avatar: primeira e última palavra do nome, em caixa-alta. */
export function initialsOf(name: string | null): string {
  if (!name) return ''
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return ''
  if (parts.length === 1) return parts[0][0].toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}
```

Run: `npx vitest run tests/format.test.ts` → PASS.

- [ ] **Step 3: Escreva o teste do cartão**

Crie `tests/pipeline-deal-card.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DealCard } from '@/components/pipeline/deal-card'
import type { BoardDeal } from '@/lib/pipeline/board'

const NOW = new Date('2026-09-13T12:00:00.000Z')

function deal(over: Partial<BoardDeal> = {}): BoardDeal {
  return {
    id: 'd1',
    title: 'Implantação anual do CRM',
    stageId: 's1',
    clientName: 'Acme Indústria e Comércio Ltda',
    value: 12500,
    ownerName: 'Joana Dias',
    stageEnteredAt: '2026-09-01T12:00:00.000Z',
    reasons: [],
    nextTask: { id: 't1', title: 'Enviar proposta', dueDate: '2026-09-15' },
    unreadCount: 0,
    tags: [],
    ...over,
  }
}

describe('DealCard', () => {
  it('mostra o cliente com o peso e o tamanho exigidos, em até duas linhas', () => {
    render(<DealCard deal={deal()} now={NOW} onOpen={vi.fn()} />)
    const cliente = screen.getByText('Acme Indústria e Comércio Ltda')
    expect(cliente.className).toContain('text-[13.5px]')
    expect(cliente.className).toContain('font-bold')
    expect(cliente.className).toContain('text-texto-forte')
    expect(cliente.className).toContain('line-clamp-2')
  })

  it('mostra título, valor, dias na etapa e responsável', () => {
    render(<DealCard deal={deal()} now={NOW} onOpen={vi.fn()} />)
    expect(screen.getByText('Implantação anual do CRM')).toBeInTheDocument()
    expect(screen.getByText('R$ 12.500,00')).toBeInTheDocument()
    expect(screen.getByText('12 dias')).toBeInTheDocument()
    expect(screen.getByText('Joana Dias')).toBeInTheDocument()
    expect(screen.getByText('JD')).toBeInTheDocument()
  })

  it('mostra o próximo passo com o prazo', () => {
    render(<DealCard deal={deal()} now={NOW} onOpen={vi.fn()} />)
    expect(screen.getByText('Enviar proposta')).toBeInTheDocument()
    expect(screen.getByText('15/09')).toBeInTheDocument()
  })

  it('avisa em alerta quando não há próximo passo', () => {
    render(<DealCard deal={deal({ nextTask: null })} now={NOW} onOpen={vi.fn()} />)
    const aviso = screen.getByText('Sem próximo passo')
    expect(aviso.className).toContain('text-alerta')
  })

  it('acende o friso de alerta quando o negócio está travado', () => {
    const { container } = render(
      <DealCard deal={deal({ reasons: ['stuck_in_stage'] })} now={NOW} onOpen={vi.fn()} />,
    )
    expect(container.querySelector('[data-friso="alerta"]')).not.toBeNull()
    expect(screen.getByText('12 dias').className).toContain('text-alerta')
  })

  it('mantém o friso em ok quando o negócio está saudável', () => {
    const { container } = render(<DealCard deal={deal()} now={NOW} onOpen={vi.fn()} />)
    expect(container.querySelector('[data-friso="ok"]')).not.toBeNull()
  })

  it('mostra o selo de mensagens novas só quando existem', () => {
    const { rerender } = render(<DealCard deal={deal({ unreadCount: 2 })} now={NOW} onOpen={vi.fn()} />)
    expect(screen.getByText('2 novas')).toBeInTheDocument()
    rerender(<DealCard deal={deal({ unreadCount: 1 })} now={NOW} onOpen={vi.fn()} />)
    expect(screen.getByText('1 nova')).toBeInTheDocument()
    rerender(<DealCard deal={deal({ unreadCount: 0 })} now={NOW} onOpen={vi.fn()} />)
    expect(screen.queryByText(/nova/)).not.toBeInTheDocument()
  })

  it('mostra as tags do negócio', () => {
    render(<DealCard deal={deal({ tags: [{ id: 'tg', name: 'Indicação', color: '#123456' }] })} now={NOW} onOpen={vi.fn()} />)
    expect(screen.getByText('Indicação')).toBeInTheDocument()
  })

  it('abre o negócio ao clicar e pelo teclado, anunciando o cliente', async () => {
    const onOpen = vi.fn()
    render(<DealCard deal={deal()} now={NOW} onOpen={onOpen} />)
    const botao = screen.getByRole('button', { name: /Acme Indústria e Comércio Ltda/ })
    await userEvent.click(botao)
    expect(onOpen).toHaveBeenCalledWith('d1')
  })
})
```

- [ ] **Step 4: Rode e confirme que falha**

Run: `npx vitest run tests/pipeline-deal-card.test.tsx`
Expected: FAIL — `@/components/pipeline/deal-card` não existe.

- [ ] **Step 5: Implemente o cartão**

Crie `src/components/pipeline/deal-card.tsx`:

```tsx
'use client'

import { formatBRL, formatDays, initialsOf } from '@/lib/format'
import { daysSince, isDealStalled, type BoardDeal } from '@/lib/pipeline/board'

const NUMBER = 'font-mono tabular-nums'

/** `2026-09-15` → `15/09`. Coluna DATE: fatiada, nunca passada por `new Date` (fuso). */
function formatShortDate(date: string | null): string {
  if (!date) return ''
  const [, month, day] = date.split('-')
  return `${day}/${month}`
}

export function DealCard({
  deal, now, onOpen, isDragging = false,
}: {
  deal: BoardDeal
  now: Date
  onOpen: (dealId: string) => void
  isDragging?: boolean
}) {
  const stalled = isDealStalled(deal.reasons)
  const days = daysSince(deal.stageEnteredAt, now)

  return (
    <article
      className={`relative flex gap-2 border border-linha bg-superficie ${isDragging ? 'opacity-30' : ''}`}
      style={{ borderRadius: 3 }}
    >
      {/* Friso de 3px: o estado do negócio lido antes de qualquer texto. */}
      <span
        aria-hidden="true"
        data-friso={stalled ? 'alerta' : 'ok'}
        className={`w-[3px] flex-shrink-0 ${stalled ? 'bg-alerta' : 'bg-ok'}`}
      />

      <button
        type="button"
        onClick={() => onOpen(deal.id)}
        aria-label={`Abrir negócio de ${deal.clientName}`}
        className="flex flex-1 flex-col gap-1.5 px-3 py-2.5 text-left focus-visible:outline focus-visible:outline-1 focus-visible:outline-destaque"
      >
        {/* 1. Quem é o cliente (A.2.6 — tamanho e peso são requisito literal). */}
        <span className="line-clamp-2 text-[13.5px] font-bold leading-tight text-texto-forte">
          {deal.clientName}
        </span>

        {/* 2. O que está sendo vendido. */}
        <span className="truncate text-[12px] leading-tight text-texto-suave">{deal.title}</span>

        {/* 3. Quanto vale, e há quanto tempo está parado aqui. */}
        <span className="flex items-baseline justify-between gap-2">
          <span className={`${NUMBER} text-[13px] font-semibold text-texto`}>{formatBRL(deal.value)}</span>
          <span className={`${NUMBER} text-[11px] ${stalled ? 'text-alerta' : 'text-texto-suave'}`}>
            {formatDays(days)}
          </span>
        </span>

        {/* 4. Quem cuida. */}
        {deal.ownerName ? (
          <span className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={`${NUMBER} flex h-5 w-5 flex-shrink-0 items-center justify-center border border-linha-forte text-[9px] text-texto-suave`}
              style={{ borderRadius: 2 }}
            >
              {initialsOf(deal.ownerName)}
            </span>
            <span className="truncate text-[11px] text-texto-suave">{deal.ownerName}</span>
          </span>
        ) : null}

        {deal.tags.length > 0 ? (
          <span className="flex flex-wrap gap-1">
            {deal.tags.map((tag) => (
              <span
                key={tag.id}
                className="px-1.5 py-0.5 text-[10px] font-medium text-sobre-etiqueta"
                style={{ backgroundColor: tag.color, borderRadius: 2 }}
              >
                {tag.name}
              </span>
            ))}
          </span>
        ) : null}

        {/* 5. O que fazer. Separado por linha fina, não por caixa (A.2.3). */}
        <span className="mt-0.5 flex items-center justify-between gap-2 border-t border-linha pt-1.5">
          {deal.nextTask ? (
            <>
              <span className="truncate text-[11px] text-texto">{deal.nextTask.title}</span>
              <span className={`${NUMBER} flex-shrink-0 text-[11px] text-texto-suave`}>
                {formatShortDate(deal.nextTask.dueDate)}
              </span>
            </>
          ) : (
            <span className="text-[11px] text-alerta">Sem próximo passo</span>
          )}
        </span>
      </button>

      {deal.unreadCount > 0 ? (
        <span
          className={`${NUMBER} absolute right-2 top-2 bg-destaque px-1.5 py-0.5 text-[10px] font-semibold text-sobre-destaque`}
          style={{ borderRadius: 2 }}
        >
          {deal.unreadCount} {deal.unreadCount === 1 ? 'nova' : 'novas'}
        </span>
      ) : null}
    </article>
  )
}
```

**Atenção ao selo:** ele fica sobre o canto superior direito, onde o nome do cliente também começa. Dê ao nome do cliente espaço à direita quando houver selo — se o teste de duas linhas passar mas o texto ficar por baixo do selo, acrescente `pr-16` ao botão quando `deal.unreadCount > 0` e diga isso no relatório.

- [ ] **Step 6: Rode e confirme que passa**

Run: `npx vitest run tests/pipeline-deal-card.test.tsx tests/format.test.ts`
Expected: PASS.

- [ ] **Step 7: Verifique e faça o commit**

```bash
npx tsc --noEmit && npm run lint && npx vitest run tests/unit/no-legacy-colors.test.ts
git add src/components/pipeline/deal-card.tsx src/lib/format.ts tests/pipeline-deal-card.test.tsx tests/format.test.ts
git commit -m "feat(pipeline): cartao K1 com cliente legivel, friso de estado e proximo passo"
```

---
### Task 6: Coluna de etapa e quadro com arrasto (`dnd-kit`)

Substitui o arrasto nativo HTML5 por `@dnd-kit/core`. **Verificado nesta sessão** (não repita a investigação): `@dnd-kit/core@6.3.1` e `@dnd-kit/modifiers@9.0.0` instalam sem `--legacy-peer-deps`, montam `DndContext`/`useDraggable`/`useDroppable` com `PointerSensor` e `KeyboardSensor` no React 19.2.8 sem erro nem aviso de console, e `tsc --noEmit` passa. **`@dnd-kit/sortable` não entra** — não há ordenação manual.

**Files:**
- Create: `src/components/pipeline/stage-column.tsx`, `src/components/pipeline/board.tsx`, `src/components/pipeline/use-optimistic-deals.ts`
- Modify: `src/lib/pipeline/board.ts` (acrescenta `applyOptimisticMove`), `package.json`
- Test: `tests/pipeline-board-lib.test.ts` (acrescenta bloco), `tests/pipeline-optimistic-deals.test.tsx`, `tests/pipeline-board-render.test.tsx`

**Interfaces:**
- Consumes: `DealCard` (Task 5), `BoardStage`/`PipelineBoardData` (Task 3), `computeStageWidths`/`sortStageDeals`/`dropIndex` (Task 1).
- Produces: `applyOptimisticMove(deals, dealId, stageId)`; `useOptimisticDeals(serverDeals, onMoveDeal)` → `{ deals, error, move, clearError }`; `Board` com props `{ stages, deals, lossReasons, now, onMoveDeal, onOpenDeal }`.

- [ ] **Step 1: Instale as dependências**

```bash
npm install @dnd-kit/core@6.3.1 @dnd-kit/modifiers@9.0.0
```

Expected: instala sem aviso de peer dependency.

- [ ] **Step 2: Acrescente o teste de `applyOptimisticMove` em `tests/pipeline-board-lib.test.ts`**

```ts
describe('applyOptimisticMove', () => {
  it('muda a etapa do cartão sem tocar nos outros', () => {
    const deals = [deal({ id: 'a', stageId: 's1' }), deal({ id: 'b', stageId: 's1' })]
    const moved = applyOptimisticMove(deals, 'a', 's2')
    expect(moved.find((d) => d.id === 'a')!.stageId).toBe('s2')
    expect(moved.find((d) => d.id === 'b')!.stageId).toBe('s1')
  })

  it('não altera a lista recebida, para a reversão ter o que restaurar', () => {
    const deals = [deal({ id: 'a', stageId: 's1' })]
    applyOptimisticMove(deals, 'a', 's2')
    expect(deals[0].stageId).toBe('s1')
  })

  it('ignora id desconhecido', () => {
    const deals = [deal({ id: 'a', stageId: 's1' })]
    expect(applyOptimisticMove(deals, 'nao-existe', 's2')).toEqual(deals)
  })
})
```

(Acrescente `applyOptimisticMove` ao `import` do topo do arquivo.)

- [ ] **Step 3: Implemente `applyOptimisticMove` em `src/lib/pipeline/board.ts`**

```ts
/** Move o cartão de etapa numa cópia. A lista original é o estado a restaurar se a action falhar. */
export function applyOptimisticMove(deals: BoardDeal[], dealId: string, stageId: string): BoardDeal[] {
  return deals.map((d) => (d.id === dealId ? { ...d, stageId } : d))
}
```

Run: `npx vitest run tests/pipeline-board-lib.test.ts` → PASS.

- [ ] **Step 4: Escreva o teste do estado otimista**

Crie `tests/pipeline-optimistic-deals.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useOptimisticDeals } from '@/components/pipeline/use-optimistic-deals'
import type { BoardDeal } from '@/lib/pipeline/board'

function deal(id: string, stageId: string): BoardDeal {
  return {
    id, title: 'N', stageId, clientName: 'C', value: 10, ownerName: null,
    stageEnteredAt: '2026-09-01T00:00:00.000Z', reasons: [], nextTask: null, unreadCount: 0, tags: [],
  }
}

describe('useOptimisticDeals', () => {
  it('move o cartão na hora e mantém quando a action responde ok', async () => {
    const onMoveDeal = vi.fn().mockResolvedValue({ ok: true, data: null })
    const { result } = renderHook(() => useOptimisticDeals([deal('a', 's1')], onMoveDeal))

    await act(async () => { await result.current.move('a', 's2') })

    expect(result.current.deals[0].stageId).toBe('s2')
    expect(result.current.error).toBe('')
    expect(onMoveDeal).toHaveBeenCalledWith('a', 's2', undefined)
  })

  it('volta o cartão e mostra a mensagem quando a action responde ok: false', async () => {
    const onMoveDeal = vi.fn().mockResolvedValue({ ok: false, message: 'Etapa bloqueada.' })
    const { result } = renderHook(() => useOptimisticDeals([deal('a', 's1')], onMoveDeal))

    await act(async () => { await result.current.move('a', 's2') })

    expect(result.current.deals[0].stageId).toBe('s1')
    expect(result.current.error).toBe('Etapa bloqueada.')
  })

  it('passa o motivo da perda adiante', async () => {
    const onMoveDeal = vi.fn().mockResolvedValue({ ok: true, data: null })
    const { result } = renderHook(() => useOptimisticDeals([deal('a', 's1')], onMoveDeal))
    await act(async () => { await result.current.move('a', 'perdido', 'motivo-1') })
    expect(onMoveDeal).toHaveBeenCalledWith('a', 'perdido', 'motivo-1')
  })

  it('adota os dados novos do servidor quando eles chegam', async () => {
    const onMoveDeal = vi.fn().mockResolvedValue({ ok: true, data: null })
    const { result, rerender } = renderHook(
      ({ deals }) => useOptimisticDeals(deals, onMoveDeal),
      { initialProps: { deals: [deal('a', 's1')] } },
    )
    rerender({ deals: [deal('a', 's3')] })
    await waitFor(() => expect(result.current.deals[0].stageId).toBe('s3'))
  })
})
```

- [ ] **Step 5: Rode e confirme que falha**

Run: `npx vitest run tests/pipeline-optimistic-deals.test.tsx`
Expected: FAIL — hook inexistente.

- [ ] **Step 6: Implemente o hook**

Crie `src/components/pipeline/use-optimistic-deals.ts`:

```ts
'use client'

import { useState } from 'react'
import { applyOptimisticMove, type BoardDeal } from '@/lib/pipeline/board'

type MoveResult = { ok: true; data: unknown } | { ok: false; message: string }

/**
 * Movimento otimista e reversível (spec C.3): o cartão muda de coluna na hora e
 * volta se a Server Action responder `ok: false`. Nunca `try/catch` em volta da
 * action — o contrato `ActionResult` é o caminho do erro.
 *
 * `serverDeals` é a verdade: a lista exibida é sempre DERIVADA dela, nunca uma
 * segunda cópia guardada em estado. O que fica em estado é só a intenção de
 * movimento ainda não confirmada.
 */
export function useOptimisticDeals(
  serverDeals: BoardDeal[],
  onMoveDeal: (dealId: string, stageId: string, lossReasonId?: string) => Promise<MoveResult>,
) {
  // O movimento otimista é guardado como uma INTENÇÃO ({de onde saiu, para onde vai}), não como
  // uma cópia da lista. Derivar `deals` de `serverDeals` a cada renderização, em vez de manter
  // uma segunda lista em estado, evita os dois problemas do caminho óbvio:
  //   1. comparar `serverDeals` por referência para detectar "dado novo do servidor" entra em
  //      laço infinito assim que o componente pai recria o array (um `.map()` antes de passar a
  //      prop já basta) — o React aborta com "Too many re-renders";
  //   2. sincronizar por efeito esbarraria em `react-hooks/set-state-in-effect`, que é erro
  //      neste projeto.
  const [pending, setPending] = useState<Record<string, { from: string; to: string }>>({})
  const [error, setError] = useState('')

  // A intenção só vale enquanto o servidor ainda mostra a etapa de origem. Quando ele confirma
  // (passa a mandar `to`), ou quando outra pessoa move o negócio para um terceiro lugar, o
  // servidor ganha e a intenção é ignorada sozinha — sem precisar limpar estado.
  const deals = serverDeals.map((deal) => {
    const intent = pending[deal.id]
    return intent && deal.stageId === intent.from ? { ...deal, stageId: intent.to } : deal
  })

  async function move(dealId: string, stageId: string, lossReasonId?: string) {
    const from = serverDeals.find((d) => d.id === dealId)?.stageId
    if (from === undefined || from === stageId) return

    setPending((prev) => ({ ...prev, [dealId]: { from, to: stageId } }))
    setError('')

    const result = await onMoveDeal(dealId, stageId, lossReasonId)
    if (!result.ok) {
      // Reversão: a intenção some e o cartão volta para onde o servidor sempre disse que ele está.
      setPending((prev) => {
        const next = { ...prev }
        delete next[dealId]
        return next
      })
      setError(result.message)
    }
  }

  return { deals, error, move, clearError: () => setError('') }
}
```

- [ ] **Step 7: Rode e confirme que passa**

Run: `npx vitest run tests/pipeline-optimistic-deals.test.tsx`
Expected: PASS.

- [ ] **Step 8: Escreva o teste de renderização do quadro**

Crie `tests/pipeline-board-render.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Board } from '@/components/pipeline/board'
import type { BoardStage } from '@/server/pipeline-board'
import type { BoardDeal } from '@/lib/pipeline/board'

const NOW = new Date('2026-09-13T12:00:00.000Z')

const stages: BoardStage[] = [
  { id: 's1', name: 'Entrada', position: 1, stageType: 'open', openValue: 500, openCount: 1, avgDaysInStage: 4, entryConversionPct: null, closedThisMonth: 0 },
  { id: 's2', name: 'Proposta', position: 2, stageType: 'open', openValue: 1500, openCount: 2, avgDaysInStage: 9, entryConversionPct: 60, closedThisMonth: 0 },
  { id: 's3', name: 'Ganho', position: 3, stageType: 'won', openValue: 0, openCount: 0, avgDaysInStage: null, entryConversionPct: null, closedThisMonth: 8000 },
  { id: 's4', name: 'Perdido', position: 4, stageType: 'lost', openValue: 0, openCount: 0, avgDaysInStage: null, entryConversionPct: null, closedThisMonth: 2000 },
]

function deal(over: Partial<BoardDeal> & { id: string; stageId: string }): BoardDeal {
  return {
    title: 'Negócio', clientName: 'Cliente', value: 500, ownerName: null,
    stageEnteredAt: '2026-09-09T12:00:00.000Z', reasons: [], nextTask: null, unreadCount: 0, tags: [],
    ...over,
  }
}

const deals = [
  deal({ id: 'a', stageId: 's1', clientName: 'Alfa', value: 500 }),
  deal({ id: 'b', stageId: 's2', clientName: 'Bravo', value: 1000 }),
  deal({ id: 'c', stageId: 's2', clientName: 'Charlie', value: 500, reasons: ['overdue_task'] }),
]

function renderBoard(over: Partial<React.ComponentProps<typeof Board>> = {}) {
  return render(
    <Board
      stages={stages}
      deals={deals}
      lossReasons={[{ id: 'lr1', label: 'Preço' }]}
      now={NOW}
      onMoveDeal={vi.fn().mockResolvedValue({ ok: true, data: null })}
      onOpenDeal={vi.fn()}
      {...over}
    />,
  )
}

describe('Board', () => {
  it('mostra as etapas abertas com nome, valor, quantidade e média de dias', () => {
    renderBoard()
    const entrada = screen.getByRole('list', { name: 'Etapa Entrada' })
    expect(entrada).toBeInTheDocument()
    expect(screen.getByText('Proposta')).toBeInTheDocument()
    expect(screen.getByText('R$ 1,5 mil')).toBeInTheDocument()
    expect(screen.getByText('2 negócios')).toBeInTheDocument()
    expect(screen.getByText('9 dias em média')).toBeInTheDocument()
  })

  it('mostra a conversão no encaixe entre etapas', () => {
    renderBoard()
    expect(screen.getByText('60%')).toBeInTheDocument()
  })

  it('ordena a coluna com quem pede atenção primeiro', () => {
    renderBoard()
    const proposta = screen.getByRole('list', { name: 'Etapa Proposta' })
    const nomes = Array.from(proposta.querySelectorAll('article')).map(
      (card) => card.textContent?.slice(0, 7) ?? '',
    )
    expect(nomes[0]).toContain('Charlie')
  })

  it('dá às etapas abertas largura proporcional, com o mínimo de 272px', () => {
    renderBoard()
    const entrada = screen.getByRole('list', { name: 'Etapa Entrada' }).parentElement!
    expect(Number.parseInt(entrada.style.width, 10)).toBeGreaterThanOrEqual(272)
  })

  it('põe Ganho e Perdido como colunas estreitas com o total do mês', () => {
    renderBoard()
    expect(screen.getByRole('list', { name: 'Etapa Ganho' })).toBeInTheDocument()
    expect(screen.getByText('R$ 8 mil')).toBeInTheDocument()
    expect(screen.getByText('R$ 2 mil')).toBeInTheDocument()
  })

  it('não mostra diálogo de motivo de perda antes de haver um movimento', () => {
    renderBoard()
    expect(screen.queryByText('Motivo da perda')).not.toBeInTheDocument()
  })

})
```

**Nota para quem implementa:** estes testes cobrem estrutura e layout, **não** o gesto. Simular arrasto em jsdom não é confiável — `getBoundingClientRect` devolve zeros e a detecção de colisão do `dnd-kit` não funciona. A reversão e a mensagem de erro já são exercidas no teste do hook (`tests/pipeline-optimistic-deals.test.tsx`), e o arrasto de verdade, no Playwright da Task 7. **Não invente** um teste de arrasto em jsdom que "passa" sem exercitar nada, e não acrescente um caso cuja única asserção é `expect(container).toBeTruthy()`.

- [ ] **Step 9: Rode e confirme que falha**

Run: `npx vitest run tests/pipeline-board-render.test.tsx`
Expected: FAIL — componentes inexistentes.

- [ ] **Step 10: Implemente a coluna de etapa**

Crie `src/components/pipeline/stage-column.tsx`:

```tsx
'use client'

import { useDroppable } from '@dnd-kit/core'
import { formatCompactBRL, formatDays } from '@/lib/format'
import { sortStageDeals, type BoardDeal } from '@/lib/pipeline/board'
import type { BoardStage } from '@/server/pipeline-board'

const LABEL = 'font-mono text-[10px] uppercase tracking-[0.12em] text-texto-apagado'
const NUMBER = 'font-mono tabular-nums'

export function StageColumn({
  stage, deals, width, isOver, dropAt, dropHeight, previewValue, renderCard,
}: {
  stage: BoardStage
  deals: BoardDeal[]
  width: number
  isOver: boolean
  /** Índice em que o espaço de destino aparece; `null` quando não há arrasto sobre esta etapa. */
  dropAt: number | null
  dropHeight: number
  /** Valor da etapa se o cartão arrastado for solto aqui; `null` fora do arrasto. */
  previewValue: number | null
  renderCard: (deal: BoardDeal) => React.ReactNode
}) {
  const { setNodeRef } = useDroppable({ id: stage.id })
  const ordered = sortStageDeals(deals)

  const cards: React.ReactNode[] = []
  ordered.forEach((deal, index) => {
    if (dropAt === index) cards.push(<DropSpace key="drop" height={dropHeight} />)
    cards.push(<div key={deal.id}>{renderCard(deal)}</div>)
  })
  if (dropAt !== null && dropAt >= ordered.length) cards.push(<DropSpace key="drop" height={dropHeight} />)

  return (
    <div style={{ width }} className="flex flex-shrink-0 flex-col">
      <div className="flex items-baseline justify-between gap-2 border-b border-linha-forte pb-2">
        <h3 className="text-[13px] font-bold text-texto-forte">{stage.name}</h3>
        <span className={`${NUMBER} text-[12px] text-texto`}>
          {previewValue !== null ? (
            <>
              <span className="text-texto-apagado line-through">{formatCompactBRL(stage.openValue)}</span>
              {' → '}
              <span className="text-destaque">{formatCompactBRL(previewValue)}</span>
            </>
          ) : (
            formatCompactBRL(stage.openValue)
          )}
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-2 pb-2 pt-1">
        <span className={`${NUMBER} text-[11px] text-texto-suave`}>
          {stage.openCount} {stage.openCount === 1 ? 'negócio' : 'negócios'}
        </span>
        {stage.avgDaysInStage !== null ? (
          <span className={`${NUMBER} text-[11px] text-texto-suave`}>{formatDays(stage.avgDaysInStage)} em média</span>
        ) : null}
      </div>

      <div
        ref={setNodeRef}
        role="list"
        aria-label={`Etapa ${stage.name}`}
        className={`flex min-h-32 flex-1 flex-col gap-2 border p-2 transition-colors ${
          isOver ? 'border-destaque bg-foco' : 'border-linha bg-superficie-2'
        }`}
        style={{ borderRadius: 3 }}
      >
        {cards}
        {ordered.length === 0 && dropAt === null ? (
          <p className="p-3 text-center text-[11px] text-texto-apagado">Nenhum negócio nesta etapa.</p>
        ) : null}
      </div>
    </div>
  )
}

/** Espaço de destino tracejado, na posição exata em que o cartão vai ficar (spec C.3). */
function DropSpace({ height }: { height: number }) {
  return (
    <div
      aria-hidden="true"
      data-espaco-destino="true"
      style={{ height, borderRadius: 3 }}
      className="border border-dashed border-destaque"
    />
  )
}

/** Coluna estreita de Ganho/Perdido, que alarga durante o arrasto para virar alvo. */
export function ClosedColumn({
  stage, isDragging, isOver,
}: {
  stage: BoardStage
  isDragging: boolean
  isOver: boolean
}) {
  const { setNodeRef } = useDroppable({ id: stage.id })
  return (
    <div
      ref={setNodeRef}
      role="list"
      aria-label={`Etapa ${stage.name}`}
      style={{ width: isDragging ? 200 : 96, borderRadius: 3 }}
      className={`flex flex-shrink-0 flex-col items-center justify-center gap-2 border p-3 transition-all ${
        isOver ? 'border-destaque bg-foco' : 'border-linha bg-superficie-2'
      }`}
    >
      <span className={LABEL}>{stage.name}</span>
      <span className={`${NUMBER} text-[13px] font-bold text-texto-forte`}>
        {formatCompactBRL(stage.closedThisMonth)}
      </span>
      <span className={LABEL}>no mês</span>
    </div>
  )
}
```

A conversão do encaixe **não** é renderizada aqui: ela fica entre as colunas, desenhada pelo `Board`. E a coluna não recebe `onOpenDeal` — quem monta o cartão é `renderCard`, passado pelo `Board`, que já sabe abrir o negócio.

- [ ] **Step 11: Implemente o quadro**

Crie `src/components/pipeline/board.tsx`:

```tsx
'use client'

import { useEffect, useRef, useState } from 'react'
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, useSensor, useSensors,
  useDraggable,
  type DragEndEvent, type DragOverEvent, type DragStartEvent,
} from '@dnd-kit/core'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { DealCard } from './deal-card'
import { StageColumn, ClosedColumn } from './stage-column'
import { useOptimisticDeals } from './use-optimistic-deals'
import { formatPercent } from '@/lib/format'
import { computeStageWidths, dropIndex, sortStageDeals, type BoardDeal } from '@/lib/pipeline/board'
import type { BoardStage } from '@/server/pipeline-board'

const MIN_STAGE_WIDTH = 272
const CLOSED_COLUMNS_WIDTH = 220

type MoveResult = { ok: true; data: unknown } | { ok: false; message: string }

function DraggableCard({
  deal, now, onOpenDeal,
}: {
  deal: BoardDeal
  now: Date
  onOpenDeal: (dealId: string) => void
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: deal.id })
  return (
    <div ref={setNodeRef} {...attributes} {...listeners}>
      <DealCard deal={deal} now={now} onOpen={onOpenDeal} isDragging={isDragging} />
    </div>
  )
}

export function Board({
  stages, deals: serverDeals, lossReasons, now, onMoveDeal, onOpenDeal,
}: {
  stages: BoardStage[]
  deals: BoardDeal[]
  lossReasons: { id: string; label: string }[]
  now: Date
  onMoveDeal: (dealId: string, stageId: string, lossReasonId?: string) => Promise<MoveResult>
  onOpenDeal: (dealId: string) => void
}) {
  const { deals, error, move, clearError } = useOptimisticDeals(serverDeals, onMoveDeal)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [overStageId, setOverStageId] = useState<string | null>(null)
  const [dragHeight, setDragHeight] = useState(120)
  const [pendingLoss, setPendingLoss] = useState<{ dealId: string; stageId: string } | null>(null)
  const [selectedReasonId, setSelectedReasonId] = useState('')
  const boardRef = useRef<HTMLDivElement>(null)
  const [available, setAvailable] = useState(0)

  // Largura disponível para repartir entre as etapas abertas. Medida no cliente
  // porque a proporção depende do espaço real da janela.
  useEffect(() => {
    const element = boardRef.current
    if (!element) return
    const update = () => setAvailable(Math.max(0, element.clientWidth - CLOSED_COLUMNS_WIDTH))
    update()
    // jsdom não tem ResizeObserver: sem ele a largura fica a do primeiro cálculo,
    // que é o bastante para os testes e para a primeira pintura no navegador.
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), // clique abre, arrasto move
    useSensor(KeyboardSensor),
  )

  const openStages = stages.filter((s) => s.stageType === 'open').sort((a, b) => a.position - b.position)
  const closedStages = stages.filter((s) => s.stageType !== 'open').sort((a, b) => a.position - b.position)

  const dealsByStage = new Map<string, BoardDeal[]>()
  for (const stage of stages) dealsByStage.set(stage.id, [])
  for (const deal of deals) dealsByStage.get(deal.stageId)?.push(deal)

  const widths = computeStageWidths(
    openStages.map((s) => dealsByStage.get(s.id)!.reduce((sum, d) => sum + (d.value ?? 0), 0)),
    Math.max(available, MIN_STAGE_WIDTH * openStages.length),
    MIN_STAGE_WIDTH,
  )

  const activeDeal = activeId ? deals.find((d) => d.id === activeId) ?? null : null

  function handleDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id))
    const height = event.active.rect.current.initial?.height
    if (height) setDragHeight(height)
    clearError()
  }

  function handleDragOver(event: DragOverEvent) {
    setOverStageId(event.over ? String(event.over.id) : null)
  }

  function handleDragEnd(event: DragEndEvent) {
    const dealId = String(event.active.id)
    const stageId = event.over ? String(event.over.id) : null
    setActiveId(null)
    setOverStageId(null)
    if (!stageId) return

    const deal = deals.find((d) => d.id === dealId)
    if (!deal || deal.stageId === stageId) return

    if (stages.find((s) => s.id === stageId)?.stageType === 'lost') {
      setPendingLoss({ dealId, stageId })
      setSelectedReasonId('')
      return
    }
    void move(dealId, stageId)
  }

  function confirmLoss() {
    if (!pendingLoss || !selectedReasonId) return
    void move(pendingLoss.dealId, pendingLoss.stageId, selectedReasonId)
    setPendingLoss(null)
  }

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={() => { setActiveId(null); setOverStageId(null) }}
    >
      {error ? <p role="alert" className="pb-2 text-[12px] text-alerta">{error}</p> : null}

      <div ref={boardRef} className="flex items-stretch gap-0 overflow-x-auto pb-4">
        {openStages.map((stage, index) => {
          const stageDeals = dealsByStage.get(stage.id)!
          const isOver = overStageId === stage.id
          const movingHere = isOver && activeDeal !== null && activeDeal.stageId !== stage.id

          return (
            <div key={stage.id} className="flex items-stretch">
              {index > 0 ? (
                <div className="flex w-12 flex-shrink-0 items-center justify-center">
                  <span className="font-mono text-[11px] tabular-nums text-texto-apagado">
                    {formatPercent(stage.entryConversionPct)}
                  </span>
                </div>
              ) : null}

              <StageColumn
                stage={{
                  ...stage,
                  openValue: stageDeals.reduce((sum, d) => sum + (d.value ?? 0), 0),
                  openCount: stageDeals.length,
                }}
                deals={stageDeals}
                width={widths[index] ?? MIN_STAGE_WIDTH}
                isOver={isOver}
                dropAt={
                  movingHere
                    ? dropIndex(sortStageDeals(stageDeals).filter((d) => d.id !== activeDeal.id), activeDeal)
                    : null
                }
                dropHeight={dragHeight}
                previewValue={
                  movingHere
                    ? stageDeals.reduce((sum, d) => sum + (d.value ?? 0), 0) + (activeDeal.value ?? 0)
                    : null
                }
                renderCard={(deal) => <DraggableCard deal={deal} now={now} onOpenDeal={onOpenDeal} />}
              />
            </div>
          )
        })}

        <div className="ml-4 flex flex-shrink-0 items-stretch gap-2">
          {closedStages.map((stage) => (
            <ClosedColumn
              key={stage.id}
              stage={stage}
              isDragging={activeId !== null}
              isOver={overStageId === stage.id}
            />
          ))}
        </div>
      </div>

      {/* Única sombra permitida no quadro (A.2.1): o cartão levantado. */}
      <DragOverlay>
        {activeDeal ? (
          <div className="shadow-lg">
            <DealCard deal={activeDeal} now={now} onOpen={() => {}} />
          </div>
        ) : null}
      </DragOverlay>

      <Dialog open={pendingLoss !== null} onOpenChange={(open) => !open && setPendingLoss(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Motivo da perda</DialogTitle>
          </DialogHeader>
          <select
            aria-label="Motivo da perda"
            value={selectedReasonId}
            onChange={(e) => setSelectedReasonId(e.target.value)}
            className="w-full rounded-sm border border-linha bg-superficie px-3 py-1.5 text-sm text-texto"
          >
            <option value="">Selecione...</option>
            {lossReasons.map((reason) => <option key={reason.id} value={reason.id}>{reason.label}</option>)}
          </select>
          <DialogFooter>
            <button
              type="button"
              disabled={!selectedReasonId}
              onClick={confirmLoss}
              className="rounded-sm bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50"
            >
              Confirmar perda
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DndContext>
  )
}
```

**Cuidado com o cartão dentro do arrasto:** o `DealCard` tem um `<button>` interno e o `DraggableCard` põe os `listeners` do `dnd-kit` no elemento de fora. Com `activationConstraint: { distance: 6 }`, um clique sem movimento passa para o botão (abre o negócio) e um movimento maior que 6px vira arrasto — é exatamente o "clique abre, arrasto move" da spec. Se na prática o clique não abrir, **reporte** em vez de baixar a distância de ativação.

- [ ] **Step 12: Rode e confirme que passa**

Run: `npx vitest run tests/pipeline-board-render.test.tsx tests/pipeline-optimistic-deals.test.tsx`
Expected: PASS.

- [ ] **Step 13: Verifique e faça o commit**

```bash
npx tsc --noEmit && npm run lint && npx vitest run tests/unit/no-legacy-colors.test.ts
git add package.json package-lock.json src/components/pipeline src/lib/pipeline/board.ts tests/pipeline-board-render.test.tsx tests/pipeline-optimistic-deals.test.tsx tests/pipeline-board-lib.test.ts
git commit -m "feat(pipeline): quadro com dnd-kit, espaco de destino e movimento reversivel"
```

---
### Task 7: Ligar o quadro novo à rota `/pipeline` e aposentar o kanban antigo

**Files:**
- Modify: `src/app/(app)/pipeline/page.tsx`, `tests/e2e/deals-pipeline.spec.ts`
- Create: `src/app/(app)/pipeline/pipeline-board-client.tsx`
- Delete: `src/app/(app)/pipeline/pipeline-kanban-client.tsx`, `src/components/kanban/kanban-board.tsx`, `tests/unit/kanban-board.test.tsx`

**Interfaces:**
- Consumes: `loadPipelineBoardWithClient` (Task 3), `BoardHeader` (Task 4), `Board` (Task 6), `moveDealToStage` (`src/server/deals.actions.ts`, já devolve `ActionResult<Deal>`), `toggleFavorite` (`src/server/favorites.actions.ts`).

- [ ] **Step 1: Reescreva a página**

Substitua `src/app/(app)/pipeline/page.tsx` por:

```tsx
import { createClient } from '@/lib/supabase/server'
import { listFavoriteEntityIdsWithClient } from '@/server/favorites'
import { loadPipelineBoardWithClient } from '@/server/pipeline-board'
import { PipelineBoardClient } from './pipeline-board-client'

export default async function PipelinePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const params = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const favoritePipelineIds = await listFavoriteEntityIdsWithClient(supabase, organizationId, user!.id, 'pipeline')

  const { data: pipelines, error: pipelinesError } = await supabase
    .from('pipelines').select('id, name').eq('organization_id', organizationId).order('created_at')
  if (pipelinesError) throw pipelinesError

  if (!pipelines || pipelines.length === 0) {
    return <p className="text-sm text-texto-suave">Nenhum pipeline configurado ainda.</p>
  }

  const favoritePipelineId = favoritePipelineIds.find((id) => pipelines.some((p) => p.id === id)) ?? null
  const selectedPipelineId = params.pipeline && pipelines.some((p) => p.id === params.pipeline)
    ? params.pipeline
    : (favoritePipelineId ?? pipelines[0].id)

  const board = await loadPipelineBoardWithClient(supabase, { organizationId, pipelineId: selectedPipelineId })

  const { data: lossReasons } = await supabase
    .from('loss_reasons').select('id, label').eq('organization_id', organizationId).order('label')

  return (
    <PipelineBoardClient
      organizationId={organizationId}
      currentUserId={user!.id}
      pipelines={pipelines}
      selectedPipelineId={selectedPipelineId}
      favoritePipelineId={favoritePipelineId}
      board={board}
      lossReasons={lossReasons ?? []}
    />
  )
}
```

- [ ] **Step 2: Crie o cliente do quadro**

Crie `src/app/(app)/pipeline/pipeline-board-client.tsx`:

```tsx
'use client'

import { useState, useTransition } from 'react'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { BoardHeader } from '@/components/pipeline/board-header'
import { Board } from '@/components/pipeline/board'
import { moveDealToStage } from '@/server/deals.actions'
import { toggleFavorite } from '@/server/favorites.actions'
import type { PipelineBoardData } from '@/server/pipeline-board'

export function PipelineBoardClient({
  organizationId, currentUserId, pipelines, selectedPipelineId, favoritePipelineId, board, lossReasons,
}: {
  organizationId: string
  currentUserId: string
  pipelines: { id: string; name: string }[]
  selectedPipelineId: string
  favoritePipelineId: string | null
  board: PipelineBoardData
  lossReasons: { id: string; label: string }[]
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [favoriteError, setFavoriteError] = useState('')
  const [, startTransition] = useTransition()

  const isFavoritePipeline = favoritePipelineId === selectedPipelineId

  function setParam(key: string, value: string | null) {
    const params = new URLSearchParams(searchParams.toString())
    if (value === null) params.delete(key)
    else params.set(key, value)
    const query = params.toString()
    router.push(query ? `${pathname}?${query}` : pathname)
  }

  function handleToggleFavorite() {
    startTransition(async () => {
      if (!isFavoritePipeline && favoritePipelineId) {
        const cleared = await toggleFavorite(organizationId, currentUserId, 'pipeline', favoritePipelineId, false)
        if (!cleared.ok) { setFavoriteError(cleared.message); return }
      }
      const result = await toggleFavorite(organizationId, currentUserId, 'pipeline', selectedPipelineId, !isFavoritePipeline)
      if (!result.ok) { setFavoriteError(result.message); return }
      setFavoriteError('')
      router.refresh()
    })
  }

  async function handleMoveDeal(dealId: string, stageId: string, lossReasonId?: string) {
    const result = await moveDealToStage(dealId, stageId, lossReasonId)
    if (result.ok) router.refresh()
    return result
  }

  return (
    <div className="flex flex-col gap-4">
      <BoardHeader
        pipelines={pipelines}
        selectedPipelineId={selectedPipelineId}
        isFavorite={isFavoritePipeline}
        indicators={board.indicators}
        onSelectPipeline={(id) => setParam('pipeline', id)}
        onToggleFavorite={handleToggleFavorite}
      />
      {favoriteError ? <p role="alert" className="text-[12px] text-alerta">{favoriteError}</p> : null}
      <Board
        stages={board.stages}
        deals={board.deals}
        lossReasons={lossReasons}
        now={new Date()}
        onMoveDeal={handleMoveDeal}
        onOpenDeal={(dealId) => setParam('negocio', dealId)}
      />
    </div>
  )
}
```

`handleMoveDeal` **devolve** o `ActionResult` para o `Board` decidir entre manter e reverter — por isso não há `try/catch` em lugar nenhum, e o `router.refresh()` só acontece no caminho de sucesso.

- [ ] **Step 3: Apague o kanban antigo**

```bash
git rm src/app/\(app\)/pipeline/pipeline-kanban-client.tsx src/components/kanban/kanban-board.tsx tests/unit/kanban-board.test.tsx
rmdir src/components/kanban 2>/dev/null || true
```

- [ ] **Step 4: Atualize o e2e para o arrasto de ponteiro**

Em `tests/e2e/deals-pipeline.spec.ts`, o bloco que dispara `DragEvent`s HTML5 via `page.evaluate` **não serve mais** — o `dnd-kit` escuta eventos de ponteiro, então o mouse de verdade do Playwright funciona. Substitua aquele bloco inteiro por:

```ts
  // O quadro usa dnd-kit (eventos de ponteiro), então o mouse real do Playwright
  // exercita o mesmo caminho do usuário — incluindo a distância de ativação de 6px.
  const card = page.locator('article', { hasText: 'Negócio E2E' }).first()
  const lostColumn = page.getByRole('list', { name: 'Etapa Fechado perdido' })

  const cardBox = (await card.boundingBox())!
  const columnBox = (await lostColumn.boundingBox())!
  await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(cardBox.x + cardBox.width / 2 + 20, cardBox.y + cardBox.height / 2, { steps: 5 })
  await page.mouse.move(columnBox.x + columnBox.width / 2, columnBox.y + columnBox.height / 2, { steps: 15 })
  await page.mouse.up()
```

Ajuste também a asserção final: as colunas agora se chamam `Etapa <nome>`, não `Coluna <nome>`.

Acrescente, no mesmo arquivo, um teste do que a spec promete e o jsdom não consegue provar:

```ts
test('arrastar mostra o espaço de destino e soltar move o cartão', async ({ page }) => {
  await page.goto('/pipeline')

  const card = page.locator('article', { hasText: 'Negócio E2E' }).first()
  const alvo = page.getByRole('list', { name: /^Etapa / }).nth(1)

  const cardBox = (await card.boundingBox())!
  const alvoBox = (await alvo.boundingBox())!
  await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(alvoBox.x + alvoBox.width / 2, alvoBox.y + 40, { steps: 15 })

  // O espaço tracejado aparece na posição em que o cartão vai ficar.
  await expect(page.locator('[data-espaco-destino="true"]')).toBeVisible()

  await page.mouse.up()
  await expect(alvo.locator('article', { hasText: 'Negócio E2E' })).toBeVisible()
  await expect(page.locator('[data-espaco-destino="true"]')).toHaveCount(0)
})
```

Se o cenário do arquivo não tiver uma segunda etapa aberta, crie-a no `beforeAll` do mesmo jeito que as outras são criadas — **não** enfraqueça a asserção.

- [ ] **Step 5: Rode a suíte e o e2e**

```bash
npx tsc --noEmit && npm run lint
npm run test
npm run build
npx playwright test tests/e2e/deals-pipeline.spec.ts
```

Rode cada comando como chamada **bloqueante**, nunca em background. Espere PASS em todos.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(pipeline): rota /pipeline passa a usar o quadro Funil reto e aposenta o kanban"
```

---
### Task 8: Extrair o carregamento do detalhe do negócio

A página `/deals/[id]` monta o detalhe com doze consultas escritas direto no componente de rota. O painel lateral precisa dos mesmos dados; o caminho certo é uma função só, usada pelos dois — não uma segunda cópia das consultas.

**Files:**
- Create: `src/server/deal-detail.ts`
- Modify: `src/app/(app)/deals/[id]/page.tsx`
- Test: `tests/integration/deal-detail-load.test.ts`

**Interfaces:**
- Produces: `type DealDetail`, `loadDealDetailWithClient(supabase, dealId)` → `DealDetail | null` (`null` quando a RLS não deixa ver o negócio, ou ele não existe).

- [ ] **Step 1: Escreva o teste**

Crie `tests/integration/deal-detail-load.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createOrganizationWithClient } from '@/server/organizations'
import { loadDealDetailWithClient } from '@/server/deal-detail'
import { takeIdentity, adminClient } from '../helpers/supabase'

const admin = adminClient()

async function seedDeal(organizationId: string, ownerId: string) {
  const { data: pipeline } = await admin
    .from('pipelines').insert({ organization_id: organizationId, name: 'Funil' }).select('id').single()
  const { data: stage } = await admin
    .from('pipeline_stages')
    .insert({ pipeline_id: pipeline!.id, name: 'Proposta', position: 1, stage_type: 'open', probability: 50 })
    .select('id').single()
  const { data: contact } = await admin
    .from('contacts').insert({ organization_id: organizationId, name: 'Iara Souza' }).select('id').single()
  const { data: deal } = await admin.from('deals').insert({
    organization_id: organizationId, title: 'Contrato anual', pipeline_id: pipeline!.id,
    stage_id: stage!.id, contact_id: contact!.id, value: 7000, owner_id: ownerId,
  }).select('id').single()
  await admin.from('tasks').insert({
    organization_id: organizationId, title: 'Enviar contrato', deal_id: deal!.id,
    due_date: '2030-03-03', status: 'pending',
  })
  return { dealId: deal!.id, pipelineId: pipeline!.id, stageId: stage!.id, contactId: contact!.id }
}

describe('loadDealDetailWithClient', () => {
  it('devolve negócio, etapa, cliente, tarefas abertas e a linha do tempo', async () => {
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `Detalhe Org ${Date.now()}`)
    const { dealId, contactId } = await seedDeal(org.id, owner.id)

    const detail = await loadDealDetailWithClient(owner.client, dealId)

    expect(detail).not.toBeNull()
    expect(detail!.deal.title).toBe('Contrato anual')
    expect(detail!.deal.stage_name).toBe('Proposta')
    expect(detail!.deal.contact?.id).toBe(contactId)
    expect(detail!.organizationId).toBe(org.id)
    expect(detail!.openTasks.map((t) => t.title)).toEqual(['Enviar contrato'])
    expect(Array.isArray(detail!.timelineMessages)).toBe(true)
  }, 30_000)

  it('devolve null para negócio de outra organização — a RLS é quem barra', async () => {
    const a = await takeIdentity()
    const orgA = await createOrganizationWithClient(a.client, `Detalhe A ${Date.now()}`)
    const { dealId } = await seedDeal(orgA.id, a.id)

    const b = await takeIdentity()
    await createOrganizationWithClient(b.client, `Detalhe B ${Date.now()}`)

    expect(await loadDealDetailWithClient(b.client, dealId)).toBeNull()
  }, 30_000)
})
```

- [ ] **Step 2: Rode e confirme que falha**

Run: `npx vitest run tests/integration/deal-detail-load.test.ts`
Expected: FAIL — módulo inexistente.

- [ ] **Step 3: Extraia a função**

Crie `src/server/deal-detail.ts` movendo **sem alterar a lógica** todas as consultas hoje no corpo de `src/app/(app)/deals/[id]/page.tsx`, incluindo os comentários que explicam por que `organization_id` vem do próprio registro e por que o erro é lançado antes do `notFound()`. A assinatura:

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { listTimelineMessagesWithClient } from '@/server/conversation-timeline'

export type DealDetail = {
  organizationId: string
  deal: {
    id: string
    title: string
    value: number | null
    stage_id: string
    stage_name: string
    stage_entered_at: string
    contact: { id: string; name: string } | null
    company: { id: string; name: string } | null
    expected_close_date: string | null
    probability: number | null
    source: string | null
    owner_id: string | null
    created_at: string
    tags: { id: string; name: string; color: string }[]
  }
  availableTags: unknown[]
  availableCompanies: { id: string; name: string }[]
  availableContacts: { id: string; name: string }[]
  activityLog: unknown[]
  notes: { id: string; content: string; author_name: string; pinned: boolean; created_at: string }[]
  customFieldDefinitions: unknown[]
  customFieldValues: unknown[]
  openTasks: { id: string; title: string; type: string; priority: string; owner_id: string | null; due_date: string | null; due_time: string | null }[]
  owners: { id: string; name: string }[]
  timelineMessages: Awaited<ReturnType<typeof listTimelineMessagesWithClient>>
}

/** `null` quando o negócio não existe ou a RLS não deixa este usuário vê-lo. */
export async function loadDealDetailWithClient(
  supabase: SupabaseClient<Database>,
  dealId: string,
): Promise<DealDetail | null>
```

Três diferenças em relação ao código de hoje, e só três:
1. `stage_id`, `source`, `owner_id` e `created_at` entram no `select` e no objeto `deal` — o painel precisa deles para a régua de etapas, a origem e a idade do negócio.
2. Em vez de `notFound()`, devolve `null` — quem chama decide (a página chama `notFound()`, o painel mostra um aviso).
3. Um erro real de consulta continua sendo lançado (`throw`), como hoje.

Preserve os tipos `as never` que já existem nas passagens para os componentes: eles são o contrato atual e mudá-los é outro trabalho.

- [ ] **Step 4: Reescreva a página para usar a função**

`src/app/(app)/deals/[id]/page.tsx` fica assim:

```tsx
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { loadDealDetailWithClient } from '@/server/deal-detail'
import { DealDetailClient } from './deal-detail-client'

export default async function DealDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const detail = await loadDealDetailWithClient(supabase, id)
  if (!detail) notFound()

  return (
    <DealDetailClient
      organizationId={detail.organizationId}
      deal={detail.deal as never}
      availableTags={detail.availableTags as never}
      availableCompanies={detail.availableCompanies}
      availableContacts={detail.availableContacts}
      activityLog={detail.activityLog as never}
      notes={detail.notes}
      customFieldDefinitions={detail.customFieldDefinitions as never}
      customFieldValues={detail.customFieldValues as never}
      openTasks={detail.openTasks as never}
      owners={detail.owners}
      timelineMessages={detail.timelineMessages}
    />
  )
}
```

Se algum `as never` ficar desnecessário porque os tipos já batem, tire-o — mas **não** relaxe nenhum tipo para fazer compilar.

- [ ] **Step 5: Rode tudo que toca o detalhe do negócio**

```bash
npx tsc --noEmit && npm run lint
npx vitest run tests/integration/deal-detail-load.test.ts
npm run test
```

A página `/deals/[id]` não pode mudar de comportamento: se algum teste existente dela falhar, o problema é a extração, não o teste.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "refactor(negocios): carregamento do detalhe vira funcao reutilizavel"
```

---
### Task 9: Painel lateral — casca, cabeçalho, régua de etapas e coluna de dados

"Abertura A": o painel desliza da direita e cobre ~2/3 da largura; o quadro continua visível atrás. O estado mora na URL (`?negocio=<id>`), então o endereço é compartilhável e `Esc`/voltar fecham.

**Files:**
- Create: `src/components/pipeline/deal-drawer.tsx`, `src/components/pipeline/stage-ruler.tsx`, `src/components/pipeline/deal-drawer-data.tsx`
- Modify: `src/app/(app)/pipeline/page.tsx`, `src/app/(app)/pipeline/pipeline-board-client.tsx`
- Test: `tests/pipeline-stage-ruler.test.tsx`, `tests/pipeline-deal-drawer.test.tsx`

**Interfaces:**
- Consumes: `DealDetail` (Task 8), `moveDealToStage`, `@radix-ui/react-dialog` (já instalado, base de `src/components/ui/dialog.tsx`).
- Produces: `StageRuler` com `{ stages, currentStageId, onSelect, disabled }`; `DealDrawer` com `{ detail, stages, lossReasons, now, onClose, onMoveDeal }`.

**Por que Radix direto e não `DialogContent`:** o `DialogContent` do shadcn centraliza o conteúdo na tela. O painel precisa ficar colado à direita e ocupar a altura toda. Usar `Dialog.Root`/`Dialog.Portal`/`Dialog.Overlay`/`Dialog.Content` do Radix dá esse controle mantendo de graça o que importa — foco preso, `Esc`, retorno do foco, bloqueio de rolagem.

- [ ] **Step 1: Escreva o teste da régua de etapas**

Crie `tests/pipeline-stage-ruler.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StageRuler } from '@/components/pipeline/stage-ruler'

const stages = [
  { id: 's1', name: 'Entrada', position: 1, stageType: 'open' as const },
  { id: 's2', name: 'Proposta', position: 2, stageType: 'open' as const },
  { id: 's3', name: 'Negociação', position: 3, stageType: 'open' as const },
]

describe('StageRuler', () => {
  it('marca a etapa atual e deixa as outras clicáveis', async () => {
    const onSelect = vi.fn()
    render(<StageRuler stages={stages} currentStageId="s2" onSelect={onSelect} disabled={false} />)

    expect(screen.getByRole('button', { name: 'Proposta' })).toHaveAttribute('aria-current', 'step')
    await userEvent.click(screen.getByRole('button', { name: 'Negociação' }))
    expect(onSelect).toHaveBeenCalledWith('s3')
  })

  it('não dispara nada ao clicar na etapa em que o negócio já está', async () => {
    const onSelect = vi.fn()
    render(<StageRuler stages={stages} currentStageId="s2" onSelect={onSelect} disabled={false} />)
    await userEvent.click(screen.getByRole('button', { name: 'Proposta' }))
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('desabilita tudo enquanto um movimento está em andamento', () => {
    render(<StageRuler stages={stages} currentStageId="s2" onSelect={vi.fn()} disabled />)
    for (const stage of stages) {
      expect(screen.getByRole('button', { name: stage.name })).toBeDisabled()
    }
  })

  it('só mostra etapas abertas', () => {
    render(
      <StageRuler
        stages={[...stages, { id: 's4', name: 'Ganho', position: 4, stageType: 'won' as const }]}
        currentStageId="s1" onSelect={vi.fn()} disabled={false}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Ganho' })).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Implemente a régua**

Crie `src/components/pipeline/stage-ruler.tsx`:

```tsx
'use client'

export type RulerStage = { id: string; name: string; position: number; stageType: 'open' | 'won' | 'lost' }

/**
 * Régua de etapas clicável (spec C.4): move o negócio sem arrastar, pela mesma
 * Server Action do arrasto. É também o caminho acessível por teclado para mover
 * um negócio — no quadro, arrastar é gesto de ponteiro.
 */
export function StageRuler({
  stages, currentStageId, onSelect, disabled,
}: {
  stages: RulerStage[]
  currentStageId: string
  onSelect: (stageId: string) => void
  disabled: boolean
}) {
  const open = stages.filter((s) => s.stageType === 'open').sort((a, b) => a.position - b.position)
  const currentIndex = open.findIndex((s) => s.id === currentStageId)

  return (
    <nav aria-label="Etapas do pipeline" className="flex items-stretch gap-px">
      {open.map((stage, index) => {
        const isCurrent = stage.id === currentStageId
        const isPast = currentIndex >= 0 && index < currentIndex
        return (
          <button
            key={stage.id}
            type="button"
            disabled={disabled}
            aria-current={isCurrent ? 'step' : undefined}
            onClick={() => { if (!isCurrent) onSelect(stage.id) }}
            className={`flex-1 border-t-2 px-2 py-1.5 text-left text-[11px] transition-colors disabled:opacity-50 ${
              isCurrent
                ? 'border-destaque text-texto-forte'
                : isPast
                  ? 'border-linha-forte text-texto-suave hover:text-texto'
                  : 'border-linha text-texto-apagado hover:text-texto-suave'
            }`}
          >
            {stage.name}
          </button>
        )
      })}
    </nav>
  )
}
```

- [ ] **Step 3: Rode o teste da régua**

Run: `npx vitest run tests/pipeline-stage-ruler.test.tsx`
Expected: PASS.

- [ ] **Step 4: Escreva o teste do painel**

Crie `tests/pipeline-deal-drawer.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DealDrawer } from '@/components/pipeline/deal-drawer'
import type { DealDetail } from '@/server/deal-detail'

const stages = [
  { id: 's1', name: 'Entrada', position: 1, stageType: 'open' as const },
  { id: 's2', name: 'Proposta', position: 2, stageType: 'open' as const },
  { id: 's3', name: 'Ganho', position: 3, stageType: 'won' as const },
  { id: 's4', name: 'Perdido', position: 4, stageType: 'lost' as const },
]

const detail = {
  organizationId: 'org',
  deal: {
    id: 'd1', title: 'Contrato anual', value: 7000, stage_id: 's2', stage_name: 'Proposta',
    stage_entered_at: '2026-09-01T12:00:00.000Z',
    contact: { id: 'c1', name: 'Iara Souza' }, company: { id: 'co1', name: 'Acme Ltda' },
    expected_close_date: '2026-10-10', probability: 60, source: 'Indicação', owner_id: 'u1',
    created_at: '2026-08-01T12:00:00.000Z',
    tags: [{ id: 'tg', name: 'Renovação', color: '#123456' }],
  },
  availableTags: [], availableCompanies: [], availableContacts: [], activityLog: [], notes: [],
  customFieldDefinitions: [], customFieldValues: [],
  openTasks: [{ id: 't1', title: 'Enviar contrato', type: 'general', priority: 'medium', owner_id: null, due_date: '2026-09-20', due_time: null }],
  owners: [{ id: 'u1', name: 'Joana Dias' }],
  timelineMessages: [],
} as unknown as DealDetail

function renderDrawer(over: Partial<React.ComponentProps<typeof DealDrawer>> = {}) {
  return render(
    <DealDrawer
      detail={detail}
      stages={stages}
      lossReasons={[{ id: 'lr1', label: 'Preço' }]}
      now={new Date('2026-09-13T12:00:00.000Z')}
      onClose={vi.fn()}
      onMoveDeal={vi.fn().mockResolvedValue({ ok: true, data: null })}
      {...over}
    />,
  )
}

describe('DealDrawer', () => {
  it('mostra o cliente em destaque, o título do negócio e a idade', () => {
    renderDrawer()
    expect(screen.getByRole('heading', { name: 'Acme Ltda' })).toBeInTheDocument()
    expect(screen.getByText('Contrato anual')).toBeInTheDocument()
    expect(screen.getByText(/43 dias/)).toBeInTheDocument() // criado em 01/08
  })

  it('mostra o resumo: valor, responsável, fechamento previsto, probabilidade e origem', () => {
    renderDrawer()
    expect(screen.getByText('R$ 7.000,00')).toBeInTheDocument()
    expect(screen.getByText('Joana Dias')).toBeInTheDocument()
    expect(screen.getByText('10/10/2026')).toBeInTheDocument()
    expect(screen.getByText('60%')).toBeInTheDocument()
    expect(screen.getByText('Indicação')).toBeInTheDocument()
  })

  it('lista as tarefas abertas e as tags', () => {
    renderDrawer()
    expect(screen.getByText('Enviar contrato')).toBeInTheDocument()
    expect(screen.getByText('Renovação')).toBeInTheDocument()
  })

  it('leva à página completa do negócio', () => {
    renderDrawer()
    expect(screen.getByRole('link', { name: /Abrir página/ })).toHaveAttribute('href', '/deals/d1')
  })

  it('move o negócio pela régua de etapas', async () => {
    const onMoveDeal = vi.fn().mockResolvedValue({ ok: true, data: null })
    renderDrawer({ onMoveDeal })
    await userEvent.click(screen.getByRole('button', { name: 'Entrada' }))
    expect(onMoveDeal).toHaveBeenCalledWith('d1', 's1', undefined)
  })

  it('pede o motivo antes de marcar como perdido', async () => {
    const onMoveDeal = vi.fn().mockResolvedValue({ ok: true, data: null })
    renderDrawer({ onMoveDeal })
    await userEvent.click(screen.getByRole('button', { name: 'Perdido' }))
    expect(onMoveDeal).not.toHaveBeenCalled()
    expect(screen.getByText('Motivo da perda')).toBeInTheDocument()

    await userEvent.selectOptions(screen.getByLabelText('Motivo da perda'), 'lr1')
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar perda' }))
    expect(onMoveDeal).toHaveBeenCalledWith('d1', 's4', 'lr1')
  })

  it('marca como ganho direto, sem diálogo', async () => {
    const onMoveDeal = vi.fn().mockResolvedValue({ ok: true, data: null })
    renderDrawer({ onMoveDeal })
    await userEvent.click(screen.getByRole('button', { name: 'Ganho' }))
    expect(onMoveDeal).toHaveBeenCalledWith('d1', 's3', undefined)
  })

  it('mostra a mensagem da action quando o movimento é recusado', async () => {
    const onMoveDeal = vi.fn().mockResolvedValue({ ok: false, message: 'Movimento bloqueado.' })
    renderDrawer({ onMoveDeal })
    await userEvent.click(screen.getByRole('button', { name: 'Entrada' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Movimento bloqueado.')
  })

  it('fecha ao pedir para fechar', async () => {
    const onClose = vi.fn()
    renderDrawer({ onClose })
    await userEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('usa o contato quando o negócio não tem empresa', () => {
    renderDrawer({
      detail: { ...detail, deal: { ...detail.deal, company: null } } as DealDetail,
    })
    expect(screen.getByRole('heading', { name: 'Iara Souza' })).toBeInTheDocument()
  })
})
```

- [ ] **Step 5: Rode e confirme que falha**

Run: `npx vitest run tests/pipeline-deal-drawer.test.tsx`
Expected: FAIL — componente inexistente.

- [ ] **Step 6: Implemente a coluna de dados**

Crie `src/components/pipeline/deal-drawer-data.tsx` com a coluna esquerda em leitura. Seções, nesta ordem: **Resumo** (valor, responsável, fechamento previsto, probabilidade, origem), **Cliente** (contato e empresa, com link para cada um), **Tags**, **Tarefas abertas** (com botão "+ tarefa" que leva a `/deals/[id]`), **Campos personalizados**. Use o rótulo de seção padrão (`font-mono text-[10px] uppercase tracking-[0.12em] text-texto-apagado`), pares rótulo/valor separados por linha fina de 1px, e **todo número em `font-mono tabular-nums`**. Datas de coluna `DATE` (`expected_close_date`) são formatadas fatiando a string (`10/10/2026`), nunca passando por `new Date` — o fuso trocaria o dia.

Assinatura:

```tsx
export function DealDrawerData({
  detail, now,
}: {
  detail: DealDetail
  now: Date
}): React.ReactElement
```

- [ ] **Step 7: Implemente a casca do painel**

Crie `src/components/pipeline/deal-drawer.tsx`:

```tsx
'use client'

import { useState } from 'react'
import Link from 'next/link'
import * as Dialog from '@radix-ui/react-dialog'
import { ExternalLink, X } from 'lucide-react'
import { StageRuler, type RulerStage } from './stage-ruler'
import { DealDrawerData } from './deal-drawer-data'
import { formatDays, formatPercent } from '@/lib/format'
import { daysSince } from '@/lib/pipeline/board'
import type { DealDetail } from '@/server/deal-detail'

type MoveResult = { ok: true; data: unknown } | { ok: false; message: string }

const LABEL = 'font-mono text-[10px] uppercase tracking-[0.12em] text-texto-apagado'
const NUMBER = 'font-mono tabular-nums'

export function DealDrawer({
  detail, stages, lossReasons, now, onClose, onMoveDeal,
}: {
  detail: DealDetail
  stages: RulerStage[]
  lossReasons: { id: string; label: string }[]
  now: Date
  onClose: () => void
  onMoveDeal: (dealId: string, stageId: string, lossReasonId?: string) => Promise<MoveResult>
}) {
  const [error, setError] = useState('')
  const [moving, setMoving] = useState(false)
  const [pendingLossStageId, setPendingLossStageId] = useState<string | null>(null)
  const [selectedReasonId, setSelectedReasonId] = useState('')

  const { deal } = detail
  const clientName = deal.company?.name ?? deal.contact?.name ?? ''
  const wonStage = stages.find((s) => s.stageType === 'won') ?? null
  const lostStage = stages.find((s) => s.stageType === 'lost') ?? null

  async function move(stageId: string, lossReasonId?: string) {
    setMoving(true)
    setError('')
    const result = await onMoveDeal(deal.id, stageId, lossReasonId)
    setMoving(false)
    if (!result.ok) setError(result.message)
  }

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose() }}>
      <Dialog.Portal>
        {/* O quadro continua visível atrás: véu leve, sem desfoque. */}
        <Dialog.Overlay className="fixed inset-0 z-40 bg-navegacao/40" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[66vw] flex-col border-l border-linha-forte bg-fundo shadow-2xl focus:outline-none"
        >
          <header className="flex items-start justify-between gap-4 border-b border-linha px-5 py-4">
            <div className="min-w-0">
              <Dialog.Title className="truncate text-[19px] font-extrabold leading-tight text-texto-forte">
                {clientName}
              </Dialog.Title>
              <p className="truncate text-[13px] text-texto-suave">{deal.title}</p>
              <p className={`${NUMBER} text-[11px] text-texto-apagado`}>
                {formatDays(daysSince(deal.created_at, now))} de negócio
              </p>
            </div>

            <div className="flex flex-shrink-0 items-center gap-2">
              {wonStage ? (
                <button
                  type="button" disabled={moving} onClick={() => void move(wonStage.id)}
                  className="rounded-sm border border-linha-forte px-2.5 py-1 text-[12px] text-texto hover:border-destaque disabled:opacity-50"
                >
                  Ganho
                </button>
              ) : null}
              {lostStage ? (
                <button
                  type="button" disabled={moving}
                  onClick={() => { setPendingLossStageId(lostStage.id); setSelectedReasonId('') }}
                  className="rounded-sm border border-linha-forte px-2.5 py-1 text-[12px] text-texto hover:border-alerta disabled:opacity-50"
                >
                  Perdido
                </button>
              ) : null}
              <Link
                href={`/deals/${deal.id}`}
                className="flex items-center gap-1 rounded-sm border border-linha px-2.5 py-1 text-[12px] text-texto-suave hover:text-texto"
              >
                Abrir página
                <ExternalLink aria-hidden="true" strokeWidth={1.7} className="h-3 w-3" />
              </Link>
              <Dialog.Close
                aria-label="Fechar"
                className="rounded-sm p-1 text-texto-suave hover:text-texto-forte"
              >
                <X aria-hidden="true" strokeWidth={1.7} className="h-4 w-4" />
              </Dialog.Close>
            </div>
          </header>

          <div className="flex items-center gap-6 border-b border-linha px-5 py-3">
            <div className="min-w-0 flex-1">
              <StageRuler
                stages={stages}
                currentStageId={deal.stage_id}
                onSelect={(stageId) => void move(stageId)}
                disabled={moving}
              />
            </div>
            <div className="flex flex-shrink-0 gap-5">
              <span className="flex flex-col">
                <span className={LABEL}>Probabilidade</span>
                <span className={`${NUMBER} text-[13px] text-texto`}>{formatPercent(deal.probability)}</span>
              </span>
              <span className="flex flex-col">
                <span className={LABEL}>Fechamento</span>
                <span className={`${NUMBER} text-[13px] text-texto`}>
                  {deal.expected_close_date
                    ? deal.expected_close_date.split('-').reverse().join('/')
                    : '—'}
                </span>
              </span>
            </div>
          </div>

          {error ? <p role="alert" className="border-b border-linha px-5 py-2 text-[12px] text-alerta">{error}</p> : null}

          {pendingLossStageId ? (
            <div className="flex items-end gap-2 border-b border-linha px-5 py-3">
              <label className="flex flex-col gap-1">
                <span className={LABEL}>Motivo da perda</span>
                <select
                  aria-label="Motivo da perda"
                  value={selectedReasonId}
                  onChange={(e) => setSelectedReasonId(e.target.value)}
                  className="rounded-sm border border-linha bg-superficie px-2 py-1 text-[12px] text-texto"
                >
                  <option value="">Selecione...</option>
                  {lossReasons.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                </select>
              </label>
              <button
                type="button"
                disabled={!selectedReasonId || moving}
                onClick={() => {
                  const stageId = pendingLossStageId
                  setPendingLossStageId(null)
                  void move(stageId, selectedReasonId)
                }}
                className="rounded-sm bg-destaque px-2.5 py-1 text-[12px] font-medium text-sobre-destaque disabled:opacity-50"
              >
                Confirmar perda
              </button>
              <button
                type="button"
                onClick={() => setPendingLossStageId(null)}
                className="rounded-sm px-2.5 py-1 text-[12px] text-texto-suave hover:text-texto"
              >
                Cancelar
              </button>
            </div>
          ) : null}

          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="min-h-0 overflow-y-auto border-r border-linha px-5 py-4">
              <DealDrawerData detail={detail} now={now} />
            </div>
            {/* A coluna da conversa entra na Task 10. */}
            <div className="min-h-0 overflow-y-auto px-5 py-4" data-coluna="conversa" />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
```

O diálogo de motivo de perda aqui é **em linha**, não um `Dialog` dentro do `Dialog` — dois modais empilhados brigam por foco no Radix.

- [ ] **Step 8: Ligue o painel à rota**

Em `src/app/(app)/pipeline/page.tsx`, depois de carregar o quadro:

```tsx
  const dealDetail = params.negocio
    ? await loadDealDetailWithClient(supabase, params.negocio)
    : null
```

e passe `dealDetail` ao `PipelineBoardClient`. No cliente, renderize o painel quando `dealDetail` existir, fechando com `setParam('negocio', null)`:

```tsx
      {dealDetail ? (
        <DealDrawer
          detail={dealDetail}
          stages={board.stages}
          lossReasons={lossReasons}
          now={new Date()}
          onClose={() => setParam('negocio', null)}
          onMoveDeal={handleMoveDeal}
        />
      ) : null}
```

`?negocio=` com um id que a RLS não deixa ver devolve `null` — o painel simplesmente não abre. Não invente uma mensagem de erro para isso.

- [ ] **Step 9: Rode e confirme que passa**

```bash
npx vitest run tests/pipeline-deal-drawer.test.tsx tests/pipeline-stage-ruler.test.tsx
npx tsc --noEmit && npm run lint && npx vitest run tests/unit/no-legacy-colors.test.ts
```

- [ ] **Step 10: Commit**

```bash
git add -A
git commit -m "feat(pipeline): painel lateral do negocio com regua de etapas e coluna de dados"
```

---
### Task 10: Painel lateral — coluna da conversa

Aqui o quadro deixa de ser só visualização: o vendedor fala com o cliente sem sair do pipeline. **Honestidade obrigatória (spec C.4):** hoje "Enviar" **registra** a mensagem no CRM, não envia. O compositor diz isso, e o WhatsApp aparece com cadeado, não escondido.

**Files:**
- Create: `src/server/deal-conversations.ts`, `src/components/pipeline/deal-drawer-conversation.tsx`
- Modify: `src/components/pipeline/deal-drawer.tsx`, `src/app/(app)/pipeline/page.tsx`, `src/app/(app)/pipeline/pipeline-board-client.tsx`
- Test: `tests/integration/deal-conversations.test.ts`, `tests/pipeline-deal-drawer-conversation.test.tsx`

**Interfaces:**
- Consumes: `ConversationThread` (`src/components/conversations/conversation-thread.tsx`, props `{ conversationId, channel, initialMessages }` — já traz o compositor e as actions), `Timeline` (`src/components/timeline/timeline.tsx`), `createConversation` (`src/server/conversations.actions.ts`).
- Produces: `type DealConversation`, `loadDealConversationsWithClient(supabase, contactId)`; `DealDrawerConversation`.

- [ ] **Step 1: Escreva o teste do carregamento**

Crie `tests/integration/deal-conversations.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createOrganizationWithClient } from '@/server/organizations'
import { loadDealConversationsWithClient } from '@/server/deal-conversations'
import { takeIdentity, adminClient } from '../helpers/supabase'

const admin = adminClient()

describe('loadDealConversationsWithClient', () => {
  it('traz as conversas do contato com as mensagens em ordem', async () => {
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `Conv Org ${Date.now()}`)
    const { data: contact } = await admin
      .from('contacts').insert({ organization_id: org.id, name: 'Nina Prado' }).select('id').single()
    const { data: conversation } = await admin.from('conversations').insert({
      organization_id: org.id, contact_id: contact!.id, channel: 'email', unread_count: 1,
    }).select('id').single()
    await admin.from('messages').insert([
      { organization_id: org.id, conversation_id: conversation!.id, direction: 'inbound', body: 'Primeira', sent_at: '2026-09-01T10:00:00.000Z' },
      { organization_id: org.id, conversation_id: conversation!.id, direction: 'outbound', body: 'Segunda', sent_at: '2026-09-02T10:00:00.000Z' },
    ])

    const conversations = await loadDealConversationsWithClient(owner.client, contact!.id)

    expect(conversations).toHaveLength(1)
    expect(conversations[0].channel).toBe('email')
    expect(conversations[0].unreadCount).toBe(1)
    expect(conversations[0].messages.map((m) => m.body)).toEqual(['Primeira', 'Segunda'])
  }, 30_000)

  it('devolve lista vazia para contato de outra organização — a RLS é quem barra', async () => {
    const a = await takeIdentity()
    const orgA = await createOrganizationWithClient(a.client, `Conv A ${Date.now()}`)
    const { data: contact } = await admin
      .from('contacts').insert({ organization_id: orgA.id, name: 'Sigiloso' }).select('id').single()
    await admin.from('conversations').insert({
      organization_id: orgA.id, contact_id: contact!.id, channel: 'email',
    })

    const b = await takeIdentity()
    await createOrganizationWithClient(b.client, `Conv B ${Date.now()}`)

    expect(await loadDealConversationsWithClient(b.client, contact!.id)).toEqual([])
  }, 30_000)

  it('devolve lista vazia sem contato', async () => {
    const owner = await takeIdentity()
    expect(await loadDealConversationsWithClient(owner.client, null)).toEqual([])
  }, 15_000)
})
```

- [ ] **Step 2: Implemente o carregamento**

Crie `src/server/deal-conversations.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { ConversationChannel } from '@/lib/conversations'
import type { ThreadMessage } from '@/lib/conversation-types'

export type DealConversation = {
  id: string
  channel: ConversationChannel
  unreadCount: number
  lastMessageAt: string | null
  messages: ThreadMessage[]
}

/**
 * Conversas do contato do negócio, com as mensagens já carregadas, para o painel
 * lateral do quadro (spec C.4). Uma consulta de conversas e uma de mensagens —
 * não uma consulta por conversa.
 */
export async function loadDealConversationsWithClient(
  supabase: SupabaseClient<Database>,
  contactId: string | null,
): Promise<DealConversation[]> {
  if (!contactId) return []

  const { data: conversations, error } = await supabase
    .from('conversations')
    .select('id, channel, unread_count, last_message_at')
    .eq('contact_id', contactId)
    .order('last_message_at', { ascending: false, nullsFirst: false })
  if (error) throw new Error('Não foi possível carregar as conversas do negócio.')
  if (!conversations || conversations.length === 0) return []

  const { data: messages } = await supabase
    .from('messages')
    .select('id, conversation_id, direction, body, sent_at, author_id, profiles(full_name, email)')
    .in('conversation_id', conversations.map((c) => c.id))
    .order('sent_at', { ascending: true })

  const byConversation = new Map<string, ThreadMessage[]>()
  for (const row of messages ?? []) {
    const author = row.profiles as { full_name: string | null; email: string } | null
    const list = byConversation.get(row.conversation_id) ?? []
    list.push({
      id: row.id,
      direction: row.direction,
      body: row.body,
      sentAt: row.sent_at,
      authorName: author ? (author.full_name ?? author.email) : null,
    })
    byConversation.set(row.conversation_id, list)
  }

  return conversations.map((c) => ({
    id: c.id,
    channel: c.channel,
    unreadCount: c.unread_count,
    lastMessageAt: c.last_message_at,
    messages: byConversation.get(c.id) ?? [],
  }))
}
```

Confirme o nome real da coluna de autor em `messages` (o `select` acima assume `author_id` com `profiles(...)` embutido) olhando `getConversationThreadWithClient` em `src/server/conversations.ts`, e use exatamente o mesmo `select` que ela usa para montar `ThreadMessage`.

Run: `npx vitest run tests/integration/deal-conversations.test.ts` → PASS.

- [ ] **Step 3: Escreva o teste da coluna**

Crie `tests/pipeline-deal-drawer-conversation.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DealDrawerConversation } from '@/components/pipeline/deal-drawer-conversation'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const conversations = [
  {
    id: 'cv1', channel: 'email' as const, unreadCount: 2, lastMessageAt: '2026-09-10T10:00:00.000Z',
    messages: [{ id: 'm1', direction: 'inbound' as const, body: 'Bom dia', sentAt: '2026-09-10T10:00:00.000Z', authorName: null }],
  },
]

function renderColumn(over: Partial<React.ComponentProps<typeof DealDrawerConversation>> = {}) {
  return render(
    <DealDrawerConversation
      organizationId="org"
      contact={{ id: 'c1', name: 'Iara Souza' }}
      conversations={conversations}
      timelineMessages={[]}
      {...over}
    />,
  )
}

describe('DealDrawerConversation', () => {
  it('mostra uma aba por canal com conversa, mais Histórico', () => {
    renderColumn()
    expect(screen.getByRole('tab', { name: /E-mail/ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Histórico/ })).toBeInTheDocument()
  })

  it('mostra as mensagens do canal aberto', () => {
    renderColumn()
    expect(screen.getByText('Bom dia')).toBeInTheDocument()
  })

  it('diz a verdade sobre o envio: hoje registra, não envia', () => {
    renderColumn()
    expect(screen.getByText(/envio real a partir da 9\.3/i)).toBeInTheDocument()
  })

  it('mostra o WhatsApp como aba com cadeado, não escondida', async () => {
    renderColumn()
    const whatsapp = screen.getByRole('tab', { name: /WhatsApp/ })
    expect(whatsapp).toBeInTheDocument()
    expect(whatsapp).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(whatsapp)
    expect(screen.getByText(/em breve/i)).toBeInTheDocument()
  })

  it('oferece iniciar conversa num canal ainda sem conversa', async () => {
    renderColumn({ conversations: [] })
    expect(screen.getByRole('button', { name: /Iniciar conversa/ })).toBeInTheDocument()
  })

  it('pede um contato quando o negócio só tem empresa', () => {
    renderColumn({ contact: null })
    expect(screen.getByText(/Adicione um contato ao negócio para conversar/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Iniciar conversa/ })).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 4: Implemente a coluna**

Crie `src/components/pipeline/deal-drawer-conversation.tsx`. Requisitos, todos verificados pelo teste acima:

- Abas (`role="tablist"`/`role="tab"`/`role="tabpanel"`, com `aria-selected`): uma por canal que já tem conversa, mais **E-mail** sempre, mais **WhatsApp** sempre com `aria-disabled="true"` e um cadeado (`Lock` do lucide, `strokeWidth={1.7}`), mais **Histórico**.
- Aba de canal com conversa: renderiza `<ConversationThread conversationId={...} channel={...} initialMessages={...} key={conversationId} />` — o `key` é o que zera o estado ao trocar de aba.
- Logo acima do compositor, a nota de honestidade: **"Enviar registra a mensagem no CRM — envio real a partir da 9.3"**, em `texto-suave`, 11px.
- Aba de canal sem conversa: botão "Iniciar conversa por e-mail" que chama `createConversation(organizationId, { subjectType: 'contact', subjectId: contact.id, channel })` e, em caso de `ok: false`, mostra `result.message` num `role="alert"`. Nada de `try/catch`.
- Aba WhatsApp: painel com "WhatsApp em breve — o canal ainda não está conectado."
- Aba Histórico: `<Timeline messages={timelineMessages} />` (use a mesma prop que `DealDetailClient` usa; confira o nome real antes).
- Sem contato (negócio só com empresa): nenhuma aba de canal, só a mensagem "Adicione um contato ao negócio para conversar." e o Histórico.

Assinatura:

```tsx
export function DealDrawerConversation({
  organizationId, contact, conversations, timelineMessages,
}: {
  organizationId: string
  contact: { id: string; name: string } | null
  conversations: DealConversation[]
  timelineMessages: DealDetail['timelineMessages']
}): React.ReactElement
```

- [ ] **Step 5: Ligue a coluna ao painel**

Em `deal-drawer.tsx`, troque o `<div data-coluna="conversa" />` por `<DealDrawerConversation … />`, e acrescente `conversations` às props de `DealDrawer`. Em `page.tsx`, carregue-as junto do detalhe:

```tsx
  const dealConversations = dealDetail
    ? await loadDealConversationsWithClient(supabase, dealDetail.deal.contact?.id ?? null)
    : []
```

- [ ] **Step 6: Rode e confirme que passa**

```bash
npx vitest run tests/pipeline-deal-drawer-conversation.test.tsx tests/pipeline-deal-drawer.test.tsx tests/integration/deal-conversations.test.ts
npx tsc --noEmit && npm run lint && npx vitest run tests/unit/no-legacy-colors.test.ts
```

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(pipeline): conversa com o cliente dentro do painel do negocio"
```

---

### Task 11: Verificação final e revisão visual por captura

**Files:**
- Modify: `scripts/capture-screens.ts` (se as rotas do painel não estiverem cobertas)
- Test: nenhum novo

- [ ] **Step 1: Suíte completa, build e e2e**

Cada um como chamada **bloqueante**, nunca em background:

```bash
npx tsc --noEmit
npm run lint
npm run test
npm run build
npx playwright test
```

Todos precisam passar. Se um teste que não é do Pipeline falhar, **investigue antes de chamar de instável**: rode o arquivo sozinho e compare.

- [ ] **Step 2: Acrescente as telas novas às capturas**

Em `scripts/capture-screens.ts`, garanta que a lista de rotas inclui `/pipeline` **e** `/pipeline?negocio=<id>` (use um negócio do seed local). O script já faz as duas passadas de tema — não mexa nessa parte.

- [ ] **Step 3: Gere e revise as capturas nos dois temas**

```bash
npm run capture:dev    # deixe rodando em outro terminal; usa .env.test (Supabase LOCAL)
npm run capture:screens
```

O script **recusa** rodar contra um Supabase que não seja local — se ele recusar, pare: não contorne.

Abra a galeria `index.html` na pasta que o script imprimir ao terminar (hoje `.superpowers/capturas/v1/`) e confira, em **dark** e em **light**:
1. Nome do cliente legível em todo cartão, sem estourar nem ficar sob o selo de "novas".
2. Nenhuma etapa abaixo de 272px; nenhuma fresta entre as colunas.
3. Friso de estado visível nos dois temas.
4. Nenhum gradiente, brilho, sombra decorativa ou canto acima de 4px.
5. Todo número em mono.
6. Painel lateral: quadro visível atrás, colunas sem texto espremido, cadeado do WhatsApp presente.

Anote no relatório o que não estiver certo, com o nome do arquivo da captura.

- [ ] **Step 4: Commit final**

```bash
git add -A
git commit -m "chore(pipeline): capturas cobrem o quadro e o painel do negocio"
```

---

## Verificação de cobertura da spec

| Requisito da spec | Task |
|---|---|
| C.1 indicadores reaproveitando `computeForecast`/`computeFunnel`/regra de atenção | 2, 3, 4 |
| C.1 etapas com largura proporcional, mínimo 272px, rolagem | 1, 6 |
| C.1 cabeçalho da etapa: nome, valor, quantidade, média de dias | 3, 6 |
| C.1 conversão no encaixe, 90 dias, `—` sem histórico | 2, 3, 6 |
| C.1 Ganho/Perdido estreitos, total do mês, alargam no arrasto | 3, 6 |
| C.2 cartão K1 completo, nome do cliente conforme A.2.6 | 5 |
| C.2 friso, selo de novas, tags, próximo passo | 3, 5 |
| C.3 `dnd-kit`, 6px de ativação, teclado | 6 |
| C.3 cartão levantado, origem a 30%, etapa-alvo em foco, valor resultante | 6 |
| C.3 espaço de destino na posição exata | 1, 6, 7 (e2e) |
| C.3 otimista e reversível, sem `try/catch` | 6 |
| C.4 painel A, `?negocio=`, `Esc`, voltar | 9 |
| C.4 topo, régua clicável, Ganho/Perdido, "Abrir página ↗" | 9 |
| C.4 coluna esquerda reaproveitando o carregamento do detalhe | 8, 9 |
| C.4 coluna direita com `conversation-thread`, abas, Histórico | 10 |
| C.4 honestidade sobre envio, WhatsApp com cadeado | 10 |
| F.2 verificação comum + capturas nos dois temas | 11 |
