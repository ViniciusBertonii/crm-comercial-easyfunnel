-- validate_activity_ownership não checava source_task_id, que é uma FK opcional para tasks
-- (organization-scoped) exatamente como lead_id/contact_id/company_id/deal_id. RLS só valida
-- organization_id da própria linha de activities, então um membro da organização A podia inserir
-- uma activity com organization_id: orgA e source_task_id apontando para uma task da organização
-- B, sem nada bloqueando. Mesma classe de furo já corrigida para deals em 20260830150210.
create or replace function public.validate_activity_ownership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  lead_org_id uuid;
  contact_org_id uuid;
  company_org_id uuid;
  deal_org_id uuid;
  task_org_id uuid;
begin
  if new.lead_id is not null then
    select organization_id into lead_org_id from leads where id = new.lead_id;
    if lead_org_id is distinct from new.organization_id then
      raise exception 'Lead não pertence a esta organização';
    end if;
  end if;

  if new.contact_id is not null then
    select organization_id into contact_org_id from contacts where id = new.contact_id;
    if contact_org_id is distinct from new.organization_id then
      raise exception 'Contato não pertence a esta organização';
    end if;
  end if;

  if new.company_id is not null then
    select organization_id into company_org_id from companies where id = new.company_id;
    if company_org_id is distinct from new.organization_id then
      raise exception 'Empresa não pertence a esta organização';
    end if;
  end if;

  if new.deal_id is not null then
    select organization_id into deal_org_id from deals where id = new.deal_id;
    if deal_org_id is distinct from new.organization_id then
      raise exception 'Negócio não pertence a esta organização';
    end if;
  end if;

  if new.source_task_id is not null then
    select organization_id into task_org_id from tasks where id = new.source_task_id;
    if task_org_id is distinct from new.organization_id then
      raise exception 'Tarefa de origem não pertence a esta organização';
    end if;
  end if;

  return new;
end;
$$;
