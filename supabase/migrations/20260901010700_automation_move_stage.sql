create function public.automation_move_stage(
  p_organization_id uuid, p_automation_id uuid, p_deal_id uuid,
  p_stage_id uuid, p_root_event_id uuid, p_depth integer, p_loss_reason_id uuid default null
) returns deals
language plpgsql
security definer
set search_path = public
as $$
declare
  src deals;
  target_stage pipeline_stages;
  updated_deal deals;
begin
  perform public.assert_automation_record_ownership('deal', p_deal_id, p_organization_id);
  select * into src from deals where id = p_deal_id;

  select * into target_stage from pipeline_stages where id = p_stage_id and pipeline_id = src.pipeline_id;
  if not found then
    raise exception 'Etapa não pertence ao pipeline deste negócio';
  end if;

  if target_stage.stage_type = 'lost' and p_loss_reason_id is null then
    raise exception 'Mover para uma etapa de perda exige um motivo de perda configurado nesta ação';
  end if;
  if p_loss_reason_id is not null and not exists (
    select 1 from loss_reasons where id = p_loss_reason_id and organization_id = p_organization_id
  ) then
    raise exception 'Motivo de perda não pertence a esta organização';
  end if;

  -- Variável de sessão escopada a esta transação (is_local = true): a trigger de enfileiramento
  -- (Task 7), disparada pela AFTER UPDATE de log_deal_activity mais abaixo, lê isso pra propagar a
  -- cascata em vez de abrir uma árvore nova. log_deal_activity não muda — continua gravando
  -- activity_log exatamente como grava para uma mudança feita por um usuário.
  perform set_config(
    'automation.context',
    jsonb_build_object('root_event_id', p_root_event_id, 'depth', p_depth)::text,
    true
  );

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

revoke all on function public.automation_move_stage(uuid, uuid, uuid, uuid, uuid, integer, uuid) from public;
grant execute on function public.automation_move_stage(uuid, uuid, uuid, uuid, uuid, integer, uuid) to service_role;
