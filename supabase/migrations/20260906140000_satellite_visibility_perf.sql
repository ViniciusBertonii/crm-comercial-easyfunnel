-- Task 11b (Fase 8.4): corrige regressao de performance introduzida pela Task 9
-- na policy de SELECT de deal_stage_history.
--
-- Baseline medido sob RLS real (set local role authenticated + claims), organizacao
-- "Pipeline Volume Org" (68078bee-ee85-498d-aaba-43d7053d1da9), 2.200 linhas:
--   732.8 ms, buffers shared hit=34388, plano com Seq Scan completo em `deals`
--   (~9.265 linhas cross-tenant) dentro de um hash SubPlan, com
--   record_visible_to_current_user() avaliada DUAS vezes por linha (uma pela policy
--   desta satelite, outra por deals_select_org aplicada automaticamente sobre `deals`
--   dentro da subquery).
--
-- Duas correcoes ja testadas e descartadas por evidencia (nao repetir):
--   1. Indice de cobertura `deals (id, organization_id, owner_id)`: testado com
--      analyze; o planner o ignora porque o filtro eh uma chamada de funcao, nao
--      empurravel para indice. Plano e tempo identicos ao baseline.
--   2. `and d.organization_id = deal_stage_history.organization_id`: inerte. E
--      referencia a linha externa, igual a `deal_id`, entao o planner so a incorpora
--      como segunda coluna do mesmo hash-subplan. ~753 ms, Seq Scan intacto.
--
-- Correcao aplicada (duas alavancas, ambas medidas nesta task):
--   Alavanca 1 -- limitar o subplan a organizacao com um predicado constante
--   (`d.organization_id in (select public.user_organization_ids())`).
--   user_organization_ids() e avaliada uma vez por statement, nao por linha, entao o
--   planner passa a usar Index Scan em deals_organization_id_idx em vez de Seq Scan.
--   Medido isoladamente: 732.8 ms -> 234.0 ms, buffers 34388 -> 9594.
--
--   Alavanca 2 -- eliminar a chamada explicita a
--   record_visible_to_current_user(d.organization_id, d.owner_id) dentro do exists.
--   E redundante: deals_select_org ja aplica esse mesmo predicado quando `deals` e
--   lida na subquery (por isso o Filter do baseline mostrava a funcao chamada DUAS
--   vezes). Medido junto com a alavanca 1: 234.0 ms -> 119.4 ms, buffers 9594 -> 5172
--   (Filter passa a ter uma unica chamada da funcao).
--   Seguranca: a alavanca 2 nao afrouxa isolamento porque deals_select_org continua
--   sendo aplicada pelo Postgres a qualquer leitura de `deals`, inclusive dentro desta
--   subquery -- entao um vendedor com scope='own' continua sem enxergar deals/historico
--   alheio. Essa conclusao foi validada por inspecao do plano de execucao (deals_select_org
--   injetada no subplano) e por inferencia estrutural, NAO por um teste automatizado
--   dedicado a esse cenario -- a suite satellite-visibility.test.ts nao cobria
--   deal_stage_history na revisao original desta migration, e os testes existentes de
--   deal_stage_history so cobriam isolamento cross-org, nao scope='own' intra-org. O teste
--   que fecha essa lacuna foi adicionado em tests/integration/satellite-visibility.test.ts
--   ("deal_stage_history com scope=own: vendedor le o proprio historico, nao o do colega").
--
--   ATENCAO -- ACOPLAMENTO IMPLICITO E LOAD-BEARING: apos a alavanca 2, a visibilidade por
--   papel (role_visibility_settings) de deal_stage_history depende INTEIRAMENTE de
--   deals_select_org continuar aplicando record_visible_to_current_user. Se essa policy for
--   "otimizada" no futuro trocando o predicado de visibilidade por so organization_id (a
--   mesma alavanca 1 documentada aqui, aplicada a deals em vez de a deal_stage_history),
--   deal_stage_history perde a visibilidade por papel em silencio, com a suite existente
--   ainda verde -- so o teste de scope='own' citado acima pegaria isso. Qualquer mudanca em
--   deals_select_org precisa revisar esta policy tambem.
--
-- Resultado combinado: 732.8 ms -> ~116 ms (~6,3x), buffers 34388 -> ~5.200 (~6,6x). Debito
-- residual: o custo continua linear no tamanho da organizacao (a funcao de visibilidade e
-- chamada uma vez por deal do chamador) -- ver docs/superpowers/notes/2026-09-06-visibility-performance.md.

drop policy "deal_stage_history_select_org" on deal_stage_history;

create policy "deal_stage_history_select_org" on deal_stage_history
  for select using (
    exists (
      select 1 from deals d
      where d.id = deal_stage_history.deal_id
        and d.organization_id in (select public.user_organization_ids())
    )
  );

-- Achado 5 (fix round 1, fora do escopo original de performance): backfill_deal_stage_history
-- eh SECURITY DEFINER, escreve cross-tenant em deal_stage_history, e tinha EXECUTE concedido a
-- anon (herdado de public no momento da criacao em 20260902042635) -- exposta a requisicoes nao
-- autenticadas. Nao vaza leitura (retorna void), mas eh a mesma classe de erro corrigida na
-- Fase 6 para automation_reassign. service_role mantem EXECUTE (eh quem chama a funcao).
revoke execute on function public.backfill_deal_stage_history(uuid) from anon;
revoke execute on function public.backfill_deal_stage_history(uuid) from public;
