-- Correção de segurança: automation_reassign estava com EXECUTE liberado para o papel anon
-- (chave pública, sem autenticação) desde a Task 9 — a migration de correção anterior
-- (20260901010601) só revogou de `authenticated`, esquecendo `anon`. Achado durante o scan
-- pré-dispatch da Task 18 desta fase, ao comparar pg_proc.proacl de todas as 8 RPCs de ação.
revoke execute on function public.automation_reassign(uuid, uuid, text, custom_field_entity, uuid, text, uuid, uuid[]) from anon;
