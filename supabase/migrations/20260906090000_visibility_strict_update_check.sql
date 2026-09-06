-- Reverte o afrouxamento de 20260903150000, que tornou o WITH CHECK destas 5 policies org-level
-- (organization_id in user_organization_ids()) na tentativa de permitir reatribuir um registro
-- para fora do escopo de visibilidade do chamador.
--
-- Por que o afrouxamento nao entregou o que o comentario dele afirmava: `UPDATE ... RETURNING` e
-- atomico. Todo update*WithClient faz `.select()`, e o PostgREST emite um RETURNING interno mesmo
-- sob `Prefer: return=minimal` (para contar linhas afetadas). Quando uma linha do RETURNING nao
-- passa a SELECT policy -- caso da linha reatribuida para um dono fora do escopo do chamador --,
-- o Postgres levanta 42501 e aborta a statement inteira. Nunca houve commit-com-erro nem
-- divergencia silenciosa entre UI e banco: a reatribuicao fora de escopo ja era recusada e
-- revertida. O que o afrouxamento produzia era esse mesmo 42501 por um caminho fragil (efeito
-- colateral do RETURNING interno do PostgREST, dependente da versao), no lugar de uma recusa
-- deterministica -- e uma policy cujo comentario dizia habilitar algo que nunca funcionou.
--
-- Decisao de produto da Fase 8.4: reatribuir para fora da propria visibilidade e PROIBIDO. Esta
-- migration move a recusa para o WITH CHECK, tornando-a deterministica e independente da versao
-- do PostgREST. Nenhuma RPC de reatribuicao e necessaria.
--
-- Isencoes ja embutidas em record_visible_to_current_user, sem regra nova: admin sempre passa;
-- escopo 'all' sempre passa; owner_id nulo sempre passa (desatribuir segue livre).
alter policy "deals_update_org"      on deals      with check (public.record_visible_to_current_user(organization_id, owner_id));
alter policy "contacts_update_org"   on contacts   with check (public.record_visible_to_current_user(organization_id, owner_id));
alter policy "companies_update_org"  on companies  with check (public.record_visible_to_current_user(organization_id, owner_id));
alter policy "tasks_update_org"      on tasks      with check (public.record_visible_to_current_user(organization_id, owner_id));
alter policy "activities_update_org" on activities with check (public.record_visible_to_current_user(organization_id, owner_id));
