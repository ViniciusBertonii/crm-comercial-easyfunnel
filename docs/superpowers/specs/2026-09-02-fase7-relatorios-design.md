# Fase 7 (Relatórios) — Design

**Status:** aprovado para virar plano de implementação (spec e plano pré-aprovados pelo usuário).
**Precede:** `docs/superpowers/plans/2026-09-02-fase7-relatorios.md` (a ser criado pela skill writing-plans).
**Fonte:** PROMPT_MESTRE seções 40 (princípio de relatórios), 41 (dashboard comercial), 42 (funil de
conversão), 43 (pipeline analytics), 44 (forecast), 45 (performance de vendedores), 46 (relatório de
origens), 47 (motivos de perda), 48 (metas), 86 (probabilidade por etapa) e 38 (equipes, escopo
reduzido), com apoio das seções 39 (visibilidade por papel) e 63 (dados de demonstração).
**Execução:** subagent-driven-development (padrão do projeto desde a Fase 0), sem worktree, sem
remoto, commits direto na `master`. Atualizar a memória de status da fase a cada task concluída.

## Objetivo

Substituir a página placeholder (`src/app/(app)/reports/page.tsx`) por 7 relatórios comerciais
acionáveis — dashboard, funil de conversão, pipeline analytics, forecast, performance de vendedores,
origens e motivos de perda — mais um subsistema de **metas** (`/goals`) com progresso e ritmo. Entrega
também dois pré-requisitos de dados: **equipes** (§38, escopo reduzido a CRUD + agrupamento/filtro) e
**probabilidade por etapa** (§86), e uma tabela nova de **histórico de etapas** (`deal_stage_history`)
para viabilizar funil histórico e tempo-por-etapa.

## O nó da fase

Três decisões dominam o design:

1. **Onde a agregação roda.** Segue o padrão das Fases 1–6: nenhuma RPC de leitura nova. Cada
   relatório é uma função pura `getXReportWithClient(supabase, filtros)` em `src/server/reports/*.ts`
   que faz `SELECT` sob RLS (isolamento multi-tenant intacto), traz as linhas do período e delega a
   agregação para funções puras em `src/lib/reports/*.ts`, testáveis pela suíte Vitest existente.

2. **Histórico de etapas não existe hoje.** `deals` guarda só `stage_entered_at` da etapa atual.
   Funil histórico ("quantos negócios passaram pela etapa X no período"), tempo médio por etapa e
   evolução exigem as transições completas → tabela nova `deal_stage_history` alimentada por trigger,
   com backfill best-effort a partir de `activity_log`.

3. **Visibilidade por papel.** Mesma regra da Home: `vendedor`/`sdr` veem só os próprios números, sem
   seletor de pessoa; `admin`/`gestor`/`visualizador` veem a organização inteira, com filtros por
   vendedor / equipe / pipeline / período. O travamento é aplicado no servidor
   (`src/server/reports/filters.ts`), nunca só na UI — um `vendedor` que forje `ownerId` na
   querystring continua vendo apenas a própria linha.

## Decisões fechadas no brainstorming

1. **Equipes: escopo reduzido.** CRUD de equipes + associação de usuários + uso como
   filtro/agrupamento em relatórios + alvo de meta + opção de round-robin por equipe nas automações.
   **Sem** RLS de visibilidade "por equipe" (§39), **sem** regras de distribuição avançadas
   (região/produto), **sem** equipe como filtro nas listas operacionais — tudo isso é débito para uma
   futura fase de Permissões.

2. **Histórico de etapas: tabela nova `deal_stage_history` + trigger + backfill.** Não reconstruir em
   tempo de consulta. `stage_entered_at` em `deals` **permanece** (cache usado pela Home e pelo motor
   de automação — não mexer em código de outras fases). O backfill a partir de `activity_log` é
   documentado como aproximação: precisão total só para negócios criados a partir da Fase 7.

3. **Agregação em TypeScript em Server Components.** Sem views/RPC SQL de leitura. Toda query de
   relatório é obrigatoriamente limitada por janela de data e seleciona só as colunas usadas.

4. **Metas: intervalo de datas arbitrário.** `period_start`/`period_end` livres (cobre mensal,
   trimestral, campanha). Alvo pode ser organização, equipe ou usuário. 5 métricas fixas nesta fase.

5. **Navegação: `/reports` com abas + `/goals` separado.** `/reports` é uma rota com abas aninhadas
   (filtros na querystring, compartilháveis, sobrevivem à troca de aba). `/goals` é item próprio no
   menu lateral (rotina do gestor).

