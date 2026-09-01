create function public.automation_add_tag(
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
    when 'lead' then insert into lead_tags (lead_id, tag_id) values (p_record_id, p_tag_id) on conflict do nothing;
    when 'contact' then insert into contact_tags (contact_id, tag_id) values (p_record_id, p_tag_id) on conflict do nothing;
    when 'company' then insert into company_tags (company_id, tag_id) values (p_record_id, p_tag_id) on conflict do nothing;
    when 'deal' then insert into deal_tags (deal_id, tag_id) values (p_record_id, p_tag_id) on conflict do nothing;
  end case;
end;
$$;

create function public.automation_remove_tag(
  p_organization_id uuid, p_automation_id uuid, p_record_type custom_field_entity, p_record_id uuid,
  p_tag_id uuid, p_root_event_id uuid, p_depth integer
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_automation_record_ownership(p_record_type, p_record_id, p_organization_id);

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

-- Mesmo motivo das Tasks 8-10: sem RLS/auth.uid() para proteger esta RPC, restringir o EXECUTE é a
-- fronteira de segurança contra chamada direta por um cliente autenticado comum. Revoke apenas de
-- "public" não basta neste projeto: privilégios default do Supabase concedem EXECUTE em novas
-- funções também a "anon" e "authenticated" explicitamente, então essas duas precisam de revoke
-- próprio (lição das Tasks 9/10, que precisaram de migrations de correção separadas para isso).
revoke all on function public.automation_add_tag(uuid, uuid, custom_field_entity, uuid, uuid, uuid, integer) from public;
revoke all on function public.automation_add_tag(uuid, uuid, custom_field_entity, uuid, uuid, uuid, integer) from authenticated;
revoke all on function public.automation_add_tag(uuid, uuid, custom_field_entity, uuid, uuid, uuid, integer) from anon;
grant execute on function public.automation_add_tag(uuid, uuid, custom_field_entity, uuid, uuid, uuid, integer) to service_role;

revoke all on function public.automation_remove_tag(uuid, uuid, custom_field_entity, uuid, uuid, uuid, integer) from public;
revoke all on function public.automation_remove_tag(uuid, uuid, custom_field_entity, uuid, uuid, uuid, integer) from authenticated;
revoke all on function public.automation_remove_tag(uuid, uuid, custom_field_entity, uuid, uuid, uuid, integer) from anon;
grant execute on function public.automation_remove_tag(uuid, uuid, custom_field_entity, uuid, uuid, uuid, integer) to service_role;
