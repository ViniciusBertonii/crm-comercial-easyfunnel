import { createClient } from '@supabase/supabase-js'
import type { TestProject } from 'vitest/node'

/** Identidades canônicas: o suficiente para cenários cross-org (2 orgs x 3 papéis). */
const POOL_SIZE = 6
const PASSWORD = 'senha-teste-123'

export type PooledIdentity = {
  id: string
  email: string
  accessToken: string
  refreshToken: string
}

export default async function setup(project: TestProject) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
  const admin = createClient(url, serviceKey)

  const run = Date.now()
  const identities: PooledIdentity[] = []

  for (let i = 0; i < POOL_SIZE; i++) {
    const email = `pool-${run}-${i}@teste.local`
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
    })
    if (createError) throw createError

    const anon = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    const { data: signedIn, error: signInError } = await anon.auth.signInWithPassword({
      email,
      password: PASSWORD,
    })
    if (signInError) throw signInError

    identities.push({
      id: created.user!.id,
      email,
      accessToken: signedIn.session!.access_token,
      refreshToken: signedIn.session!.refresh_token,
    })
  }

  // `provide` é o único canal que atravessa os processos worker do Vitest.
  project.provide('pooledIdentities', identities)
}

declare module 'vitest' {
  export interface ProvidedContext {
    pooledIdentities: PooledIdentity[]
  }
}