6. **Probabilidade no forecast: por etapa + override no negócio.** Nova coluna
   `pipeline_stages.probability`. Probabilidade efetiva = `deals.probability` se preenchida, senão a da
   etapa atual, senão o negócio contribui 0 para o ponderado e é sinalizado como "sem probabilidade".
   A tela `/settings/pipelines` ganha o campo de editar probabilidade por etapa (§86).

7. **Gráficos: componente `chart` do shadcn/ui (Recharts).** Instalado via CLI com `--base radix`
   (coerente com o resto), consome os tokens do design system. Wrappers finos em
   `src/components/reports/charts/`.

8. **CSV e §87 (indicadores em contexto): adiados para a Fase 8.**

## Não-objetivos (fora de escopo desta fase)

- Visibilidade de registros "por equipe" (§39) e config de visibilidade por papel (todos/equipe/próprios).
- Regras de distribuição avançadas por região/produto (§29 completa).
- Equipe como filtro nas listas de leads/negócios/contatos.
- Exportação CSV de relatórios e de listas (§38 / §1071).
- Favoritar relatórios, filtros e views (§50).
- Indicadores em contexto espalhados pelo CRM (§87) — a coluna `probability` na etapa deixa o dado
  pronto, mas a exibição fica para a Fase 8.
- Materialização/cache de agregações — recalculado a cada visita; adicionar só se o volume exigir.
- Precisão total de histórico de etapas para negócios anteriores à Fase 7 (backfill é aproximado).
- Metas com métricas fora das 5 listadas; metas com recorrência automática (cada meta é um período
  fixo — recriar manualmente para o período seguinte).
- Forecast com curva de probabilidade configurável / cenários (otimista/pessimista) — um único
  ponderado.

## Arquitetura

Segue o padrão das fases anteriores: Server Components carregam via RLS; lógica pura testável em
`src/server/*.ts` e `src/lib/*.ts`; escrita em `*.actions.ts` (`'use server'` como diretiva de
arquivo, só Server Actions), retorno `ActionResult<T>`, nunca `throw`. Nenhum endpoint novo de API
(diferente da Fase 6) — relatórios são só leitura em Server Components.

### Migration 1 — `teams` + `team_members`

```sql
create table teams (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);
create index teams_organization_id_idx on teams (organization_id);

create table team_members (
  team_id uuid not null references teams(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

alter table teams enable row level security;
alter table team_members enable row level security;

create policy "teams_select_org" on teams
  for select using (organization_id in (select public.user_organization_ids()));
create policy "teams_insert_org" on teams
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "teams_update_org" on teams
  for update using (organization_id in (select public.user_organization_ids()));
create policy "teams_delete_org" on teams
  for delete using (organization_id in (select public.user_organization_ids()));

create policy "team_members_select_org" on team_members
  for select using (team_id in (select id from teams where organization_id in (select public.user_organization_ids())));
create policy "team_members_insert_org" on team_members
  for insert with check (team_id in (select id from teams where organization_id in (select public.user_organization_ids())));
create policy "team_members_delete_org" on team_members
  for delete using (team_id in (select id from teams where organization_id in (select public.user_organization_ids())));
```

Trigger `BEFORE INSERT ON team_members`: valida que `user_id` é membro (`memberships`) da mesma
organização do `team_id` — mesmo padrão de `validate_activity_ownership`, levantando exceção com
mensagem em português. (A mensagem só aparece em log/servidor; a Server Action de adicionar membro
retorna `ActionResult` genérico.)

Escrita direta (sem RPC `SECURITY DEFINER`): ambos os lados são organization-scoped e as policies
cobrem cross-tenant. Não há `INSERT` em `organizations`/`memberships` aqui, então a regra de "toda
escrita nessas três tabelas via RPC" não se aplica.

### Migration 2 — `pipeline_stages.probability`

```sql
alter table pipeline_stages
  add column probability integer
  check (probability is null or (probability between 0 and 100));
```

Nullable, sem default no banco. `updateStageWithClient` (hoje aceita só `name`/`stage_type` — ver
memória da Fase 2) passa a aceitar `probability`, mantendo a checagem de ownership já existente. A UI
de `/settings/pipelines` sugere defaults ao **criar** etapa (`open` → 20, `won` → 100, `lost` → 0),
mas não força valores em etapas existentes.

### Migration 3 — `deal_stage_history` + trigger

