create table loss_reasons (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  label text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, label)
);

create index loss_reasons_organization_id_idx on loss_reasons (organization_id);

alter table loss_reasons enable row level security;

create policy "loss_reasons_select_org" on loss_reasons
  for select using (organization_id in (select public.user_organization_ids()));
create policy "loss_reasons_insert_org" on loss_reasons
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "loss_reasons_update_org" on loss_reasons
  for update using (organization_id in (select public.user_organization_ids()));
create policy "loss_reasons_delete_org" on loss_reasons
  for delete using (organization_id in (select public.user_organization_ids()));
