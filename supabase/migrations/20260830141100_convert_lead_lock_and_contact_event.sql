-- supabase/migrations/20260830141100_convert_lead_lock_and_contact_event.sql
--
-- Dois ajustes em convert_lead_to_contact:
--
-- 1) `for update` no select do lead. Sem o lock, duas chamadas concorrentes (duplo clique no botão
--    "Converter", duas abas) liam a mesma linha com converted_contact_id null, as duas passavam
--    pela checagem "já foi convertido" e as duas criavam um contato. Com o lock, a segunda
--    chamada espera a primeira committar e então enxerga converted_contact_id preenchido.
--
-- 2) O evento `converted` também no contato criado. A spec pede o evento nos dois lados da
--    conversão; o lead já ganhava o dele (via trigger de update em leads), mas o contato só
--    registrava `created`. O insert vai dentro da mesma transação da RPC.

create or replace function public.convert_lead_to_contact(p_lead_id uuid)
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
  select * into src from leads where id = p_lead_id for update;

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

  insert into activity_log (organization_id, record_type, record_id, event_type, payload)
  values (
    new_contact.organization_id, 'contact', new_contact.id, 'converted',
    jsonb_build_object('actor_id', auth.uid(), 'lead_id', src.id)
  );

  return new_contact;
end;
$$;

revoke all on function public.convert_lead_to_contact(uuid) from public;
revoke execute on function public.convert_lead_to_contact(uuid) from anon;
grant execute on function public.convert_lead_to_contact(uuid) to authenticated;