```sql
create table deal_stage_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  deal_id uuid not null references deals(id) on delete cascade,
  stage_id uuid not null references pipeline_stages(id) on delete restrict,
  stage_type pipeline_stage_type not null,           -- snapshot no momento da entrada
  entered_at timestamptz not null,
  left_at timestamptz,                                -- null = etapa atual
  duration_seconds bigint generated always as (
    case when left_at is null then null
         else extract(epoch from (left_at - entered_at))::bigint end
  ) stored,
  created_at timestamptz not null default now()
);
create index deal_stage_history_deal_id_idx on deal_stage_history (deal_id, entered_at);
create index deal_stage_history_org_stage_idx on deal_stage_history (organization_id, stage_id);

alter table deal_stage_history enable row level security;
create policy "deal_stage_history_select_org" on deal_stage_history
  for select using (organization_id in (select public.user_organization_ids()));
-- sem policy de escrita: só o trigger (security definer) escreve
```

Função de trigger `manage_deal_stage_history()` (`security definer`, `search_path = public`),
`AFTER INSERT OR UPDATE OF stage_id ON deals FOR EACH ROW`:

- `TG_OP = 'INSERT'`: insere uma linha `(entered_at = new.created_at, left_at = null,
  stage_id = new.stage_id, stage_type = <tipo da etapa>)`.
- `UPDATE` com `new.stage_id is distinct from old.stage_id`: fecha a linha aberta do deal
  (`left_at = now()`) e insere a nova linha aberta (`entered_at = now()`).
- `stage_type` é lido de `pipeline_stages` no momento da inserção (snapshot — a etapa pode virar
  won/lost depois).

Roda **em paralelo** com a lógica existente que atualiza `deals.stage_entered_at` — nenhuma alteração
em `move_deal_to_stage`, `log_deal_activity` ou qualquer trigger de outra fase.

### Migration 4 — backfill de `deal_stage_history` (arquivo separado)

Migration de dados própria (mesmo padrão de `extend_entity_enums` — não misturar DDL nova com uso).
Para cada `deal` existente:

1. Coletar os eventos `stage_changed` de `activity_log` do deal (`record_type='deal'`,
   `event_type='stage_changed'`), ordenados por `created_at`. Cada evento tem
   `payload->>'old_value'` e `payload->>'new_value'` (stage IDs).
2. Se houver ≥ 1 evento: primeira linha = `(entered_at = deal.created_at,
   stage_id = <old_value do 1º evento>, left_at = <created_at do 1º evento>)`; para cada evento,
   `stage_id = new_value`, `entered_at = created_at do evento`, `left_at = created_at do próximo
   evento` (ou `null` no último).
3. Se não houver evento: uma única linha `(entered_at = deal.created_at,
   stage_id = deal.stage_id, left_at = null)`.
4. `stage_type` de cada linha = tipo atual da etapa referida (aproximação aceitável no backfill).
5. Linhas cujo `stage_id` não existe mais em `pipeline_stages` são descartadas (etapa deletada).

Documentado no corpo da migration como reconstrução aproximada.

### Migration 5 — `goal_metric` enum

```sql
create type goal_metric as enum (
  'revenue_won', 'deals_won', 'deals_created', 'meetings_held', 'activities_logged'
);
```

### Migration 6 — `goals`

```sql
create table goals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  metric goal_metric not null,
  target_value numeric not null check (target_value > 0),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  scope_type text not null check (scope_type in ('organization', 'team', 'user')),
  team_id uuid references teams(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint goals_scope_shape check (
    (scope_type = 'organization' and team_id is null and user_id is null) or
    (scope_type = 'team' and team_id is not null and user_id is null) or
    (scope_type = 'user' and user_id is not null and team_id is null)
  )
);
create index goals_organization_id_idx on goals (organization_id);

alter table goals enable row level security;
create policy "goals_select_org" on goals
  for select using (organization_id in (select public.user_organization_ids()));
create policy "goals_insert_org" on goals
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "goals_update_org" on goals
  for update using (organization_id in (select public.user_organization_ids()));
create policy "goals_delete_org" on goals
  for delete using (organization_id in (select public.user_organization_ids()));
```

Todos os papéis leem (inclusive `vendedor` — precisa ver a própria meta, a da equipe e a da org).
Restrição de escrita a `admin`/`gestor` via trigger `enforce_goal_authorship()`
(`BEFORE INSERT OR UPDATE OR DELETE`, `security definer`): levanta exceção se
`(select role from memberships where organization_id = <org> and user_id = auth.uid())` não for
`admin`/`gestor`. O mesmo trigger valida que `team_id`/`user_id`, quando presentes, pertencem à
organização. (Policy de RLS não expressa "role" de forma limpa; o trigger é a fronteira real.)

