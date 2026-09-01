-- Fix permissions: also revoke from authenticated role
revoke all on function public.automation_reassign(uuid, uuid, text, custom_field_entity, uuid, text, uuid, uuid[]) from authenticated;
