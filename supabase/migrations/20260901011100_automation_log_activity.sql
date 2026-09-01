create function public.automation_log_activity(
  p_organization_id uuid, p_automation_id uuid, p_record_type custom_field_entity, p_record_id uuid,
  p_activity_type activity_type, p_result text default null, p_observations text default null
) returns activities
language plpgsql
security definer
set search_path = public
as $$
declare
  new_activity activities;
begin
  perform public.assert_automation_record_ownership(p_record_type, p_record_id, p_organization_id);

  insert into activities (organization_id, type, occurred_at, lead_id, contact_id, company_id, deal_id, result, observations)
  values (
    p_organization_id, p_activity_type, now(),
    case when p_record_type = 'lead' then p_record_id end,
    case when p_record_type = 'contact' then p_record_id end,
    case when p_record_type = 'company' then p_record_id end,
    case when p_record_type = 'deal' then p_record_id end,
    p_result, p_observations
  )
  returning * into new_activity;

  return new_activity;
end;
$$;

revoke all on function public.automation_log_activity(uuid, uuid, custom_field_entity, uuid, activity_type, text, text) from public;
revoke all on function public.automation_log_activity(uuid, uuid, custom_field_entity, uuid, activity_type, text, text) from authenticated;
revoke all on function public.automation_log_activity(uuid, uuid, custom_field_entity, uuid, activity_type, text, text) from anon;
grant execute on function public.automation_log_activity(uuid, uuid, custom_field_entity, uuid, activity_type, text, text) to service_role;
