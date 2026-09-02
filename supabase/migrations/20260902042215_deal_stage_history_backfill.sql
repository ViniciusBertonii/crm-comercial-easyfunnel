-- Reconstrução APROXIMADA do histórico de etapas de negócios criados antes da Fase 7,
-- a partir dos eventos 'stage_changed' de activity_log (payload->>'old_value' /
-- 'new_value' = ids de etapa).
--
-- Implementado como FUNÇÃO reutilizável (não um bloco `do $$` de uso único) para poder
-- ser testada e re-executada quando necessário. Idempotente: só age em deals que ainda
-- não têm nenhuma linha em deal_stage_history. Passe p_deal_id para limitar a um deal.
create function public.backfill_deal_stage_history(p_deal_id uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  d record;
  ev record;
  prev_stage uuid;
  prev_time timestamptz;
  st pipeline_stage_type;
begin
  for d in
    select * from deals
    where (p_deal_id is null or id = p_deal_id)
      and id not in (select distinct deal_id from deal_stage_history)
  loop
    prev_stage := null;
    prev_time := d.created_at;

    for ev in
      select (payload->>'old_value')::uuid as old_value,
             (payload->>'new_value')::uuid as new_value,
             created_at
      from activity_log
      where record_type = 'deal' and record_id = d.id and event_type = 'stage_changed'
      order by created_at
    loop
      if prev_stage is null then
        prev_stage := ev.old_value;
      end if;
      -- fecha o período na etapa anterior
      if prev_stage is not null and exists (select 1 from pipeline_stages where id = prev_stage) then
        select stage_type into st from pipeline_stages where id = prev_stage;
        insert into deal_stage_history (organization_id, deal_id, stage_id, stage_type, entered_at, left_at)
        values (d.organization_id, d.id, prev_stage, coalesce(st, 'open'), prev_time, ev.created_at);
      end if;
      prev_stage := ev.new_value;
      prev_time := ev.created_at;
    end loop;

    -- período aberto na etapa final (ou única, se não houve nenhum evento)
    if prev_stage is null then
      prev_stage := d.stage_id;
    end if;
    if exists (select 1 from pipeline_stages where id = prev_stage) then
      select stage_type into st from pipeline_stages where id = prev_stage;
      insert into deal_stage_history (organization_id, deal_id, stage_id, stage_type, entered_at, left_at)
      values (d.organization_id, d.id, prev_stage, coalesce(st, 'open'), prev_time, null);
    end if;
  end loop;
end;
$$;

revoke execute on function public.backfill_deal_stage_history(uuid) from public, authenticated;
grant execute on function public.backfill_deal_stage_history(uuid) to service_role;

-- Execução única, no momento da migration, para todos os deals pré-Fase-7.
select public.backfill_deal_stage_history();
