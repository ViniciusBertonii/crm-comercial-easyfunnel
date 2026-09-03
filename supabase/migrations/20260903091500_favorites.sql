create type favorite_entity_type as enum ('report', 'pipeline');

create table favorites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  entity_type favorite_entity_type not null,
  entity_id text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, user_id, entity_type, entity_id)
);

create index favorites_user_id_idx on favorites (user_id);

alter table favorites enable row level security;

create policy "favorites_select_own" on favorites
  for select using (organization_id in (select public.user_organization_ids()) and user_id = auth.uid());
create policy "favorites_insert_own" on favorites
  for insert with check (organization_id in (select public.user_organization_ids()) and user_id = auth.uid());
create policy "favorites_delete_own" on favorites
  for delete using (organization_id in (select public.user_organization_ids()) and user_id = auth.uid());
