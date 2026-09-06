# Custo de performance das policies de visibilidade das satélites

Fase 8.4, Task 11 — mede o custo introduzido pelas policies de SELECT de
`deal_stage_history`, `notes` e `calendar_events` (Tasks 5–9 do Bloco A),
que passaram a chamar `record_visible_to_current_user(organization_id,
owner_id)` — direto ou via `exists` num registro-pai — em vez de um simples
`organization_id = ...`.

## Método de medição

`explain analyze` via MCP `execute_sql` roda como **service role**, que
ignora RLS completamente — rodar assim mediria zero, e daria falsa sensação
de segurança. Usamos, dentro da mesma transação do `explain analyze`:

```sql
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"<uuid>","role":"authenticated"}';
explain (analyze, buffers, format text)
select * from <tabela> where organization_id = '<org>';
rollback;
```

Confirmação de que isso ativa RLS de verdade: `select count(*) from
deal_stage_history` sem filtro de organização, autenticado como usuário da
Steel Fit Academias, devolveu 32 — exatamente o total da organização dele,
não o total da tabela (que tem 15.400+ linhas somando todas as
organizações). Sem o `set local role authenticated` + claims, o mesmo count
devolve o total cross-tenant.

## Discrepância com o brief: volume real da organização demo

O brief da task cita "~400 linhas em `deal_stage_history`" na Steel Fit
Academias após o backfill da Fase 7. O banco real mostra **32 linhas**, não
~400 — e `notes`/`calendar_events` têm **0 linhas** na organização demo.
Registrando isso explicitamente, como pedido: não é uma medição feita e
depois arredondada, é o número que o banco realmente tem hoje
(2026-09-06). Como consequência, a organização demo sozinha não é
suficiente para dizer algo conclusivo sobre `deal_stage_history` em volume,
e não serve para nada em `notes`/`calendar_events`.

Nenhuma organização do banco tem volume real de `notes` (máximo 2 linhas
por organização, em qualquer uma das ~250 organizações de teste
acumuladas) nem de `calendar_events` (máximo 4 linhas por organização). O
volume real de dado só existe em `deal_stage_history`, graças a uma
organização de carga ("Pipeline Volume Org", 2.200 linhas de
`deal_stage_history` ligadas a ~1.100 deals, dentro de uma tabela `deals`
global de ~9.265 linhas cross-tenant) — usada aqui como sinal adicional de
volume, além da organização demo.

## Resultados

### `deal_stage_history` (join novo: `exists` sobre `deals`)

**Steel Fit Academias, 32 linhas** (usuário admin real, `carla.mendes@steelfit.demo`):

| | plano | buffers | tempo |
|---|---|---|---|
| sem RLS (service role) | Index Scan (`deal_stage_history_org_stage_idx`) | 16 | 0,05–1,6 ms |
| com RLS (authenticated) | Index Scan + `Filter: EXISTS(SubPlan 1)` | ~1.150–1.160 | 14–24 ms |

Regressão relativa de ~10–20x, absoluta de ~13–23ms — pequena em termos
absolutos, mas já ultrapassa o limiar de ~2x do brief nesse volume.

**Pipeline Volume Org, 2.200 linhas** (usuário gestor real do org):

| | plano | buffers | tempo |
|---|---|---|---|
| sem RLS (service role) | Bitmap Heap Scan | 42 | 16,8 ms |
| com RLS (authenticated) | Index Scan + `Filter: ANY (deal_id = (hashed SubPlan 2).col1)`, com **Seq Scan completo em `deals`** (todas as ~9.265 linhas da tabela, não só as do org) dentro do subplano | ~34.300–34.400 | **802–1.255 ms** |

Regressão de ~50–75x, absoluta de ~0,8–1,25 **segundo**. O motivo: acima de
um certo número de linhas do lado externo, o planner troca a estratégia de
nested-loop (uma busca por índice em `deals` por linha) por um subplano com
hash — que precisa materializar o conjunto de "deals visíveis" varrendo a
tabela `deals` inteira, cross-tenant, chamando
`record_visible_to_current_user` uma vez por cada uma das ~9.265 linhas,
não só pelas ~1.100 relevantes ao org. Esse comportamento piora
proporcionalmente ao tamanho da tabela `deals` da plataforma inteira, não
ao tamanho da organização do usuário — é o cenário que mais importa em
produção.

### Índice de cobertura proposto pelo brief: testado e **não resolve**

O índice sugerido no brief (`deals (id, organization_id, owner_id)`) foi
testado dentro de uma transação (`create index` → `explain analyze` →
`rollback`, sem persistir nada):

```sql
begin;
create index deals_id_org_owner_idx on deals (id, organization_id, owner_id);
-- set local role authenticated; set local request.jwt.claims ...
explain (analyze, buffers, format text)
select * from deal_stage_history where organization_id = '<pipeline volume org>';
rollback;
```

