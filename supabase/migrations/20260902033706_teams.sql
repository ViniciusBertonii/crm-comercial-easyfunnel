create table teams (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);
create index teams_organization_id_idx on teams (organization_id);

create table team_members (
  team_id uuid not null references teams(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index team_members_user_id_idx on team_members (user_id);

alter table teams enable row level security;
alter table team_members enable row level security;

create policy "teams_select_org" on teams
  for select using (organization_id in (select public.user_organization_ids()));
create policy "teams_insert_org" on teams
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "teams_update_org" on teams
  for update using (organization_id in (select public.user_organization_ids()));
create policy "teams_delete_org" on teams
  for delete using (organization_id in (select public.user_organization_ids()));

create policy "team_members_select_org" on team_members
  for select using (team_id in (select id from teams where organization_id in (select public.user_organization_ids())));
create policy "team_members_insert_org" on team_members
  for insert with check (team_id in (select id from teams where organization_id in (select public.user_organization_ids())));
create policy "team_members_delete_org" on team_members
  for delete using (team_id in (select id from teams where organization_id in (select public.user_organization_ids())));

-- Um team_member só pode apontar para um usuário que já é membro (memberships) da mesma
-- organização do time. Mesmo padrão de validate_activity_ownership (Fase 3).
create function public.validate_team_member_org()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  team_org_id uuid;
begin
  select organization_id into team_org_id from teams where id = new.team_id;
  if not exists (
    select 1 from memberships
    where organization_id = team_org_id and user_id = new.user_id
  ) then
    raise exception 'Usuário não é membro desta organização';
  end if;
  return new;
end;
$$;

create trigger team_members_validate_org
  before insert on team_members
  for each row execute function public.validate_team_member_org();
