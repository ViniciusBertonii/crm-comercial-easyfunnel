import { THEME_COOKIE, THEME_COOKIE_MAX_AGE, type Theme } from './theme'

/**
 * Escritas no DOM do tema ficam fora dos componentes: o lint do React Compiler
 * (react-hooks/immutability) não aceita mutar `document` direto no corpo de um componente.
 */
export function applyThemeToDocument(theme: Theme): void {
  document.documentElement.dataset.theme = theme
}

export function persistThemeCookie(theme: Theme): void {
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=${THEME_COOKIE_MAX_AGE}; samesite=lax`
}
