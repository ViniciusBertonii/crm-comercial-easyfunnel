-- supabase/migrations/20260903090000_role_visibility.sql

create type record_visibility_scope as enum ('all', 'team', 'own');

create table role_visibility_settings (
  organization_id uuid not null references organizations(id) on delete cascade,
  role membership_role not null,
  scope record_visibility_scope not null default 'all',
  primary key (organization_id, role),
  check (role <> 'admin')
);

alter table role_visibility_settings enable row level security;

create policy "role_visibility_settings_select_org" on role_visibility_settings
  for select using (organization_id in (select public.user_organization_ids()));

create policy "role_visibility_settings_insert_admin" on role_visibility_settings
  for insert with check (
    organization_id in (select organization_id from memberships where user_id = auth.uid() and role = 'admin')
  );

create policy "role_visibility_settings_update_admin" on role_visibility_settings
  for update using (
    organization_id in (select organization_id from memberships where user_id = auth.uid() and role = 'admin')
  );

create policy "role_visibility_settings_delete_admin" on role_visibility_settings
  for delete using (
    organization_id in (select organization_id from memberships where user_id = auth.uid() and role = 'admin')
  );

-- A checagem de organização (`exists (select 1 from viewer)`) vem PRIMEIRO e tudo mais é `and`-ado
-- a ela, nunca `or`-ado — nenhuma das condições de escopo abaixo pode, sozinha, tornar visível um
-- registro de uma organização da qual o usuário atual não é membro.
create function public.record_visible_to_current_user(p_organization_id uuid, p_owner_id uuid)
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
            select tm1.team_id from team_members tm1 where tm1.user_id = auth.uid()
          )
        )
      )
    );
$$;

-- deals
drop policy "deals_select_org" on deals;
create policy "deals_select_org" on deals
  for select using (public.record_visible_to_current_user(organization_id, owner_id));
drop policy "deals_update_org" on deals;
create policy "deals_update_org" on deals
  for update using (public.record_visible_to_current_user(organization_id, owner_id));
drop policy "deals_delete_org" on deals;
create policy "deals_delete_org" on deals
  for delete using (public.record_visible_to_current_user(organization_id, owner_id));

-- contacts
drop policy "contacts_select_org" on contacts;
create policy "contacts_select_org" on contacts
  for select using (public.record_visible_to_current_user(organization_id, owner_id));
drop policy "contacts_update_org" on contacts;
create policy "contacts_update_org" on contacts
  for update using (public.record_visible_to_current_user(organization_id, owner_id));
drop policy "contacts_delete_org" on contacts;
create policy "contacts_delete_org" on contacts
  for delete using (public.record_visible_to_current_user(organization_id, owner_id));

-- companies
drop policy "companies_select_org" on companies;
create policy "companies_select_org" on companies
  for select using (public.record_visible_to_current_user(organization_id, owner_id));
drop policy "companies_update_org" on companies;
create policy "companies_update_org" on companies
  for update using (public.record_visible_to_current_user(organization_id, owner_id));
drop policy "companies_delete_org" on companies;
create policy "companies_delete_org" on companies
  for delete using (public.record_visible_to_current_user(organization_id, owner_id));

-- tasks
drop policy "tasks_select_org" on tasks;
create policy "tasks_select_org" on tasks
  for select using (public.record_visible_to_current_user(organization_id, owner_id));
drop policy "tasks_update_org" on tasks;
create policy "tasks_update_org" on tasks
  for update using (public.record_visible_to_current_user(organization_id, owner_id));
drop policy "tasks_delete_org" on tasks;
create policy "tasks_delete_org" on tasks
  for delete using (public.record_visible_to_current_user(organization_id, owner_id));

-- activities
drop policy "activities_select_org" on activities;
create policy "activities_select_org" on activities
  for select using (public.record_visible_to_current_user(organization_id, owner_id));
drop policy "activities_update_org" on activities;
create policy "activities_update_org" on activities
  for update using (public.record_visible_to_current_user(organization_id, owner_id));
drop policy "activities_delete_org" on activities;
create policy "activities_delete_org" on activities
  for delete using (public.record_visible_to_current_user(organization_id, owner_id));
