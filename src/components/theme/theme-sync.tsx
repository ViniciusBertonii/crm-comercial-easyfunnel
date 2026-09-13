'use client'

import { useEffect } from 'react'
import { THEME_COOKIE, THEME_COOKIE_MAX_AGE, type Theme } from '@/lib/theme/theme'

/**
 * O layout raiz renderiza o tema do cookie. Num dispositivo novo o cookie ainda não existe e a
 * página nasce no escuro; este componente, montado no layout autenticado com o tema do PERFIL,
 * alinha atributo e cookie a partir da primeira navegação. Não usa estado (nada de setState em
 * efeito), só sincroniza o DOM e o cookie.
 */
export function ThemeSync({ theme }: { theme: Theme }) {
  useEffect(() => {
    if (document.documentElement.dataset.theme !== theme) {
      document.documentElement.dataset.theme = theme
    }
    if (!document.cookie.split('; ').includes(`${THEME_COOKIE}=${theme}`)) {
      document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=${THEME_COOKIE_MAX_AGE}; samesite=lax`
    }
  }, [theme])
  return null
}
