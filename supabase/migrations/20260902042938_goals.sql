create table goals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  metric goal_metric not null,
  target_value numeric not null check (target_value > 0),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  scope_type text not null check (scope_type in ('organization', 'team', 'user')),
  team_id uuid references teams(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint goals_scope_shape check (
    (scope_type = 'organization' and team_id is null and user_id is null) or
    (scope_type = 'team' and team_id is not null and user_id is null) or
    (scope_type = 'user' and user_id is not null and team_id is null)
  )
);
create index goals_organization_id_idx on goals (organization_id);

alter table goals enable row level security;
create policy "goals_select_org" on goals
  for select using (organization_id in (select public.user_organization_ids()));
create policy "goals_insert_org" on goals
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "goals_update_org" on goals
  for update using (organization_id in (select public.user_organization_ids()));
create policy "goals_delete_org" on goals
  for delete using (organization_id in (select public.user_organization_ids()));

-- Só admin/gestor da org escrevem metas; valida também que team_id/user_id pertencem à org.
create function public.enforce_goal_authorship()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_role membership_role;
  row_org uuid;
begin
  row_org := coalesce(new.organization_id, old.organization_id);
  select role into actor_role from memberships
    where organization_id = row_org and user_id = auth.uid();
  if actor_role is null or actor_role not in ('admin', 'gestor') then
    raise exception 'Apenas administradores e gestores podem gerenciar metas';
  end if;

  if TG_OP <> 'DELETE' then
    if new.team_id is not null and not exists (
      select 1 from teams where id = new.team_id and organization_id = new.organization_id
    ) then
      raise exception 'Equipe não pertence a esta organização';
    end if;
    if new.user_id is not null and not exists (
      select 1 from memberships where user_id = new.user_id and organization_id = new.organization_id
    ) then
      raise exception 'Usuário não pertence a esta organização';
    end if;
  end if;

  return coalesce(new, old);
end;
$$;

create trigger goals_enforce_authorship
  before insert or update or delete on goals
  for each row execute function public.enforce_goal_authorship();
