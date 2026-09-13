import { THEMES, type Theme } from './tokens'

export type { Theme }
export const THEME_COOKIE = 'ef_theme'
export const DEFAULT_THEME: Theme = 'dark'
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

export function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && (THEMES as readonly string[]).includes(value)
}

export function parseTheme(value: string | undefined | null): Theme {
  return isTheme(value) ? value : DEFAULT_THEME
}
