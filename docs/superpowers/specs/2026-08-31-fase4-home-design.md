# Fase 4 (Home / Central de Trabalho) — Design

**Status:** aprovado para virar plano de implementação.
**Precede:** `docs/superpowers/plans/2026-08-31-fase4-home.md` (a ser criado pela skill writing-plans).
**Fonte:** PROMPT_MESTRE seção 5 ("Home / Central de Trabalho"), com apoio das seções 69
("Próxima Ação") e 70 ("Saúde do Negócio") para a regra do widget 2.

## Objetivo

Substituir a página inicial placeholder (`src/app/(app)/page.tsx`) por uma central de trabalho
real: tarefas do dia, negócios que precisam de atenção, leads recentes, agenda, resumo pessoal e
atividade recente — os seis blocos da seção 5 do PROMPT_MESTRE.

## Decisões fechadas no brainstorming

1. **Escopo por papel.** `admin`/`gestor`/`visualizador` veem dados de **toda a organização** nos
   widgets que fazem sentido em agregado (negócios que precisam de atenção, leads recentes,
   atividade recente). `vendedor`/`sdr` veem só os seus (`owner_id` = eu / `payload.actor_id` = eu,
   conforme a tabela). Os widgets "Minhas tarefas de hoje", "Agenda" e "Resumo pessoal" são
   **sempre pessoais**, para todo mundo, porque o próprio nome do widget já é individual — não há
   uma versão "de organização" desses três nesta fase.
   O papel do usuário na organização atual vem de `memberships.role` (mesmo padrão já usado em
   `src/app/(app)/settings/page.tsx:9-13`).
2. **Meta/progresso da meta adiado.** O "Resumo pessoal" da seção 5 pede meta e progresso, mas não
   existe nenhuma feature de Metas no produto (seção 48, sem fase própria hoje). Fica de fora desta
   fase — ver Não-Objetivos.
3. **Nova coluna `deals.stage_entered_at`.** Necessária para medir "parado há N dias na etapa"
   sem o ruído de `updated_at` (que muda em qualquer edição do negócio, não só ao trocar de etapa).

## Não-objetivos (fora de escopo desta fase)

- Meta e progresso de meta no "Resumo pessoal" (decisão 2 acima).
- Notificações/sino — já descartado desde a Fase 3.
- Alternar manualmente entre visão "minha" e "da organização" (o papel decide sozinho).
- Personalização de widgets (esconder, reordenar, redimensionar).
- Qualquer filtro/drill-down novo nas listas existentes (`/deals`, `/leads`) a partir da Home —
  os links "ver todos" apontam para as páginas de listagem já existentes, sem querystring nova.
- Relatórios agregados (funil, forecast, performance de vendedores) — isso é Fase 7.

## Arquitetura

Um Server Component (`src/app/(app)/page.tsx`) roda todas as queries em paralelo
(`Promise.all`) e passa os dados já brutos para funções puras que calculam o que cada widget
precisa mostrar; cada widget é um Client ou Server Component de apresentação em
`src/components/home/`, sem lógica de negócio própria. Mesmo padrão já usado em
`calendar/page.tsx`+`calendar-client.tsx` e `tasks/page.tsx`+`tasks-list-client.tsx` — nenhuma
infraestrutura nova (sem streaming/Suspense por widget, sem fetching client-side/polling).

Novos arquivos de lógica pura (testáveis sem Supabase, mesmo espírito de `src/lib/dates.ts` e
`src/lib/task-buckets.ts`):

- `src/lib/home.ts` — regra do widget "negócios que precisam de atenção" e os agregados do
  "resumo pessoal".
- `src/lib/activity-log.ts` — `describeActivity` e o tipo `ActivityLogItem`, **extraídos** de
  `src/components/timeline/timeline.tsx` (hoje uma função não-exportada só usada ali). Motivo:
  o widget "Atividade recente" da Home precisa do mesmo texto descritivo que a Timeline já usa
  para `activity_log`; duplicar o `switch` seria o mesmo bug em dois lugares no dia em que um novo
  `event_type` for adicionado. `timeline.tsx` passa a importar de `src/lib/activity-log.ts` em vez
  de definir a função localmente; o teste existente `tests/unit/timeline.test.tsx` continua válido
  sem alteração.

## Disciplina de data/fuso horário (repetida aqui porque já causou bug 3 vezes no projeto)

Dois tipos de comparação nesta fase, cada um com a técnica certa:

- **Duração decorrida entre dois instantes** (`stage_entered_at` há mais de N dias;
  `activities.occurred_at` mais recente há mais de N dias): comparação de **timestamps absolutos**
  em milissegundos (`now.getTime() - new Date(instante).getTime() > N * 86_400_000`). Não há
  ambiguidade de fuso horário aqui — é uma janela deslizante, não "que dia é hoje" — então
  `new Date(...)` é seguro e não é uma recorrência do bug de `isOverdue`.
