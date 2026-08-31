-- Nenhuma policy de deals valida que pipeline_id/stage_id/contact_id/company_id/loss_reason_id
-- pertencem à mesma organização do negócio — só que organization_id do próprio registro é de uma
-- organização do usuário. Um usuário membro de duas organizações reais podia criar um negócio na
-- organização A apontando para registros da organização B. Mesmo furo já fechado para notes
-- (20260830140500) e tags/custom fields (20260830141000).
create function public.validate_deal_ownership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  pipeline_org_id uuid;
  stage_pipeline_id uuid;
  contact_org_id uuid;
  company_org_id uuid;
  loss_reason_org_id uuid;
begin
  select organization_id into pipeline_org_id from pipelines where id = new.pipeline_id;
  if pipeline_org_id is distinct from new.organization_id then
    raise exception 'Pipeline não pertence a esta organização';
  end if;

  select pipeline_id into stage_pipeline_id from pipeline_stages where id = new.stage_id;
  if stage_pipeline_id is distinct from new.pipeline_id then
    raise exception 'Etapa não pertence ao pipeline deste negócio';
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

  if new.loss_reason_id is not null then
    select organization_id into loss_reason_org_id from loss_reasons where id = new.loss_reason_id;
    if loss_reason_org_id is distinct from new.organization_id then
      raise exception 'Motivo de perda não pertence a esta organização';
    end if;
  end if;

  return new;
end;
$$;

create trigger deals_validate_ownership
  before insert or update on deals
  for each row execute function public.validate_deal_ownership();
