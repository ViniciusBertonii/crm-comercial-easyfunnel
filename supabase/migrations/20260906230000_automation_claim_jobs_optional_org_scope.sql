-- `automation_claim_jobs` ganha filtro OPCIONAL por organização.
--
-- Motivo: o tick é global por natureza (service role, sem escopo de org), e os testes de
-- integração que exercitam concorrência precisavam assertar sobre o CONTADOR GLOBAL de retorno.
-- Com vários arquivos de teste rodando em paralelo, uma chamada processava os jobs de outra e
-- as asserções ficavam não-determinísticas — falhas que mudavam de arquivo a cada rodada.
--
-- `p_organization_id null` (o default) mantém EXATAMENTE o comportamento atual: o cron de
-- produção continua reivindicando de todas as organizações numa passada só. O parâmetro também
-- abre caminho para processamento por tenant, se um dia for preciso isolar uma organização
-- ruidosa das demais.
--
-- A função de 1 argumento é derrubada em vez de coexistir: com as duas registradas, uma chamada
-- passando só `p_limit` fica ambígua para o PostgREST.

drop function if exists public.automation_claim_jobs(integer);

create function public.automation_claim_jobs(p_limit integer, p_organization_id uuid default null)
returns setof automation_jobs
language sql
security definer
set search_path = public
as $$
  update automation_jobs set status = 'running'
  where id in (
    select id from automation_jobs
    where status = 'pending'
      and run_after <= now()
      and (p_organization_id is null or organization_id = p_organization_id)
    order by created_at
    limit p_limit
    for update skip locked
  )
  returning *;
$$;

revoke all on function public.automation_claim_jobs(integer, uuid) from public;
revoke all on function public.automation_claim_jobs(integer, uuid) from authenticated;
revoke all on function public.automation_claim_jobs(integer, uuid) from anon;
grant execute on function public.automation_claim_jobs(integer, uuid) to service_role;
