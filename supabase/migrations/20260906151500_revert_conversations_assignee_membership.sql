-- Reverte 20260906150000_conversations_assignee_membership.sql.
--
-- A ausência de validação de posse em conversations.assignee_id é débito ACEITO no fechamento
-- da Fase 5 (registrado em bullet separado do débito "2 casos de teste não escritos" que esta
-- task de fato cobre). Aplicar essa validação só a `conversations` também criaria uma
-- inconsistência de schema: validate_deal_ownership/validate_task_ownership/
-- validate_activity_ownership já não validam owner_id (só a coerência de organização das FKs
-- relacionadas) — escrever owner_id de outra organização em leads/deals/contacts é aceito hoje,
-- sem validação alguma. Tornar conversations a única tabela com essa regra endureceria uma
-- tabela mais que suas irmãs, criando falsa sensação de proteção em vez de resolver o problema
-- de fato (que é uniforme no projeto). Mudança de schema em produção merece decisão deliberada
-- e não deve ser efeito colateral de uma leitura equivocada da spec da Fase 5 — ver
-- task-18-report.md.
drop trigger if exists conversations_validate_assignee_membership on conversations;
drop function if exists public.validate_conversation_assignee_membership();
