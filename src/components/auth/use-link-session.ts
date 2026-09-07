'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { parseAuthHash } from '@/lib/auth/auth-hash'

export type LinkSessionState =
  | { status: 'checking' }
  | { status: 'ready'; linkType: string | null }
  | { status: 'anonymous' }
  | { status: 'link-error'; message: string }

/**
 * Resolve a sessão de quem chegou por um link de e-mail (convite ou recuperação de senha).
 *
 * Ordem importa: o fragmento é lido de forma síncrona, antes de qualquer `await`, porque o
 * `detectSessionInUrl` do supabase-js limpa a URL assim que resolve — se lêssemos depois,
 * perderíamos os tokens numa corrida. Quando ele chega primeiro, `parseAuthHash` devolve
 * `none` e o `getUser()` logo abaixo encontra a sessão que ele já gravou.
 */
export function useLinkSession(): LinkSessionState {
  const [state, setState] = useState<LinkSessionState>({ status: 'checking' })

  useEffect(() => {
    const parsed = parseAuthHash(window.location.hash)

    async function run() {
      if (parsed.kind === 'error') {
        setState({ status: 'link-error', message: parsed.message })
        return
      }

      const supabase = createClient()

      if (parsed.kind === 'session') {
        const { error } = await supabase.auth.setSession({
          access_token: parsed.accessToken,
          refresh_token: parsed.refreshToken,
        })
        // Tirar os tokens da barra de endereço: o fragmento sobrevive no histórico do navegador
        // e em qualquer URL que a pessoa copie e cole.
        window.history.replaceState(null, '', window.location.pathname + window.location.search)

        if (!error) {
          setState({ status: 'ready', linkType: parsed.type })
          return
        }
        // Cai no `getUser()` abaixo de propósito: se o `detectSessionInUrl` já tinha consumido
        // esses tokens, o `setSession` falha mas a sessão existe.
      }

      const { data: { user } } = await supabase.auth.getUser()
      setState(user ? { status: 'ready', linkType: parsed.kind === 'session' ? parsed.type : null } : { status: 'anonymous' })
    }

    run()
  }, [])

  return state
}