- **Comparação de calendário** (tarefa atrasada por `due_date`; negócio perto do
  `expected_close_date`; "ganho no mês corrente" por `closed_at`; "concluída na semana corrente"
  por `completed_at`): estas SIM precisam do padrão já estabelecido —
  `getLocalDateISO`/`isBeforeLocalToday` de `src/lib/dates.ts`, comparação de strings `YYYY-MM-DD`,
  nunca `toISOString()` nem os getters UTC de `Date`. Para campos `timestamptz` (`closed_at`,
  `completed_at`), o padrão seguro é `getLocalDateISO(new Date(campo))` — o `new Date(iso)` parseia
  o instante corretamente, e os getters locais (`getFullYear`/`getMonth`/`getDate`) então dão a data
  de calendário certa no fuso da máquina que roda o código (mesma técnica de `getLocalDateISO` já
  usada em todo o projeto).

## Migration: `deals.stage_entered_at`

- `alter table deals add column stage_entered_at timestamptz not null default now();` — negócios
  existentes recebem o `now()` da migration (aproximação aceitável: não há como saber quando um
  negócio já existente entrou na etapa atual).
- `create or replace function public.move_deal_to_stage(...)`: dentro da função, ler a etapa atual
  do negócio (`src.stage_id`) antes do update; se `p_stage_id is distinct from src.stage_id`, o
  update inclui `stage_entered_at = now()`; caso contrário, `stage_entered_at` não é tocado (chamar
  a RPC passando a mesma etapa não deve resetar o contador).
- Nenhuma outra forma de mudar `stage_id` existe no código (confirmado: `move_deal_to_stage` é o
  único caminho, mesma nota já presente no arquivo da migration original).

## Os seis widgets

### 1. Minhas tarefas de hoje (sempre pessoal)

- Fonte: `tasks` onde `owner_id = eu` e `organization_id` = org atual.
- Reaproveita `bucketizeTasks` (`src/lib/task-buckets.ts`) sem nenhuma mudança na função.
- Agrupamento mostrado: **Atrasadas** = bucket `overdue`; **Hoje** = bucket `today`; **Próximas** =
  buckets `tomorrow` + `this_week` + `later` combinados, ordenados por `due_date` ascendente
  (tarefas sem `due_date` — bucket `later` sem data — vão ao final).
  Bucket `completed` não aparece neste widget.
- Cap de 5 itens exibidos por grupo (com contagem total se houver mais); link "Ver todas" para
  `/tasks`.

### 2. Negócios que precisam de atenção (por papel)

- Base: `deals` com `stage.stage_type = 'open'` (join com `pipeline_stages`); escopo de
  organização inteira para `admin`/`gestor`/`visualizador`, ou `owner_id = eu` para
  `vendedor`/`sdr`.
- Para cada negócio da base, calcular independentemente (um negócio pode acumular várias):
  - **Sem atividade recente**: nenhuma linha em `activities` com `deal_id` = este negócio E
    `occurred_at` nos últimos 7 dias (comparação de duração, ver seção acima). Um negócio sem
    nenhuma `activities` histórica também conta como "sem atividade recente".
  - **Parado na etapa**: `stage_entered_at` há mais de 10 dias (comparação de duração).
  - **Perto do fechamento previsto**: `expected_close_date` não nulo e dentro dos próximos 3 dias
    corridos, incluindo hoje (comparação de calendário via `getLocalDateISO`). Uma
    `expected_close_date` já no passado NÃO entra nesta badge (é um cenário distinto, fora de
    escopo desta fase — YAGNI; o negócio provavelmente já está pego por outra badge).
  - **Tarefa atrasada**: existe ao menos uma `tasks` com `deal_id` = este negócio, `status =
    'pending'` e `due_date` anterior a hoje (`isBeforeLocalToday`).
  - **Alto valor**: `value` não nulo e `value >= 1.5 * média(value)` dos negócios abertos
    considerados nesta mesma consulta (mesmo escopo de papel). Regra ignorada por completo
    (nenhum negócio recebe esta badge) se houver menos de 3 negócios abertos com `value` não nulo
    no escopo — evita ruído em organização nova/pequena.
- Exibição: badges com o rótulo de cada critério disparado. Ordenar por número de critérios
  disparados (desc), depois `value` (desc, nulos por último). Cap de 10 negócios exibidos; link
  "Ver todos os negócios" para `/pipeline`.
- Toda a regra de cálculo (dado já os dados brutos por negócio) é uma função pura em
  `src/lib/home.ts`, testável com fixtures sem Supabase.

### 3. Leads recentes (por papel)

