import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

describe('core schema', () => {
  it('cria um profile automaticamente quando um auth.users é inserido', async () => {
    const email = `trigger-${Date.now()}@teste.local`
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: 'senha-teste-123',
      email_confirm: true,
      user_metadata: { full_name: 'Usuário Trigger' },
    })
    expect(error).toBeNull()

    const { data: profile } = await admin
      .from('profiles')
      .select('*')
      .eq('id', data!.user!.id)
      .single()

    expect(profile?.email).toBe(email)
    expect(profile?.full_name).toBe('Usuário Trigger')
  })
})
