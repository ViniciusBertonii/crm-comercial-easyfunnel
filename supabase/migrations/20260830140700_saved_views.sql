create table saved_views (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  owner_id uuid not null references profiles(id),
  entity_type custom_field_entity not null,
  name text not null,
  filters jsonb not null default '{}',
  columns jsonb not null default '{}',
  sort jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index saved_views_owner_entity_idx on saved_views (owner_id, entity_type);

alter table saved_views enable row level security;

create policy "saved_views_select_own" on saved_views
  for select using (owner_id = auth.uid());
create policy "saved_views_insert_own" on saved_views
  for insert with check (
    owner_id = auth.uid() and organization_id in (select public.user_organization_ids())
  );
create policy "saved_views_update_own" on saved_views
  for update using (owner_id = auth.uid());
create policy "saved_views_delete_own" on saved_views
  for delete using (owner_id = auth.uid());