Resultado: **o plano não muda** — continua escolhendo `Seq Scan on deals`
dentro do subplano hasheado (802 ms, dentro do ruído dos 1.255 ms sem o
índice). `deals` já tem `deals_pkey` e `deals_organization_id_idx`; o
gargalo não é falta de índice, é que o filtro do subplano é uma chamada de
função (`record_visible_to_current_user`), que o planner não consegue
empurrar para dentro de um índice — o índice de cobertura só evitaria
acesso a heap em um index-only scan, e o custo dominante aqui é CPU
(a função faz até 4 subconsultas internas: `memberships`,
`role_visibility_settings`, `team_members` x2, `teams`), não I/O de
página.

Como teste diagnóstico adicional (não uma correção candidata — não deve
virar migration), subir o `cost` da função
(`alter function record_visible_to_current_user cost 5000`) faz o planner
voltar à estratégia de nested-loop em vez do hash-subplan cross-tenant,
reduzindo de ~1.255 ms para ~512 ms — ainda lento, porque o custo
dominante continua sendo a função chamada por linha, só que agora limitada
às ~2.200 linhas do lado externo em vez das ~9.265 de `deals` inteira. Isso
confirma o diagnóstico: o problema é o custo por chamada da função de
visibilidade, não ausência de índice.

### `calendar_events` (sem join, função direto no `owner_id` próprio)

Único org real disponível com alguma linha: 4 linhas (organização de teste
`cal-a-...`, usuário admin real do org — não há organização com mais que 4
linhas de `calendar_events` em todo o banco).

| | plano | buffers | tempo |
|---|---|---|---|
| sem RLS | Index Scan (`calendar_events_organization_id_idx`) | 3 | 2,4 ms |
| com RLS | Index Scan + `Filter: record_visible_to_current_user(...)` | 895 | 7,2 ms |

Regressão relativa de ~3x, absoluta de ~5ms, **sem mudança de forma de
plano** (continua Index Scan em ambos os casos) — nenhum sinal do
comportamento catastrófico visto em `deal_stage_history`, consistente com
o que o brief previu: sem join a outra tabela, o risco de o planner trocar
para um hash-subplan cross-tenant não existe aqui, porque não há segunda
tabela para materializar.

### `notes` (`case` de 4 ramos, cada um com seu `exists`)

Nenhuma organização do banco tem mais que 2 linhas de `notes` — não há
volume real disponível para testar o comportamento em escala. Medição
possível só em pequena escala (organização de teste com 2 notas do tipo
`contact`, 41 outras linhas de outras orgs descartadas pelo filtro):

| | plano | buffers | tempo |
|---|---|---|---|
| sem RLS | Seq Scan em `notes` (tabela não tem índice em `organization_id`) | 1 | 0,16 ms |
| com RLS | Seq Scan + `Filter` com `CASE` de 4 `EXISTS`, cada `exists` resolvido por Index Scan na tabela correspondente (nested-loop, sem hash-subplan nesta escala) | 898 | 13,2 ms |

Regressão relativa grande (~85x) mas absoluta desprezível (~13ms), e sem
mudança de forma de plano. **Não dá para descartar** que `notes` sofra do
mesmo problema de `deal_stage_history` em volume real (o shape da policy é
idêntico — `exists` correlacionado a uma tabela-pai que também tem RLS —
e o mesmo mecanismo de troca de estratégia do planner se aplicaria), mas
isso é inferência por semelhança estrutural, não uma medição. Nota à
parte, fora do escopo desta task: `notes` não tem índice em
`organization_id` — mesmo sem RLS, a consulta-base já faz seq scan.

## Veredito e decisão

- **`calendar_events`**: sem regressão material observável em nenhuma
  escala testada. Nenhuma ação necessária.
- **`deal_stage_history`**: regressão real e material, confirmada em duas
  escalas (10–20x em 32 linhas, 50–75x / até 1,25s em 2.200 linhas). O
  índice de cobertura do brief (`deals (id, organization_id, owner_id)`)
  foi testado e **não resolve** — o gargalo é custo de CPU por chamada de
  `record_visible_to_current_user`, não falta de índice. **Não foi criada
  a migration do brief**: criá-la seria registrar uma correção que a
  própria medição mostrou não funcionar. A saída aqui não é desfazer a
  policy nem fingir que um índice resolve — é registrar o achado real e
  abrir um follow-up fora do escopo da Task 11 (otimizar/reescrever a
  policy ou a função de visibilidade, ex.: adicionar
  `d.organization_id = deal_stage_history.organization_id` ao `exists` para
  limitar o escopo do subplano à organização, ou reduzir o custo por
  chamada de `record_visible_to_current_user`).
- **`notes`**: mesma forma de policy que `deal_stage_history`
  (`exists` correlacionado com RLS na tabela-pai), então o mesmo risco é
  estruturalmente plausível, mas **não há volume real no banco para medir
  isso** — nenhuma organização passa de 2 notas. Registrado como risco
  não verificado, não como regressão confirmada. Não criar índice
  especulativo para uma tabela sem dado para testar.

