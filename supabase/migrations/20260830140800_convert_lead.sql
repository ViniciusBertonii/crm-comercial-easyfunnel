-- supabase/migrations/20260830140800_convert_lead.sql
create function public.convert_lead_to_contact(p_lead_id uuid)
returns contacts
language plpgsql
security definer
set search_path = public
as $$
declare
  src leads;
  new_contact contacts;
  is_member boolean;
begin
  select * into src from leads where id = p_lead_id;

  if not found then
    raise exception 'Lead não encontrado';
  end if;

  select exists(
    select 1 from memberships where organization_id = src.organization_id and user_id = auth.uid()
  ) into is_member;

  if not is_member then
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

  return new_contact;
end;
$$;

revoke all on function public.convert_lead_to_contact(uuid) from public;
revoke execute on function public.convert_lead_to_contact(uuid) from anon;
grant execute on function public.convert_lead_to_contact(uuid) to authenticated;
