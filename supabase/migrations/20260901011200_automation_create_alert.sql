create function public.automation_create_alert(
  p_organization_id uuid, p_automation_id uuid, p_recipient_id uuid,
  p_title text, p_body text default null, p_record_type custom_field_entity default null, p_record_id uuid default null,
  p_type notification_type default 'automation_alert'
) returns notifications
language plpgsql
security definer
set search_path = public
as $$
declare
  new_notification notifications;
begin
  if not exists (
    select 1 from memberships where organization_id = p_organization_id and user_id = p_recipient_id
  ) then
    raise exception 'Destinatário não é membro desta organização';
  end if;

  if p_record_type is not null then
    perform public.assert_automation_record_ownership(p_record_type, p_record_id, p_organization_id);
  end if;

  insert into notifications (organization_id, recipient_id, type, title, body, link_record_type, link_record_id)
  values (p_organization_id, p_recipient_id, p_type, p_title, p_body, p_record_type, p_record_id)
  returning * into new_notification;

  return new_notification;
end;
$$;

revoke all on function public.automation_create_alert(uuid, uuid, uuid, text, text, custom_field_entity, uuid, notification_type) from public;
revoke all on function public.automation_create_alert(uuid, uuid, uuid, text, text, custom_field_entity, uuid, notification_type) from authenticated;
revoke all on function public.automation_create_alert(uuid, uuid, uuid, text, text, custom_field_entity, uuid, notification_type) from anon;
grant execute on function public.automation_create_alert(uuid, uuid, uuid, text, text, custom_field_entity, uuid, notification_type) to service_role;
