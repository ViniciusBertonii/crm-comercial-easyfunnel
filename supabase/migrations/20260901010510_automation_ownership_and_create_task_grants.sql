-- Fix Critical security issue: restrict automation RPCs to service_role only (not public/authenticated)
-- These functions are SECURITY DEFINER and do not check auth.uid()/membership, only ownership.
-- Direct exposure via PostgREST to authenticated users allows cross-tenant write bypass.

revoke all on function public.assert_automation_record_ownership(custom_field_entity, uuid, uuid) from public;
revoke execute on function public.assert_automation_record_ownership(custom_field_entity, uuid, uuid) from anon;
revoke execute on function public.assert_automation_record_ownership(custom_field_entity, uuid, uuid) from authenticated;
grant execute on function public.assert_automation_record_ownership(custom_field_entity, uuid, uuid) to service_role;

revoke all on function public.automation_create_task(uuid, uuid, custom_field_entity, uuid, text, task_type, integer, uuid) from public;
revoke execute on function public.automation_create_task(uuid, uuid, custom_field_entity, uuid, text, task_type, integer, uuid) from anon;
revoke execute on function public.automation_create_task(uuid, uuid, custom_field_entity, uuid, text, task_type, integer, uuid) from authenticated;
grant execute on function public.automation_create_task(uuid, uuid, custom_field_entity, uuid, text, task_type, integer, uuid) to service_role;
