-- supabase/migrations/20260831120000_prevent_loss_reason_delete_with_deals.sql
--
-- Achado 2 da revisão final da Fase 2: `deals.loss_reason_id` tem `on delete set null` sem
-- guarda nenhuma — excluir um motivo de perda apagava silenciosamente a atribuição de negócios
-- já fechados como perdidos. Mesmo padrão de `prevent_pipeline_delete_with_deals`
-- (20260830150400_pipeline_stage_type.sql): bloqueia a exclusão com mensagem clara em vez de
-- deixar o FK zerar a coluna sem avisar ninguém.
create function public.prevent_loss_reason_delete_with_deals()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from deals where loss_reason_id = old.id) then
    raise exception 'Não é possível excluir um motivo de perda vinculado a negócios';
  end if;
  return old;
end;
$$;

create trigger loss_reasons_prevent_delete_with_deals
  before delete on loss_reasons
  for each row execute function public.prevent_loss_reason_delete_with_deals();
