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
--   Seguranca: verificado nesta task que a alavanca 2 nao afrouxa isolamento --
--   deals_select_org continua sendo aplicada pelo Postgres a qualquer leitura de
--   `deals`, inclusive dentro desta subquery, entao um vendedor com scope='own'
--   continua sem enxergar deals/historico alheio. Validado empiricamente pela
--   suite tests/integration/satellite-visibility.test.ts (e outros testes de
--   deal_stage_history/relatorios) apos aplicar esta migration.
--
-- Resultado combinado: 732.8 ms -> 119.4 ms (~6,1x), buffers 34388 -> 5172 (~6,6x).

drop policy "deal_stage_history_select_org" on deal_stage_history;

create policy "deal_stage_history_select_org" on deal_stage_history
  for select using (
    exists (
      select 1 from deals d
      where d.id = deal_stage_history.deal_id
        and d.organization_id in (select public.user_organization_ids())
    )
  );
