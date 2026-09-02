-- Histórico de transições de etapa de negócios (Fase 7 — Relatórios).
-- Uma linha por passagem de um deal por uma etapa: entered_at quando entra,
-- left_at quando sai, duration_seconds calculada. Só o trigger (security
-- definer) escreve; leitura é isolada por organização via RLS.
-- Roda em paralelo com deals.stage_entered_at / move_deal_to_stage /
-- log_deal_activity — não toca em nenhum deles.

create table deal_stage_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  deal_id uuid not null references deals(id) on delete cascade,
  stage_id uuid not null references pipeline_stages(id) on delete restrict,
  stage_type pipeline_stage_type not null,
  entered_at timestamptz not null,
  left_at timestamptz,
  duration_seconds bigint generated always as (
    case when left_at is null then null
         else extract(epoch from (left_at - entered_at))::bigint end
  ) stored,
  created_at timestamptz not null default now()
);

create index deal_stage_history_deal_id_idx on deal_stage_history (deal_id, entered_at);
create index deal_stage_history_org_stage_idx on deal_stage_history (organization_id, stage_id);

alter table deal_stage_history enable row level security;

create policy "deal_stage_history_select_org" on deal_stage_history
  for select using (organization_id in (select public.user_organization_ids()));
-- sem policy de escrita: só o trigger (security definer) escreve

create function public.manage_deal_stage_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  st pipeline_stage_type;
begin
  if TG_OP = 'INSERT' then
    select stage_type into st from pipeline_stages where id = new.stage_id;
    insert into deal_stage_history (organization_id, deal_id, stage_id, stage_type, entered_at)
    values (new.organization_id, new.id, new.stage_id, coalesce(st, 'open'), new.created_at);
    return new;
  end if;

  if new.stage_id is distinct from old.stage_id then
    update deal_stage_history
      set left_at = now()
      where deal_id = new.id and left_at is null;
    select stage_type into st from pipeline_stages where id = new.stage_id;
    insert into deal_stage_history (organization_id, deal_id, stage_id, stage_type, entered_at)
    values (new.organization_id, new.id, new.stage_id, coalesce(st, 'open'), now());
  end if;

  return new;
end;
$$;

create trigger deal_stage_history_manage
  after insert or update of stage_id on deals
  for each row execute function public.manage_deal_stage_history();
