import { describe, it, expect } from 'vitest'
import { takeIdentity, adminClient } from '../helpers/supabase'
import { createOrganizationWithClient } from '@/server/organizations'

describe('automações são ator de sistema, isentas de §39 por design', () => {
  it('nenhuma RPC automation_* é executável por usuário autenticado', async () => {
    const user = await takeIdentity()

    // Chamada direta pela API, como um usuário mal-intencionado faria.
    // Assinatura exata da RPC (confirmada via pg_get_function_arguments) — é essencial usar
    // os nomes de parâmetro reais aqui: se algum não bater, o PostgREST resolve com
    // PGRST202 ("função não encontrada no cache do schema") ANTES de checar permissão,
    // e o teste passaria vacuamente mesmo com EXECUTE liberado para `authenticated`.
    const { error } = await user.client.rpc('automation_reassign', {
      p_organization_id: '00000000-0000-0000-0000-000000000000',
      p_automation_id: '00000000-0000-0000-0000-000000000000',
      p_node_id: 'node-1',
      p_record_type: 'deal',
      p_record_id: '00000000-0000-0000-0000-000000000000',
      p_mode: 'round_robin',
      p_user_id: null,
      p_member_ids: null,
    } as never)

    // A asserção verifica o CÓDIGO do erro (42501 = permission denied), não só "algum erro".
    // Isso importa: com parâmetros errados o erro seria PGRST202 (função não resolvida),
    // que também é "não nulo" mas não prova negação de acesso — ver Achado 1 do fix round 1.
    // Se este teste falhar porque o código virou outra coisa que não 42501, investigue antes
    // de afrouxar a asserção de volta para "erro genérico".
    expect(error).not.toBeNull()
    expect(error!.code).toBe('42501')
  }, 30_000)

  it('o motor executa ações via service_role, ator sem sessão e sem papel', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const vendedor = await takeIdentity()

    const org = await createOrganizationWithClient(owner.client, `AutoExempt ${Date.now()}`)
    await admin.from('memberships').insert({ organization_id: org.id, user_id: vendedor.id, role: 'vendedor' })
    // Contexto do cenário, não o mecanismo sob teste: `automation_create_task` só checa
    // `assert_automation_record_ownership` (organização do registro == parâmetro), nunca
    // `auth.uid()` nem `role_visibility_settings` — que aqui não têm efeito algum no
    // resultado, já que o ator é `service_role` e não carrega papel. O que este teste prova
    // é que o motor segue funcionando com um ator sem sessão, mesmo quando a organização tem
    // escopo restritivo configurado para outros atores (usuários reais).
    await admin
      .from('role_visibility_settings')
      .insert({ organization_id: org.id, role: 'vendedor', scope: 'own' })

    const { data: contact } = await admin
      .from('contacts')
      .insert({ organization_id: org.id, name: 'Alvo da automação', owner_id: vendedor.id })
      .select()
      .single()

    // O service role é o ator do tick: age em nome da organização, sem sessão de usuário.
    const { error } = await admin.rpc('automation_create_task', {
      p_organization_id: org.id,
      p_automation_id: null,
      p_record_type: 'contact',
      p_record_id: contact!.id,
      p_title: 'Tarefa criada por automação',
      p_type: 'call',
      p_due_in_days: 1,
      p_assignee_id: vendedor.id,
    } as never)

    expect(error).toBeNull()

    const { data: tasks } = await admin
      .from('tasks')
      .select('title')
      .eq('organization_id', org.id)
      .eq('title', 'Tarefa criada por automação')
    expect(tasks!.length).toEqual(1)
  }, 30_000)
})
