-- Correção achada na revisão final da Fase 7 (branch inteira).
--
-- `deal_stage_history.stage_id` foi criado com `on delete restrict`. Como a tabela guarda TODA
-- passagem de um negócio por uma etapa e a linha nunca é removida, a etapa passou a ser
-- indeletável para sempre — mesmo depois de esvaziada. Isso quebrou, em silêncio, a exclusão de
-- etapas da Fase 2 (`deleteStageWithClient`), cujo único bloqueio até então era
-- `deals.stage_id` (também `restrict`, mas que libera quando os negócios saem da etapa). Pior: o
-- erro chega ao usuário como "Verifique se não há negócios nela" — ele verifica, não há, e a
-- exclusão continua falhando.
--
-- `cascade` é o comportamento correto e já era o previsto pela spec, que trata histórico de etapa
-- deletada como descartável ("Linhas cujo stage_id não existe mais em pipeline_stages são
-- descartadas"). Nenhum consumidor depende dessas linhas sobreviverem: funil e pipeline analytics
-- montam as etapas a partir de `pipeline_stages`, e o relatório de perdas já tem fallback
-- ("Etapa não registrada") quando o nome da etapa não resolve.
alter table deal_stage_history
  drop constraint deal_stage_history_stage_id_fkey;

alter table deal_stage_history
  add constraint deal_stage_history_stage_id_fkey
  foreign key (stage_id) references pipeline_stages(id) on delete cascade;
