import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createBrowserClient } from '@supabase/ssr'
import { adminClient } from '../helpers/supabase'

/**
 * Reprodução do beco sem saída encontrado no primeiro convite real em produção (2026-09-07):
 * o convidado clicava no link do e-mail, o GoTrue o autenticava e devolvia os tokens no
 * FRAGMENTO da URL, e mesmo assim a página de convite mostrava "faça login" — para alguém que
 * nunca teve senha.
 *
 * O teste vai até o GoTrue de verdade (stack local), segue o `/auth/v1/verify` do link e usa o
 * fragmento que ele realmente devolve. Nada aqui é mockado: a hipótese sobre o fluxo implícito
 * é confirmada ou derrubada pelo próprio servidor.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const SITE_URL = 'http://127.0.0.1:3000'

let email: string
let userId: string
let hash: string

/** Cliente igual ao do app (`src/lib/supabase/client.ts`), mas sem cookies compartilhados. */
function browserLikeClient() {
  const store = new Map<string, string>()
  return createBrowserClient(url, anonKey, {
    cookies: {
      getAll: () => [...store].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => store.set(name, value)),
    },
  })
}

beforeAll(async () => {
  const admin = adminClient()
  email = `convidado-${Date.now()}@exemplo.test`

  const { data, error } = await admin.auth.admin.generateLink({
    type: 'invite',
    email,
    options: { redirectTo: `${SITE_URL}/invite/token-de-teste` },
  })
  if (error) throw error
  userId = data.user.id

  // Seguir o link exatamente como o navegador do convidado faria.
  const response = await fetch(data.properties.action_link, { redirect: 'manual' })
  const location = response.headers.get('location')
  if (!location) throw new Error(`GoTrue não redirecionou: ${response.status}`)
  hash = new URL(location).hash
}, 30_000)

afterAll(async () => {
  if (userId) await adminClient().auth.admin.deleteUser(userId)
})

describe('link de convite', () => {
  it('o GoTrue devolve a sessão no fragmento da URL, não como código PKCE', () => {
    expect(hash).toContain('access_token=')
    expect(hash).toContain('refresh_token=')
  })

  it('reproduz o bug: com o fragmento NA URL, o cliente do app ainda não enxerga a sessão', async () => {
    // A condição real do convidado: ele está em `/invite/<token>#access_token=...`.
    window.history.replaceState(null, '', `/invite/token-de-teste${hash}`)
    expect(window.location.hash).toContain('access_token=')

    const supabase = browserLikeClient()
    const { data: { user } } = await supabase.auth.getUser()

    // É este `null` que a página lia como "não está logado" e respondia com "faça login" —
    // para alguém que nunca teve senha. O `createBrowserClient` do `@supabase/ssr` opera em
    // PKCE e não converte o fragmento do fluxo implícito em sessão sozinho.
    expect(user).toBeNull()

    window.history.replaceState(null, '', '/')
  })

  it('com o fragmento aplicado explicitamente, o convidado entra autenticado', async () => {
    const { parseAuthHash } = await import('@/lib/auth/auth-hash')
    const parsed = parseAuthHash(hash)
    expect(parsed.kind).toBe('session')
    if (parsed.kind !== 'session') return

    expect(parsed.type).toBe('invite')

    const supabase = browserLikeClient()
    const { error } = await supabase.auth.setSession({
      access_token: parsed.accessToken,
      refresh_token: parsed.refreshToken,
    })
    expect(error).toBeNull()

    const { data: { user } } = await supabase.auth.getUser()
    expect(user?.email).toBe(email)
  })

  it('o convidado define uma senha e volta a entrar com ela — o beco sem saída acabou', async () => {
    const { parseAuthHash } = await import('@/lib/auth/auth-hash')
    const parsed = parseAuthHash(hash)
    if (parsed.kind !== 'session') throw new Error('fragmento sem sessão')

    const supabase = browserLikeClient()
    await supabase.auth.setSession({
      access_token: parsed.accessToken,
      refresh_token: parsed.refreshToken,
    })

    const novaSenha = 'Convidado!2026'
    const { error: updateError } = await supabase.auth.updateUser({ password: novaSenha })
    expect(updateError).toBeNull()

    // Numa sessão nova, como quem volta ao produto dias depois pelo /login.
    const outroDia = browserLikeClient()
    const { error: signInError } = await outroDia.auth.signInWithPassword({ email, password: novaSenha })
    expect(signInError).toBeNull()
  }, 30_000)

  it('o link é de uso único — uma segunda visita volta com erro no fragmento', async () => {
    const admin = adminClient()
    const { data, error } = await admin.auth.admin.generateLink({
      type: 'invite',
      email: `convidado-2-${Date.now()}@exemplo.test`,
      options: { redirectTo: `${SITE_URL}/invite/token-de-teste` },
    })
    if (error) throw error

    await fetch(data.properties.action_link, { redirect: 'manual' })
    const segunda = await fetch(data.properties.action_link, { redirect: 'manual' })
    const location = segunda.headers.get('location') ?? ''

    const { parseAuthHash } = await import('@/lib/auth/auth-hash')
    const parsed = parseAuthHash(new URL(location).hash)
    expect(parsed.kind).toBe('error')

    await admin.auth.admin.deleteUser(data.user.id)
  }, 30_000)
})
