-- As 4 unicas funcoes SECURITY DEFINER alcancaveis por `authenticated` que operam sobre
-- registros com owner_id. Existem outras RPCs com grant a authenticated (accept_invitation,
-- create_invitation, create_organization, record_visible_to_current_user, user_organization_ids),
-- mas nenhuma delas age sobre registro de negocio com dono, entao visibilidade por papel nao se
-- aplica a elas. Estas 4 compartilhavam o mesmo bloco de autorizacao org-level
-- (`exists (select 1 from memberships ...)`), cego a visibilidade por papel de §39.
-- Cada uma abaixo e recriada com o corpo atual intacto, trocando SO esse bloco pela funcao de
-- visibilidade. As mensagens de excecao existentes seguem corretas e nao mudam.
--
-- A familia automation_* NAO entra: tem grant so a service_role e o tick roda sem sessao de usuario
-- (auth.uid() nulo), entao record_visible_to_current_user negaria TODA acao de automacao. Automacao
-- e ator de sistema agindo em nome da organizacao, nao um usuario lendo dados alheios. Ver a secao
-- A3 da spec da Fase 8.4.

create or replace function public.move_deal_to_stage(p_deal_id uuid, p_stage_id uuid, p_loss_reason_id uuid default null)
returns deals
language plpgsql
security definer
set search_path = public
as $$
declare
  src deals;
  target_stage pipeline_stages;
  updated_deal deals;
begin
  select * into src from deals where id = p_deal_id for update;

  if not found then
    raise exception 'Negócio não encontrado';
  end if;

  if not public.record_visible_to_current_user(src.organization_id, src.owner_id) then
    raise exception 'Você não tem acesso a este negócio';
  end if;

  select * into target_stage from pipeline_stages where id = p_stage_id and pipeline_id = src.pipeline_id;

  if not found then
    raise exception 'Etapa não pertence ao pipeline deste negócio';
  end if;

  if target_stage.stage_type = 'lost' and p_loss_reason_id is null then
    raise exception 'Informe o motivo da perda';
  end if;

  if p_loss_reason_id is not null and not exists (
    select 1 from loss_reasons where id = p_loss_reason_id and organization_id = src.organization_id
  ) then
    raise exception 'Motivo de perda não pertence a esta organização';
  end if;

  update deals set
    stage_id = p_stage_id,
    stage_entered_at = case when p_stage_id is distinct from src.stage_id then now() else stage_entered_at end,
    loss_reason_id = case when target_stage.stage_type = 'lost' then p_loss_reason_id else null end,
    closed_at = case when target_stage.stage_type in ('won', 'lost') then now() else null end,
    updated_at = now()
  where id = p_deal_id
  returning * into updated_deal;

  return updated_deal;
end;
$$;

create or replace function public.reschedule_task(p_task_id uuid, p_due_date date, p_due_time time default null)
returns tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  src tasks;
  updated_task tasks;
begin
  select * into src from tasks where id = p_task_id for update;

  if not found then
    raise exception 'Tarefa não encontrada';
  end if;

  if not public.record_visible_to_current_user(src.organization_id, src.owner_id) then
    raise exception 'Você não tem acesso a esta tarefa';
  end if;

  update tasks set due_date = p_due_date, due_time = p_due_time, updated_at = now()
  where id = p_task_id
  returning * into updated_task;

  return updated_task;
end;
$$;

create or replace function public.complete_task(
  p_task_id uuid,
  p_activity_result text default null,
  p_activity_observations text default null
)
returns tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  src tasks;
  updated_task tasks;
  mapped_type activity_type;
begin
  select * into src from tasks where id = p_task_id for update;

  if not found then
    raise exception 'Tarefa não encontrada';
  end if;

  if not public.record_visible_to_current_user(src.organization_id, src.owner_id) then
    raise exception 'Você não tem acesso a esta tarefa';
  end if;

  update tasks set status = 'completed', completed_at = now(), updated_at = now()
  where id = p_task_id
  returning * into updated_task;

  -- Remoção explícita, não deixada para o trigger de espelho: concluir não necessariamente muda
  -- due_date/due_time, então o trigger AFTER UPDATE poderia não disparar a remoção sozinho.
  delete from calendar_events where task_id = p_task_id;

  if p_activity_result is not null or p_activity_observations is not null then
    mapped_type := case src.type
      when 'call' then 'call'::activity_type
      when 'whatsapp' then 'message'::activity_type
      when 'email' then 'email'::activity_type
      when 'meeting' then 'meeting'::activity_type
      when 'follow_up' then 'follow_up'::activity_type
      else 'custom'::activity_type
    end;

    insert into activities (
      organization_id, type, occurred_at, owner_id, lead_id, contact_id, company_id, deal_id,
      result, observations, source_task_id
    ) values (
      src.organization_id, mapped_type, now(), src.owner_id, src.lead_id, src.contact_id, src.company_id, src.deal_id,
      p_activity_result, p_activity_observations, src.id
    );
  end if;

  if src.lead_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (src.organization_id, 'lead', src.lead_id, 'task_completed', jsonb_build_object('actor_id', auth.uid(), 'task_id', src.id, 'title', src.title));
  end if;

  if src.contact_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (src.organization_id, 'contact', src.contact_id, 'task_completed', jsonb_build_object('actor_id', auth.uid(), 'task_id', src.id, 'title', src.title));
  end if;

  if src.company_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (src.organization_id, 'company', src.company_id, 'task_completed', jsonb_build_object('actor_id', auth.uid(), 'task_id', src.id, 'title', src.title));
  end if;

  if src.deal_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (src.organization_id, 'deal', src.deal_id, 'task_completed', jsonb_build_object('actor_id', auth.uid(), 'task_id', src.id, 'title', src.title));
  end if;

  return updated_task;
end;
$$;

create or replace function public.convert_lead_to_contact(p_lead_id uuid)
returns contacts
language plpgsql
security definer
set search_path = public
as $$
declare
  src leads;
  new_contact contacts;
begin
  select * into src from leads where id = p_lead_id for update;

  if not found then
    raise exception 'Lead não encontrado';
  end if;

  if not public.record_visible_to_current_user(src.organization_id, src.owner_id) then
    raise exception 'Você não tem acesso a este lead';
  end if;

  if src.converted_contact_id is not null then
    raise exception 'Este lead já foi convertido';
  end if;

  insert into contacts (
    organization_id, name, email, phone, company_id, position, city, state, country,
    owner_id, source, description, converted_from_lead_id
  ) values (
    src.organization_id, src.name, src.email, src.phone, src.company_id, src.position,
    src.city, src.state, src.country, src.owner_id, src.source, src.description, src.id
  )
  returning * into new_contact;

  update leads
    set converted_at = now(), converted_contact_id = new_contact.id, status = 'convertido'
    where id = p_lead_id;

  insert into activity_log (organization_id, record_type, record_id, event_type, payload)
  values (
    new_contact.organization_id, 'contact', new_contact.id, 'converted',
    jsonb_build_object('actor_id', auth.uid(), 'lead_id', src.id)
  );

  return new_contact;
end;
$$;