Regenerar `src/types/database.types.ts` depois de todas as migrations.

## Camada de servidor

### `src/server/teams.ts` / `teams.actions.ts`

- `listTeamsWithClient(supabase, organizationId)` → equipes + membros (join `team_members` +
  `profiles`).
- `teams.actions.ts`: `createTeam`, `renameTeam`, `deleteTeam`, `addTeamMember`, `removeTeamMember` —
  cada uma retorna `ActionResult`. Sem checagem de papel em código (a UI só expõe para admin/gestor;
  o trigger não protege isto — decisão consciente: gerenciar equipe não é sensível como criar meta, e
  qualquer membro da org poderia no máximo bagunçar agrupamento de relatório, não vazar dado). Se for
  necessário travar, é um trigger análogo ao de `goals` — registrado como possível ajuste no plano.

### `src/server/reports/filters.ts`

`resolveReportFilters(searchParams, { viewerId, role }): ReportFilters` — normaliza querystring
(`period`, `from`, `to`, `ownerId`, `teamId`, `pipelineId`) em objeto tipado. **Trava por papel:** se
`role` é `vendedor` ou `sdr`, força `ownerId = viewerId` e ignora `teamId`. Resolve presets de período
(`7d`, `30d`, `90d`, `month`, `quarter`, `custom`) em `{ start: Date, end: Date }` no fuso
`America/Sao_Paulo` (usar helpers de `src/lib/dates.ts`; `TZ` já fixado em `next.config.ts` desde a
Fase 4). Também deriva o intervalo do período anterior de mesmo tamanho (para o Δ% do dashboard).

### `src/server/reports/*.ts` — uma função pura por relatório

Cada uma: `getXReportWithClient(supabase, filters: ReportFilters)`. Só faz os `SELECT` sob RLS
(colunas mínimas, sempre com `.gte`/`.lte` na coluna de data relevante e, quando `filters.ownerId`
ou a lista expandida de `teamId`, `.in('owner_id', ...)`), e delega a agregação para `src/lib/reports/`.

| Arquivo | SELECTs | Delega para |
|---|---|---|
| `dashboard.ts` | `deals` (created_at/closed_at/value/stage_type via join stage), `activities` (occurred_at) — período atual e anterior | `lib/reports/dashboard.ts` → KPIs + Δ% + série diária de receita |
| `funnel.ts` | `deal_stage_history` (entered_at no período, join stage para ordem), opcionalmente `leads` (status/created_at) | `lib/reports/funnel.ts` → contagem por etapa, % do topo, % de perda entre etapas |
| `pipeline.ts` | `deals` abertos (value/stage/stage_entered_at), `deal_stage_history` fechadas (duration por stage) | `lib/reports/pipeline.ts` → valor/qtd/tempo médio/parados por etapa |
| `forecast.ts` | `deals` abertos + fechados no período (value/probability/expected_close_date/owner_id/stage), `pipeline_stages.probability` | `lib/reports/forecast.ts` → total, ponderado, prováveis, fechados; quebra por vendedor/equipe; série por mês de fechamento previsto |
| `sellers.ts` | `deals` (owner_id/value/stage_type/created_at/closed_at/stage_entered_at), `deal_stage_history` (ciclo), `activities` (owner_id) | `lib/reports/sellers.ts` → uma linha por vendedor com as 9 colunas do §45 |
| `sources.ts` | `leads` (source/campaign/status/created_at), `deals` (source/value/stage_type/closed_at) | `lib/reports/sources.ts` → agrupado por origem, expansível por campanha |
| `losses.ts` | `deals` perdidos (loss_reason_id/value/owner_id/stage/closed_at) + `loss_reasons` (label) | `lib/reports/losses.ts` → por motivo: qtd, valor perdido, distribuição por vendedor/etapa, série mensal |

### `src/lib/reports/*.ts` — transformações puras

Sem acesso a `supabase`. Recebem arrays de linhas + `ReportFilters`, devolvem os tipos que os
componentes consomem. Compartilham helpers em `src/lib/reports/shared.ts`:
`percentDelta(current, previous)`, `bucketByDay/Week/Month(rows, dateKey, range)`,
`effectiveProbability(deal, stageProbability)`, `conversionRate(won, total)` (guarda divisão por
zero), `averageCycleDays(dealsWithHistory)`.

