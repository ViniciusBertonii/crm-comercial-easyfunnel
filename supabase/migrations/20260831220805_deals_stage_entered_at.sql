alter table deals add column stage_entered_at timestamptz not null default now();

create or replace function public.move_deal_to_stage(p_deal_id uuid, p_stage_id uuid, p_loss_reason_id uuid default null)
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
    stage_entered_at = case when p_stage_id is distinct from src.stage_id then now() else stage_entered_at end,
    loss_reason_id = case when target_stage.stage_type = 'lost' then p_loss_reason_id else null end,
    closed_at = case when target_stage.stage_type in ('won', 'lost') then now() else null end,
    updated_at = now()
  where id = p_deal_id
  returning * into updated_deal;

  return updated_deal;
end;
$$;
