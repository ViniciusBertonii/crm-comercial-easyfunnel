-- supabase/migrations/20260830140100_leads.sql
create type lead_status as enum ('novo', 'contatado', 'qualificado', 'convertido', 'descartado');
create type lead_temperature as enum ('frio', 'morno', 'quente');

create table leads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  company_id uuid references companies(id) on delete set null,
  position text,
  city text,
  state text,
  country text,
  source text,
  campaign text,
  owner_id uuid references profiles(id),
  status lead_status not null default 'novo',
  temperature lead_temperature not null default 'morno',
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  converted_at timestamptz,
  converted_contact_id uuid
);

create index leads_organization_id_idx on leads (organization_id);
create index leads_company_id_idx on leads (company_id);

alter table leads enable row level security;

create policy "leads_select_org" on leads
  for select using (organization_id in (select public.user_organization_ids()));

create policy "leads_insert_org" on leads
  for insert with check (organization_id in (select public.user_organization_ids()));

create policy "leads_update_org" on leads
  for update using (organization_id in (select public.user_organization_ids()));

create policy "leads_delete_org" on leads
  for delete using (organization_id in (select public.user_organization_ids()));
