-- supabase/migrations/20260831120300_fix_terminal_stage_delete_cascade.sql
--
-- Correção descoberta ao rodar a suíte após 20260831120100_prevent_delete_terminal_stage.sql:
-- pipeline_stages.pipeline_id é `on delete cascade`, então excluir um pipeline SEM negócios
-- vinculados (permitido por `prevent_pipeline_delete_with_deals`) cascade-deleta suas etapas —
-- incluindo as won/lost — e o trigger anterior bloqueava isso incondicionalmente, quebrando a
-- exclusão legítima de um pipeline inteiro.
--
-- A intenção do Achado 3 é bloquear só a exclusão AVULSA de uma etapa de fechamento (pela tela de
-- configurações ou por uma chamada direta que apague só a etapa, deixando o pipeline órfão sem
-- forma de fechar negócios) — não o cascade de apagar o pipeline junto. Distinguimos os dois
-- casos checando se o pipeline pai ainda existe: numa exclusão avulsa ele ainda existe; no
-- cascade de `delete from pipelines`, a linha do pipeline já foi removida antes do RI trigger
-- disparar a exclusão cascata das etapas, então o `exists` abaixo já não a encontra.
create or replace function public.prevent_delete_terminal_stage()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.stage_type in ('won', 'lost') and exists (select 1 from pipelines where id = old.pipeline_id) then
    raise exception 'Não é possível excluir a etapa de fechamento do pipeline';
  end if;
  return old;
end;
$$;
