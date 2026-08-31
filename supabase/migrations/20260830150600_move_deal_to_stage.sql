-- supabase/migrations/20260830150600_move_deal_to_stage.sql
--
-- move_deal_to_stage é o ÚNICO caminho permitido para mudar a etapa de um negócio (o kanban das
-- próximas tasks chama só esta RPC, nunca um update direto de stage_id). Ela decide se motivo de
-- perda é obrigatório (etapa "lost") e grava closed_at.
--
-- `for update` no select do negócio: mesmo padrão de lock de convert_lead_to_contact (Fase 1),
-- para evitar corrida em duplo clique/duas abas movendo o mesmo negócio simultaneamente.
--
-- Validar p_stage_id contra o pipeline_id do negócio (não contra a organização diretamente)
-- automaticamente também rejeita etapas de outra organização, já que pipelines de organizações
-- diferentes nunca compartilham id.
create function public.move_deal_to_stage(p_deal_id uuid, p_stage_id uuid, p_loss_reason_id uuid default null)
returns deals
language plpgsql
security definer
set search_path = public
as $$
declare
  src deals;
  target_stage pipeline_stages;
  is_member boolean;
  updated_deal deals;
begin
  select * into src from deals where id = p_deal_id for update;

  if not found then
    raise exception 'Negócio não encontrado';
  end if;

  select exists(
    select 1 from memberships where organization_id = src.organization_id and user_id = auth.uid()
  ) into is_member;

  if not is_member then
    raise exception 'Você não tem acesso a este negócio';
  end if;

  select * into target_stage from pipeline_stages where id = p_stage_id and pipeline_id = src.pipeline_id;

  if not found then
    raise exception 'Etapa não pertence ao pipeline deste negócio';
  end if;

  if target_stage.stage_type = 'lost' and p_loss_reason_id is null then
    raise exception 'Informe o motivo da perda';
  end if;

  if p_loss_reason_id is not null and not exists (
    select 1 from loss_reasons where id = p_loss_reason_id and organization_id = src.organization_id
  ) then
    raise exception 'Motivo de perda não pertence a esta organização';
  end if;

  update deals set
    stage_id = p_stage_id,
    loss_reason_id = case when target_stage.stage_type = 'lost' then p_loss_reason_id else null end,
    closed_at = case when target_stage.stage_type in ('won', 'lost') then now() else null end,
    updated_at = now()
  where id = p_deal_id
  returning * into updated_deal;

  return updated_deal;
end;
$$;

revoke all on function public.move_deal_to_stage(uuid, uuid, uuid) from public;
revoke execute on function public.move_deal_to_stage(uuid, uuid, uuid) from anon;
grant execute on function public.move_deal_to_stage(uuid, uuid, uuid) to authenticated;
