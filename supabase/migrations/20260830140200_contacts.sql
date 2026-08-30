create table contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  avatar_url text,
  email text,
  phone text,
  whatsapp text,
  position text,
  company_id uuid references companies(id) on delete set null,
  birthday date,
  city text,
  state text,
  country text,
  owner_id uuid references profiles(id),
  source text,
  description text,
  converted_from_lead_id uuid references leads(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index contacts_organization_id_idx on contacts (organization_id);
create index contacts_company_id_idx on contacts (company_id);

alter table leads add constraint leads_converted_contact_id_fkey
  foreign key (converted_contact_id) references contacts(id) on delete set null;

alter table contacts enable row level security;

create policy "contacts_select_org" on contacts
  for select using (organization_id in (select public.user_organization_ids()));

create policy "contacts_insert_org" on contacts
  for insert with check (organization_id in (select public.user_organization_ids()));

create policy "contacts_update_org" on contacts
  for update using (organization_id in (select public.user_organization_ids()));

create policy "contacts_delete_org" on contacts
  for delete using (organization_id in (select public.user_organization_ids()));
