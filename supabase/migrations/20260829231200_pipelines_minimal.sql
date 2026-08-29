create table pipelines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  pipeline_id uuid not null references pipelines(id) on delete cascade,
  name text not null,
  position integer not null,
  created_at timestamptz not null default now()
);

alter table pipelines enable row level security;
alter table pipeline_stages enable row level security;

create policy "pipelines_select_org" on pipelines
  for select using (organization_id in (select public.user_organization_ids()));

create policy "pipelines_insert_org" on pipelines
  for insert with check (organization_id in (select public.user_organization_ids()));

create policy "pipeline_stages_select_org" on pipeline_stages
  for select using (
    pipeline_id in (select id from pipelines where organization_id in (select public.user_organization_ids()))
  );

create policy "pipeline_stages_insert_org" on pipeline_stages
  for insert with check (
    pipeline_id in (select id from pipelines where organization_id in (select public.user_organization_ids()))
  );
