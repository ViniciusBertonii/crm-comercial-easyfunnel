-- Claim atômico do lote de inscrições vencidas do tick.
--
-- Sem isto, o tick faria um `select` simples e duas invocações sobrepostas
-- pegariam a MESMA inscrição e rodariam os mesmos passos duas vezes. Não é
-- teórico: o `pg_cron` dispara fire-and-forget, sem esperar a resposta
-- anterior, e a Fase 6 deste projeto já teve exatamente esse Critical com a
-- fila de jobs (ver `20260901011600_automation_claim_jobs.sql`). Aqui a
-- consequência é visível para o cliente: `automation_create_task`,
-- `automation_create_deal`, `automation_log_activity` e
-- `automation_create_alert` são inserts puros, sem dedupe — processar duas
-- vezes duplica tarefa, negócio e alerta na tela.
--
-- Diferença em relação ao claim de jobs: aqui o claim é um LEASE COM
-- EXPIRAÇÃO (`claimed_at`), não um status `running` permanente. Com status
-- permanente, um processo que morresse no meio deixaria a inscrição presa
-- para sempre; com lease, ela volta a ser reivindicável sozinha depois de
-- `p_lease_seconds`. O caminho feliz devolve o lease (volta a nulo) ao fim de
-- cada avanço; a expiração é só a rede de segurança.
--
-- `p_now` existe porque o motor recebe o "agora" de fora (os testes avançam o
-- relógio para exercitar esperas de horas) e o vencimento de `resume_at` tem
-- que ser medido contra ESSE relógio. Já o lease é medido contra o relógio
-- real do banco (`now()`): ele protege contra processos concorrentes de
-- verdade, que vivem no tempo real, não no tempo simulado do teste.
--
-- O lease é RENOVADO pelo chamador imediatamente antes de cada avanço: aqui
-- ele é carimbado para o lote inteiro de uma vez, mas as inscrições são
-- avançadas em série, então a última do lote carregaria um lease que começou
-- a contar antes de qualquer trabalho nela.
--
-- `p_organization_id null` (o default) é o comportamento de produção: o cron
-- reivindica de todas as organizações numa passada só. O parâmetro existe
-- pelo mesmo motivo de `automation_claim_jobs`: arquivos de teste rodando em
-- paralelo consumiriam a fila uns dos outros e as asserções ficariam
-- não-determinísticas.
create function public.automation_claim_enrollments(
  p_limit integer,
  p_now timestamptz default null,
  p_organization_id uuid default null,
  -- 900s: folgadamente acima do `maxDuration` declarado na rota do tick (60s,
  -- que é o teto de duração de função do plano hobby da Vercel). Lease e teto
  -- de duração próximos seriam margem zero — a rodada terminaria mais ou
  -- menos quando o lease dela vence.
  p_lease_seconds integer default 900
)
returns setof automation_enrollments
language sql
security definer
set search_path = public
as $$
  update automation_enrollments alvo
  set claimed_at = now()
  where alvo.id in (
    select e.id
    from automation_enrollments e
    join automations a
      on a.id = e.automation_id
      -- A junção também confere a organização: o motor roda com service role
      -- (RLS ignorado), então o vínculo entre inscrição e automação é checado
      -- aqui, não confiado.
      and a.organization_id = e.organization_id
    where e.status in ('active', 'waiting')
      and (e.resume_at is null or e.resume_at <= coalesce(p_now, now()))
      and (e.claimed_at is null or e.claimed_at < now() - make_interval(secs => p_lease_seconds))
      -- Automação desativada não avança quem já está dentro (decisão de
      -- produto da Fase 9.1): o avanço devolveria `waiting` sem executar nada
      -- e SEM mexer em `resume_at`, então sem este filtro essas inscrições
      -- voltariam a cada minuto para sempre, comendo o orçamento do lote.
      and a.is_active
      and (p_organization_id is null or e.organization_id = p_organization_id)
    order by e.resume_at asc nulls first
    limit p_limit
    -- `of e`: trava só a inscrição. Travar a automação junto bloquearia o
    -- usuário editando a automação enquanto o tick roda.
    for update of e skip locked
  )
  returning alvo.*;
$$;

revoke all on function public.automation_claim_enrollments(integer, timestamptz, uuid, integer) from public;
revoke all on function public.automation_claim_enrollments(integer, timestamptz, uuid, integer) from authenticated;
revoke all on function public.automation_claim_enrollments(integer, timestamptz, uuid, integer) from anon;
grant execute on function public.automation_claim_enrollments(integer, timestamptz, uuid, integer) to service_role;
