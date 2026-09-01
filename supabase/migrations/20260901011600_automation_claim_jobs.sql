-- Corrige C1 da revisão final: o tick selecionava jobs pending sem lock, permitindo que duas
-- invocações sobrepostas do pg_cron (fire-and-forget, sem esperar a resposta anterior) processassem
-- o mesmo job duas vezes. Esta RPC torna a seleção+claim atômicos via `for update skip locked`:
-- uma segunda chamada concorrente nunca vê uma linha que a primeira já pegou.
create function public.automation_claim_jobs(p_limit integer)
returns setof automation_jobs
language sql
security definer
set search_path = public
as $$
  update automation_jobs set status = 'running'
  where id in (
    select id from automation_jobs
    where status = 'pending' and run_after <= now()
    order by created_at
    limit p_limit
    for update skip locked
  )
  returning *;
$$;

revoke all on function public.automation_claim_jobs(integer) from public;
revoke all on function public.automation_claim_jobs(integer) from authenticated;
revoke all on function public.automation_claim_jobs(integer) from anon;
grant execute on function public.automation_claim_jobs(integer) to service_role;
