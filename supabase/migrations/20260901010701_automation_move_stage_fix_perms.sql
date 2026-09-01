-- Fix permissions: explicitly revoke from anon and authenticated roles
revoke execute on function public.automation_move_stage(uuid, uuid, uuid, uuid, uuid, integer, uuid) from anon;
revoke all on function public.automation_move_stage(uuid, uuid, uuid, uuid, uuid, integer, uuid) from authenticated;
