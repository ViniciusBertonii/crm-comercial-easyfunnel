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

describe('automation_create_alert', () => {
  it('cria a notificação para um membro da organização', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`rpc-alert-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-alert-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Alert A', org_slug: `alert-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()

    const { data: notification, error } = await admin.rpc('automation_create_alert', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_recipient_id: user.id,
      p_title: 'Lead quente!', p_body: 'Responda rápido', p_record_type: 'lead', p_record_id: lead!.id,
    })
    expect(error).toBeNull()
    expect(notification.type).toBe('automation_alert')
    expect(notification.recipient_id).toBe(user.id)
    expect(notification.is_read).toBe(false)
  })

  it('aceita type = automation_failed para o alerta de job esgotado (Task 21)', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`rpc-alert-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-alert-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Alert B', org_slug: `alert-b-${suffix}` })
    const orgId = (org as { id: string }).id

    const { data: notification, error } = await admin.rpc('automation_create_alert', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_recipient_id: user.id,
      p_title: 'Automação falhou', p_type: 'automation_failed',
    })
    expect(error).toBeNull()
    expect(notification.type).toBe('automation_failed')
  })

  it('rejeita destinatário que não é membro da organização', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-alert-c1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`rpc-alert-c1-${suffix}@teste.local`, 'senha-teste-123')
    const outsider = await createConfirmedUser(`rpc-alert-c2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org1 } = await client1.rpc('create_organization', { org_name: 'Alert C1', org_slug: `alert-c1-${suffix}` })

    const { error } = await admin.rpc('automation_create_alert', {
      p_organization_id: (org1 as { id: string }).id, p_automation_id: crypto.randomUUID(), p_recipient_id: outsider.id,
      p_title: 'invasão',
    })
    expect(error).not.toBeNull()
  })

  it('rejeita quando um usuário autenticado (não service_role) tenta chamar automation_create_alert diretamente', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`rpc-alert-d-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-alert-d-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Alert D', org_slug: `alert-d-${suffix}` })
    const orgId = (org as { id: string }).id

    const { error } = await client.rpc('automation_create_alert', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_recipient_id: user.id,
      p_title: 'X',
    })
    expect(error).not.toBeNull()
  })
})