### `src/server/goals.ts` / `goals.actions.ts`

- `listGoalsForViewerWithClient(supabase, { organizationId, viewerId, role })` → metas visíveis:
  todas para `admin`/`gestor`/`visualizador`; para `vendedor`/`sdr`, as de escopo `user` com
  `user_id = viewerId` + escopo `team` das equipes do viewer + escopo `organization`.
- `computeGoalProgress(supabase, goal): { current, target, pct, pace, onTrack }` — roda a agregação
  da métrica do goal no `[period_start, period_end]` aplicando o recorte do escopo (`owner_id =
  user_id` / `owner_id in (team_members do team_id)` / org inteira). `pace` = fração do período já
  decorrida × target; `onTrack = current >= pace`. Reusa os mesmos helpers de `lib/reports`.
- `goals.actions.ts`: `createGoal`, `updateGoal`, `deleteGoal` → `ActionResult`. O trigger é a
  fronteira de autorização; a action só traduz a exceção do banco em `{ ok: false, message }` genérico
  se o trigger recusar (mas a UI já esconde os botões de quem não é admin/gestor).

## UI

### `/settings/teams` (nova)

Link a partir de `/settings` (seção "Equipes", visível para `admin`/`gestor`). Lista de equipes com
contagem de membros; criar/renomear/excluir; painel de membros por equipe (adicionar da lista de
`memberships` da org, remover). Componentes em `src/components/settings/teams/`.

### `/settings/pipelines` (existente — estender)

Cada linha de etapa ganha um campo numérico "Probabilidade (%)" (0–100, vazio permitido), ao lado de
nome e tipo. Salvar chama a action de update de etapa já existente, agora com `probability`.

### `/reports` (substitui o placeholder)

`src/app/(app)/reports/layout.tsx` renderiza a **barra de filtros** (client component,
`src/components/reports/report-filters.tsx` — período com presets + date range custom; para papéis
org-wide, selects de vendedor / equipe / pipeline) que escreve na querystring, e a **navegação de
abas** (`src/components/reports/report-tabs.tsx`). Rotas:

- `/reports` → aba Dashboard (§41)
- `/reports/funnel` → Funil de conversão (§42)
- `/reports/pipeline` → Pipeline Analytics (§43)
- `/reports/forecast` → Forecast (§44)
- `/reports/sellers` → Performance de vendedores (§45)
- `/reports/sources` → Relatório de origens (§46)
- `/reports/losses` → Motivos de perda (§47)

Cada `page.tsx` é Server Component: resolve membership + role, chama `resolveReportFilters`, chama a
`getXReportWithClient`, passa para o componente de visualização (client, em
`src/components/reports/<aba>/`). Papéis `vendedor`/`sdr` não veem os selects de pessoa/equipe (a
barra de filtros recebe `role` e esconde).

Estados: vazio (período sem dados — ilustração + texto, não gráfico em branco), carregando
(`loading.tsx` com skeletons dos cards/gráficos).

### `/goals` (nova, item no menu lateral)

Adicionar a `NAV_ITEMS` em `src/components/layout/nav-items.ts` (`{ label: 'Metas', href: '/goals',
icon: Target }`, depois de "Relatórios") e como comando na command palette.

- Server Component: `listGoalsForViewerWithClient` + `computeGoalProgress` para cada meta.
- `admin`/`gestor`: grid de cards de meta (métrica, período, alvo, atual, %, barra de progresso,
  selo adiantado/atrasado, mini-série do acumulado via Recharts), botão "Nova meta" (dialog com
  métrica, alvo, período, escopo → org/equipe/usuário), editar/excluir por card.
- `vendedor`/`sdr`/`visualizador`: mesmos cards, só leitura, filtrados para o que lhes é visível.
- Componentes em `src/components/goals/`.

### Gráficos

Instalar o bloco `chart` do shadcn/ui (`npx shadcn@latest add chart`, `--base radix`). Wrappers em
`src/components/reports/charts/`: `funnel-chart.tsx`, `stacked-value-bar.tsx`, `time-series.tsx`,
`grouped-bar.tsx`. Todos consomem tokens de `globals.css` (sem cores ad-hoc — usar as variáveis de
chart do tema).

## Seed

Estender o script de demonstração (`supabase/seed*` / seed de app):

