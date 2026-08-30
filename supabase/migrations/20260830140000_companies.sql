create table companies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  domain text,
  segment text,
  size text,
  phone text,
  address text,
  city text,
  state text,
  country text,
  owner_id uuid references profiles(id),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index companies_organization_id_idx on companies (organization_id);

alter table companies enable row level security;

create policy "companies_select_org" on companies
  for select using (organization_id in (select public.user_organization_ids()));

create policy "companies_insert_org" on companies
  for insert with check (organization_id in (select public.user_organization_ids()));

create policy "companies_update_org" on companies
  for update using (organization_id in (select public.user_organization_ids()));

create policy "companies_delete_org" on companies
  for delete using (organization_id in (select public.user_organization_ids()));
