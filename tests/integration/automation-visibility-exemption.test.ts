import { describe, it, expect } from 'vitest'
import { takeIdentity, adminClient } from '../helpers/supabase'
import { createOrganizationWithClient } from '@/server/organizations'

describe('automações são ator de sistema, isentas de §39 por design', () => {
  it('nenhuma RPC automation_* é executável por usuário autenticado', async () => {
    const user = await takeIdentity()

    // Chamada direta pela API, como um usuário mal-intencionado faria.
    const { error } = await user.client.rpc('automation_reassign', {
      p_organization_id: '00000000-0000-0000-0000-000000000000',
      p_automation_id: '00000000-0000-0000-0000-000000000000',
      p_mode: 'round_robin',
      p_record_type: 'deal',
      p_record_id: '00000000-0000-0000-0000-000000000000',
      p_reason: 'x',
      p_assignee_id: null,
      p_member_ids: null,
    } as never)

    // Espera erro de permissão/função inexistente para o papel `authenticated` — NUNCA sucesso.
    // Se este teste falhar com error === null, alguém concedeu grant a `authenticated`:
    // é uma escalada de privilégio, não uma melhoria. Ver a secao A3 da spec da Fase 8.4.
    expect(error).not.toBeNull()
  }, 30_000)

  it('o motor continua executando ações mesmo com escopo restritivo configurado', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const vendedor = await takeIdentity()

    const org = await createOrganizationWithClient(owner.client, `AutoExempt ${Date.now()}`)
    await admin.from('memberships').insert({ organization_id: org.id, user_id: vendedor.id, role: 'vendedor' })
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