- 2 equipes: "SDR" e "Closers", com os membros demo distribuídos entre elas.
- `probability` preenchida nas etapas dos pipelines demo (crescente por posição; won 100, lost 0).
- Negócios demo com `closed_at` espalhados nos últimos ~90 dias (ganhos e perdidos), `loss_reason_id`
  variado, `expected_close_date` para os abertos, `source`/`campaign` variados. O trigger de
  `deal_stage_history` cobre os negócios movidos via `move_deal_to_stage`; a migration de backfill
  cobre os pré-existentes.
- 4 metas de exemplo: uma de organização (`revenue_won`, trimestre atual), uma por equipe
  (`deals_won`, mês atual), uma individual (`meetings_held`, mês atual), uma já vencida e batida
  (`activities_logged`) — para exercitar todos os estados de progresso.

## Testes (Vitest, contra Supabase real na nuvem)

Regra do CLAUDE.md: isolamento sempre com dois usuários reais em duas orgs reais; clientes Supabase
com `{ auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }`.

1. **Isolamento multi-tenant:** org A não lê `teams`, `team_members`, `goals`, `deal_stage_history`
   da org B — SELECT direto, não só via UI.
2. **Trigger de `team_members`:** adicionar `user_id` que não é membro da org do time → exceção.
3. **Autorização de metas:** `vendedor` chamando `createGoal` → `{ ok: false }`; `gestor` → `{ ok:
   true }`. `updateGoal`/`deleteGoal` idem. Trigger recusa `team_id` de outra org.
4. **Travamento de relatório por papel:** `getSellersReportWithClient` com `role: 'vendedor'` e
   `ownerId` de outra pessoa na querystring → resultado só com a linha do próprio viewer.
5. **`listGoalsForViewerWithClient`:** `vendedor` vê só metas user (próprias) + team (suas equipes) +
   organization; não vê meta `user` de outro vendedor.
6. **Trigger de `deal_stage_history`:** INSERT de deal cria linha inicial aberta; mudar `stage_id`
   fecha a anterior (`left_at` preenchido, `duration_seconds` calculado) e abre nova; mudar outra
   coluna que não `stage_id` não cria linha.
7. **Funções puras `src/lib/reports/*`** (sem banco, dataset fixo):
   - `funnel`: conversão entre etapas, % de perda, período sem dados (zero, sem divisão por zero).
   - `dashboard`: Δ% vs. período anterior, incluindo anterior = 0 (retorna `null`/"—", não `Infinity`).
   - `forecast`: probabilidade efetiva (deal > etapa > 0); ponderado; limiar de "provável" (≥ 50%).
   - `sellers`: ciclo médio a partir de histórico; conversão; ticket médio com denominador 0.
   - `losses`: agregação por motivo, distribuição por vendedor/etapa.
8. **`computeGoalProgress`** para cada uma das 5 métricas, período fixo, dataset controlado, nos 3
   escopos (org/equipe/usuário); `pace`/`onTrack` no meio do período.
9. **Backfill:** dado um deal com N eventos `stage_changed` em `activity_log`, a migration produz
   N+1 linhas encadeadas (uma aberta); deal sem eventos → 1 linha aberta em `created_at`.
10. **Smoke E2E (Playwright):** login → `/reports` carrega o dashboard com dados do seed → troca de
    aba mantém filtro → `/goals` mostra os cards de progresso.

## Fluxo de encerramento da fase

Após as tasks: verificação final (build + tsc + suíte) → revisão final de branch inteira (Opus,
buscando bugs de integração entre tasks, como nas Fases 5–6) → fix wave se houver achados →
re-review escopado → atualizar `project_easyfunnel_crm_roadmap` e criar
`project_fase7_relatorios_status` na memória.

## Débito registrado para a Fase 8

- §87 indicadores em contexto (valor/ponderado por etapa no pipeline, dias na etapa no card do
  negócio, % da meta no perfil do vendedor).
- Exportação CSV de relatórios e listas respeitando filtros (§38 / §1071).
- Favoritar relatórios / filtros / views (§50).
- Visibilidade de registros "por equipe" (§39) + tela de config de visibilidade por papel.
- Equipe como filtro nas listas operacionais de leads/negócios/contatos.
- Regras de distribuição avançadas (região/produto) — §29 completa.
- Trava de papel nas actions de `teams` (hoje só a UI esconde).
- Precisão total de `deal_stage_history` para negócios anteriores à Fase 7.
- Recorrência automática de metas; métricas de meta adicionais; cenários de forecast.
- Materialização/cache de agregações se o volume de dados exigir.
