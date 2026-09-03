-- supabase/migrations/20260903093000_role_visibility_team_scope_org_fix.sql
--
-- Fix (Important finding, Task 1 review): `team_members` só tem (team_id, user_id) — sem
-- organization_id, que mora em `teams`. A subquery original de scope='team' checava apenas
-- "compartilha ALGUM time comigo", sem restringir esse time à organização em avaliação
-- (p_organization_id). Resultado: um usuário membro de duas organizações A e B, com time
-- compartilhado só na organização B, ganhava visibilidade de registros na organização A
-- baseado numa estrutura de time que pertence à organização B. Corrigido restringindo
-- tm1.team_id aos times de p_organization_id antes de expandir para tm2.

create or replace function public.record_visible_to_current_user(p_organization_id uuid, p_owner_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with viewer as (
    select role from memberships
    where organization_id = p_organization_id and user_id = auth.uid()
  ), viewer_scope as (
    select coalesce(
      (select rvs.scope from role_visibility_settings rvs, viewer
       where rvs.organization_id = p_organization_id and rvs.role = viewer.role),
      'all'
    ) as scope
  )
  select exists (select 1 from viewer)
    and (
      (select role from viewer) = 'admin'
      or (select scope from viewer_scope) = 'all'
      or p_owner_id is null
      or p_owner_id = auth.uid()
      or (
        (select scope from viewer_scope) = 'team'
        and p_owner_id in (
          select tm2.user_id from team_members tm2
          where tm2.team_id in (
            select tm1.team_id from team_members tm1
            where tm1.user_id = auth.uid()
              and tm1.team_id in (select t.id from teams t where t.organization_id = p_organization_id)
          )
        )
      )
    );
$$;