- Fonte: `leads`, ordenado por `created_at desc`, limite 5.
- Escopo: organização inteira para `admin`/`gestor`/`visualizador`; `owner_id = eu` para
  `vendedor`/`sdr`.
- Exibição: nome, origem (`source`), tempo relativo desde a criação; link para `/leads/{id}`.

### 4. Agenda (sempre pessoal)

- Fonte: `calendar_events` cujo `task_id` aponta para uma tarefa com `owner_id = eu`, com
  `starts_at` entre hoje 00:00 e daqui a 2 dias 23:59 (local, mesma disciplina de
  `calendar/page.tsx`).
- Lista compacta (não reaproveita `<CalendarView>`, pesado demais para um card): horário, título,
  ícone por tipo. Link "Ver agenda completa" para `/calendar`.

### 5. Resumo pessoal (sempre pessoal, sem meta)

Quatro números, todos com `owner_id = eu`:

- **Pipeline sob responsabilidade**: soma de `value` dos negócios abertos (`stage_type = 'open'`)
  meus.
- **Negócios abertos**: contagem dos mesmos negócios acima.
- **Negócios ganhos no mês corrente**: contagem de negócios meus com `stage_type = 'won'` e
  `closed_at` cujo mês/ano local (`getLocalDateISO(new Date(closed_at)).slice(0, 7)`) é igual ao
  mês/ano local de hoje.
- **Tarefas concluídas na semana corrente**: contagem de tarefas minhas com `status = 'completed'`
  e `completed_at` cuja data local cai entre a segunda-feira desta semana e o domingo desta semana
  (inclusive), semana local começando na segunda.

### 6. Atividade recente (por papel)

- Fonte: `activity_log`, ordenado por `created_at desc`, limite 15.
- Escopo: organização inteira (sem filtro extra, RLS já restringe à org) para
  `admin`/`gestor`/`visualizador`; `payload->>'actor_id' = eu` para `vendedor`/`sdr` — todo evento
  de `activity_log` grava `actor_id` no payload (confirmado nas migrations das Fases 1 e 3), então
  este filtro não depende de nenhuma FK nova.
- Renderização via `describeActivity` (extraído para `src/lib/activity-log.ts`, ver seção
  Arquitetura). Cada item linka para a entidade via `record_type` + `record_id`: `/leads/{id}`,
  `/contacts/{id}`, `/companies/{id}` ou `/deals/{id}`. `record_type` (enum `custom_field_entity`)
  só tem esses quatro valores — eventos de tarefa (`task_created`/`task_completed`) já são
  gravados contra a entidade-pai da tarefa (lead/contato/empresa/negócio), nunca contra a tarefa
  em si, então o mesmo mapeamento de 4 rotas cobre todos os `event_type` sem caso especial.

## Testes

- `src/lib/home.ts`: testes unitários com fixtures fixas e `now` injetado (mesmo padrão de
  `bucketizeTasks`/`dates.ts`) cobrindo cada critério do widget 2 isoladamente, um negócio
  acumulando várias badges, a regra de "alto valor" desativada com menos de 3 negócios, e os
  quatro agregados do "resumo pessoal" incluindo a virada de mês/semana.
- `src/lib/activity-log.ts`: teste unitário direto de `describeActivity` para cada `event_type`
  (a cobertura hoje só existe indiretamente via `tests/unit/timeline.test.tsx`).
- Isolamento cross-org (dois usuários reais, duas organizações reais, Supabase na nuvem real):
  pelo menos um teste de integração provando que `stage_entered_at` de um negócio da organização A
  não é lido nem afetado por chamadas da organização B via `move_deal_to_stage`, e que os widgets
  de organização (2, 3, 6) nunca retornam linha de outra organização mesmo com `admin`/`gestor`.
- Teste de regra de papel: um `vendedor` autenticado só vê seus próprios negócios/leads/atividades
  nos widgets 2/3/6, mesmo quando outro membro da mesma organização tem registros.
- Build (`npm run build`) e `tsc --noEmit` limpos ao final, como em todas as fases anteriores.

## Riscos e decisões já tomadas para eliminá-los

- **Ambiguidade "que dia entrou na etapa" para negócios já existentes**: aceito que a migration
  usa `now()` como aproximação — não há dado histórico para reconstruir isso corretamente, e o
  custo de tentar (auditoria retroativa) não se justifica para um sinal de "atenção", não uma
  fonte de verdade financeira.
- **Widget "alto valor" em organização pequena**: mitigado pelo piso de 3 negócios com valor antes
  de a regra se ativar (ver widget 2).
- **`describeActivity` extraído no meio da fase**: risco de regressão no `Timeline` existente;
  mitigado por manter `tests/unit/timeline.test.tsx` passando sem alteração como critério de
  aceite da extração.
