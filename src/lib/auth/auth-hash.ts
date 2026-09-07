/**
 * O que vem no fragmento (`#...`) da URL depois que o GoTrue processa um link de e-mail
 * (convite, recuperação de senha, magic link).
 *
 * Por que isso existe em vez de confiar no `detectSessionInUrl` do supabase-js: os links de
 * e-mail gerados pelo lado admin não passam por PKCE — o GoTrue devolve os tokens no fragmento
 * (fluxo implícito) — enquanto o `createBrowserClient` do `@supabase/ssr` opera em PKCE. Em vez
 * de depender de a biblioteca reconhecer o fragmento, a página lê e aplica a sessão
 * explicitamente. Quando o `detectSessionInUrl` já resolveu antes, `setSession` com os mesmos
 * tokens é inofensivo.
 *
 * O outro caso, tão comum quanto: o link é de uso único e antivírus/scanners de e-mail
 * (Gmail, Outlook, gateways corporativos) o consomem no pré-carregamento. Aí o fragmento vem
 * com `error=...` e o usuário precisa ver "expirado, peça outro" — não "faça login".
 */
export type AuthHashResult =
  | { kind: 'session'; accessToken: string; refreshToken: string; type: string | null }
  | { kind: 'error'; code: string; message: string }
  | { kind: 'none' }

export function parseAuthHash(hash: string): AuthHashResult {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash
  if (!raw) return { kind: 'none' }

  const params = new URLSearchParams(raw)

  const error = params.get('error') ?? params.get('error_code')
  if (error) {
    return {
      kind: 'error',
      code: params.get('error_code') ?? params.get('error') ?? 'unknown',
      message: describeAuthHashError(params.get('error_code'), params.get('error_description')),
    }
  }

  const accessToken = params.get('access_token')
  const refreshToken = params.get('refresh_token')
  if (accessToken && refreshToken) {
    return { kind: 'session', accessToken, refreshToken, type: params.get('type') }
  }

  return { kind: 'none' }
}

function describeAuthHashError(code: string | null, description: string | null): string {
  if (code === 'otp_expired') {
    return 'Este link expirou ou já foi usado. Peça um novo para quem te convidou.'
  }
  if (code === 'access_denied') {
    return 'Este link não é mais válido. Peça um novo para quem te convidou.'
  }
  // `error_description` chega com `+` no lugar de espaço e em inglês; melhor um texto nosso.
  return description
    ? 'Não foi possível validar este link. Peça um novo para quem te convidou.'
    : 'Não foi possível validar este link.'
}
