import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { inject } from 'vitest'
import type { Database } from '@/types/database.types'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

export const TEST_PASSWORD = 'senha-teste-123'

export type TestIdentity = {
  id: string
  email: string
  client: SupabaseClient<Database>
}

/** Cliente service role. Ignora RLS — use só para semear e inspecionar. */
export function adminClient() {
  return createClient<Database>(url, serviceKey)
}

/**
 * Cliente anônimo. `persistSession: false` é obrigatório: sem ele, dois clientes logados
 * no mesmo arquivo de teste colidem via `localStorage` compartilhado no jsdom.
 */
export function anonClient() {
  return createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

let cursor = 0

/**
 * Próxima identidade do pool, já autenticada — zero chamadas a `/auth/v1/token`.
 * O teste continua criando a organização dele; só a identidade é reaproveitada.
 */
export async function takeIdentity(): Promise<TestIdentity> {
  const pool = inject('pooledIdentities')
  const entry = pool[cursor++ % pool.length]
  const client = anonClient()
  const { error } = await client.auth.setSession({
    access_token: entry.accessToken,
    refresh_token: entry.refreshToken,
  })
  if (error) throw error
  return { id: entry.id, email: entry.email, client }
}

/**
 * Cria um usuário novo de verdade. Use SÓ quando o teste precisa de identidade virgem
 * (onboarding, aceite de convite) — cada chamada consome o rate limit de auth.
 */
export async function createConfirmedUser(email: string, password: string = TEST_PASSWORD) {
  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  })
  if (error) throw error
  return data.user!
}

/** Login real. Mesma ressalva de `createConfirmedUser`. */
export async function signIn(email: string, password: string = TEST_PASSWORD) {
  const client = anonClient()
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}