## Atualização (Task 11b): correção aplicada e medida

A Task 11b (inserida fora do plano, logo após esta medição) corrigiu a
regressão de `deal_stage_history` descrita acima. Resumo — detalhe completo
na migration `supabase/migrations/20260906140000_satellite_visibility_perf.sql`.

**Confirmação de RLS ativa antes de medir** (mesmo método desta nota):
`select count(*) from deal_stage_history` como service role devolveu
17.396; sob `set local role authenticated` + claims do gestor da "Pipeline
Volume Org", devolveu 2.200 — exatamente o total daquela organização, não
o da plataforma.

**Baseline remedido** (organização "Pipeline Volume Org",
`68078bee-ee85-498d-aaba-43d7053d1da9`, 2.200 linhas): 732,8 ms, buffers
34.388 — confirma os números desta nota (802–1.255 ms medidos antes eram
outra rodada da mesma org; a ordem de grandeza bate).

Duas alavancas testadas em transação revertida, isoladas e depois juntas:

| | plano | buffers | tempo |
|---|---|---|---|
| baseline (policy da Task 9) | Seq Scan completo em `deals`, função avaliada 2x/linha | 34.388 | 732,8 ms |
| + alavanca 1 (`d.organization_id in (select user_organization_ids())`) | Nested Loop + Index Scan em `deals_organization_id_idx`, função ainda 2x/linha | 9.594 | 234,0 ms |
| + alavanca 2 (remove a chamada explícita a `record_visible_to_current_user`) | mesmo Nested Loop, função 1x/linha | 5.172–5.212 | 115,7–119,4 ms |

Resultado combinado: **732,8 ms → ~116 ms (~6,3x), buffers 34.388 → ~5.200
(~6,6x)**.

**Correção do follow-up sugerido nesta nota:** o veredito acima, escrito
antes da Task 11b, sugere como follow-up "adicionar `d.organization_id =
deal_stage_history.organization_id` ao `exists`". Essa alavanca foi
**testada nesta task e é inerte** — é referência à linha externa, igual a
`deal_id`, então o planner só a incorpora como segunda coluna do mesmo
hash-subplan cross-tenant (753 ms, `Seq Scan` intacto). A correção real é a
alavanca 1 acima (predicado constante avaliado uma vez por statement via
`user_organization_ids()`), não uma segunda condição correlacionada.

**Alavanca 2 e isolamento:** removida a chamada explícita a
`record_visible_to_current_user` de dentro do `exists`, a visibilidade
continua garantida porque `deals_select_org` já aplica exatamente esse
predicado a qualquer leitura de `deals`, inclusive dentro desta subquery —
o Postgres não deixa de aplicar RLS a uma tabela só porque ela é lida numa
subconsulta de outra policy. Validado empiricamente, não só por inferência:
`tests/integration/satellite-visibility.test.ts` (mais
`deal-stage-history.test.ts`, `reports-funnel.test.ts`,
`reports-pipeline.test.ts`, `reports-losses.test.ts`,
`deal-stage-history-backfill.test.ts`) — 13 testes, todos verdes — passaram
com a policy final aplicada, incluindo o cenário de vendedor com
`scope='own'` não enxergando histórico de negócio alheio.

**`notes`, reavaliada pela mesma lente:** a policy de `notes` tem a mesma
forma estrutural que a de `deal_stage_history` tinha antes da correção —
`case` de 4 ramos, cada um um `exists` correlacionado contra uma
tabela-pai também protegida por RLS (`leads`, `contacts`, `companies`,
`deals`), sem predicado de organização constante em nenhum ramo. Isso
significa que, em volume, cada ramo está sujeito ao mesmo risco de o
planner trocar nested-loop por hash-subplan e materializar a tabela-pai
inteira cross-tenant. A alavanca 1 (`<tabela>.organization_id in (select
user_organization_ids())`) seria aplicável a cada um dos 4 ramos — cada
tabela-pai (`leads`, `contacts`, `companies`, `deals`) já tem coluna e
índice de `organization_id`. **Não foi aplicada aqui**: nenhuma organização
do banco passa de 2 linhas em `notes`, então não há como medir o efeito
real, e criar uma correção especulativa sem medição contraria o método
desta task. Fica registrado como candidato de follow-up para quando houver
volume real ou dado sintético de carga em `notes`.

## O que faltaria para uma medição conclusiva

- Volume real de `notes` e `calendar_events` em uma única organização (a
  demo tem 0 em ambas; nenhuma organização de teste no banco passa de
  2/4 linhas respectivamente) — sem isso, qualquer número para essas
  tabelas é ruído de milissegundos, não sinal.
  - `pg_stat_statements` habilitado, para medir custo agregado real em
  produção ao longo do tempo, em vez de uma amostra de `explain analyze`.
  - Se o follow-up de `deal_stage_history` for endereçado, medir de novo
  com o mesmo método (dentro de transação, `set local role authenticated`
  + claims) para confirmar que a mudança de fato altera o plano e não só
  desloca o custo.
