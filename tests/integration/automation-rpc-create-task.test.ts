import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('automation_create_task', () => {
  it('cria a tarefa vinculada ao lead com o prazo relativo calculado', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-task-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-task-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'RPC Task A', org_slug: `rpc-task-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()

    // O tick chama via admin (service_role) — o teste usa admin diretamente para simular esse contexto.
    const { data: task, error } = await admin.rpc('automation_create_task', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'lead', p_record_id: lead!.id,
      p_title: 'Ligar para o lead', p_type: 'call', p_due_in_days: 1,
    })
    expect(error).toBeNull()
    expect(task.title).toBe('Ligar para o lead')
    expect(task.lead_id).toBe(lead!.id)
    expect(task.contact_id).toBeNull()

    const expectedDue = new Date()
    expectedDue.setDate(expectedDue.getDate() + 1)
    expect(task.due_date).toBe(expectedDue.toISOString().slice(0, 10))
  })

  it('rejeita quando o lead não pertence à organização informada', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-task-b1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`rpc-task-b1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`rpc-task-b2-${suffix}@teste.local`, 'senha-teste-123')
    const client2 = await signIn(`rpc-task-b2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org1 } = await client1.rpc('create_organization', { org_name: 'RPC Task B1', org_slug: `rpc-task-b1-${suffix}` })
    const { data: org2 } = await client2.rpc('create_organization', { org_name: 'RPC Task B2', org_slug: `rpc-task-b2-${suffix}` })
    const org2Id = (org2 as { id: string }).id
    const { data: leadOrg1 } = await client1.from('leads').insert({ organization_id: (org1 as { id: string }).id, name: 'L1' }).select().single()

    const { error } = await admin.rpc('automation_create_task', {
      p_organization_id: org2Id, p_automation_id: crypto.randomUUID(), p_record_type: 'lead', p_record_id: leadOrg1!.id,
      p_title: 'invasão', p_type: 'call', p_due_in_days: 1,
    })
    expect(error).not.toBeNull()
  })

  it('rejeita quando um usuário autenticado (não service_role) tenta chamar a RPC diretamente', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-task-c-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-task-c-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'RPC Task C', org_slug: `rpc-task-c-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()

    // Usuário autenticado NÃO pode chamar automation_create_task — apenas service_role (admin/tick)
    const { error } = await client.rpc('automation_create_task', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'lead', p_record_id: lead!.id,
      p_title: 'Deveria falhar', p_type: 'call', p_due_in_days: 1,
    })
    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/permission denied|privilege/)
  })
})
