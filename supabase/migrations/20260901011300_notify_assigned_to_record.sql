-- Reaproveitada por deals e leads via TG_ARGV — evita duas funções quase idênticas.
create function public.notify_assigned_to_record()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.owner_id is distinct from old.owner_id
     and new.owner_id is not null
     and new.owner_id is distinct from auth.uid() then
    insert into notifications (organization_id, recipient_id, type, title, link_record_type, link_record_id)
    values (
      new.organization_id, new.owner_id, 'assigned_to_record', 'Você foi atribuído a um registro',
      TG_ARGV[0]::custom_field_entity, new.id
    );
  end if;
  return new;
end;
$$;

create trigger deals_notify_assigned_to_record
  after update on deals
  for each row execute function public.notify_assigned_to_record('deal');

create trigger leads_notify_assigned_to_record
  after update on leads
  for each row execute function public.notify_assigned_to_record('lead');
