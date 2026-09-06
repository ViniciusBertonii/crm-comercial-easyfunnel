-- supabase/migrations/20260906091000_leads_visibility.sql

-- `leads` tem owner_id desde a Fase 1 mas ficou fora da lista de 5 tabelas da Sub-fase 8.3.
-- Com esta migration a cobertura de §39 passa a ser 6 tabelas de registro principal.
-- `leads_insert_org` NAO muda: inserir segue irrestrito dentro da organizacao, igual as outras 5.
drop policy "leads_select_org" on leads;
create policy "leads_select_org" on leads
  for select using (public.record_visible_to_current_user(organization_id, owner_id));

drop policy "leads_update_org" on leads;
create policy "leads_update_org" on leads
  for update using (public.record_visible_to_current_user(organization_id, owner_id))
  with check (public.record_visible_to_current_user(organization_id, owner_id));

drop policy "leads_delete_org" on leads;
create policy "leads_delete_org" on leads
  for delete using (public.record_visible_to_current_user(organization_id, owner_id));
