create or replace function public.automation_remove_tag(
  p_organization_id uuid, p_automation_id uuid, p_record_type custom_field_entity, p_record_id uuid,
  p_tag_id uuid, p_root_event_id uuid, p_depth integer
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_automation_record_ownership(p_record_type, p_record_id, p_organization_id);
  if not exists (select 1 from tags where id = p_tag_id and organization_id = p_organization_id) then
    raise exception 'Tag não pertence a esta organização';
  end if;

  perform set_config(
    'automation.context', jsonb_build_object('root_event_id', p_root_event_id, 'depth', p_depth)::text, true
  );

  case p_record_type
    when 'lead' then delete from lead_tags where lead_id = p_record_id and tag_id = p_tag_id;
    when 'contact' then delete from contact_tags where contact_id = p_record_id and tag_id = p_tag_id;
    when 'company' then delete from company_tags where company_id = p_record_id and tag_id = p_tag_id;
    when 'deal' then delete from deal_tags where deal_id = p_record_id and tag_id = p_tag_id;
  end case;
end;
$$;
