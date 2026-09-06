-- Reverte o afrouxamento de 20260903150000. Aquela migration tornou o WITH CHECK org-level para
-- permitir reatribuir para fora do escopo do chamador; o efeito real foi pior que o problema que
-- tentava resolver: a escrita commitava e o RETURNING do PostgREST (todo update*WithClient faz
-- .select()) reaplicava a SELECT policy, negando a linha nova. A Server Action reportava falha
-- para uma mudanca ja aplicada -- divergencia silenciosa entre UI e banco.
--
-- Decisao de produto da Fase 8.4: reatribuir para fora da propria visibilidade e PROIBIDO, com erro
-- claro. Com o WITH CHECK estrito a linha nova e sempre visivel ao chamador, entao o RETURNING nunca
-- mais falha -- nenhuma RPC de reatribuicao e necessaria.
--
-- Isencoes ja embutidas em record_visible_to_current_user, sem regra nova: admin sempre passa;
-- escopo 'all' sempre passa; owner_id nulo sempre passa (desatribuir segue livre).
alter policy "deals_update_org"      on deals      with check (public.record_visible_to_current_user(organization_id, owner_id));
alter policy "contacts_update_org"   on contacts   with check (public.record_visible_to_current_user(organization_id, owner_id));
alter policy "companies_update_org"  on companies  with check (public.record_visible_to_current_user(organization_id, owner_id));
alter policy "tasks_update_org"      on tasks      with check (public.record_visible_to_current_user(organization_id, owner_id));
alter policy "activities_update_org" on activities with check (public.record_visible_to_current_user(organization_id, owner_id));
