create function public.automation_create_deal(
  p_organization_id uuid, p_automation_id uuid, p_lead_id uuid,
  p_title text, p_pipeline_id uuid, p_stage_id uuid, p_root_event_id uuid, p_depth integer
) returns deals
language plpgsql
security definer
set search_path = public
as $$
declare
  lead_row leads;
  new_deal deals;
begin
  perform public.assert_automation_record_ownership('lead', p_lead_id, p_organization_id);
  select * into lead_row from leads where id = p_lead_id;

  if lead_row.converted_contact_id is null then
    raise exception 'Lead ainda não foi convertido em contato — não é possível criar o negócio';
  end if;

  if not exists (select 1 from pipelines where id = p_pipeline_id and organization_id = p_organization_id) then
    raise exception 'Pipeline não pertence a esta organização';
  end if;
  if not exists (select 1 from pipeline_stages where id = p_stage_id and pipeline_id = p_pipeline_id) then
    raise exception 'Etapa não pertence ao pipeline informado';
  end if;

  perform set_config(
    'automation.context', jsonb_build_object('root_event_id', p_root_event_id, 'depth', p_depth)::text, true
  );

  insert into deals (organization_id, title, pipeline_id, stage_id, contact_id, owner_id)
  values (p_organization_id, p_title, p_pipeline_id, p_stage_id, lead_row.converted_contact_id, lead_row.owner_id)
  returning * into new_deal;

  return new_deal;
end;
$$;

revoke all on function public.automation_create_deal(uuid, uuid, uuid, text, uuid, uuid, uuid, integer) from public;
revoke all on function public.automation_create_deal(uuid, uuid, uuid, text, uuid, uuid, uuid, integer) from authenticated;
revoke all on function public.automation_create_deal(uuid, uuid, uuid, text, uuid, uuid, uuid, integer) from anon;
grant execute on function public.automation_create_deal(uuid, uuid, uuid, text, uuid, uuid, uuid, integer) to service_role;
