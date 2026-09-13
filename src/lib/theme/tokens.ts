// Fonte única dos tokens de cor da Fase V (spec 2026-09-12, Bloco A).
// O globals.css espelha estes valores; tests/unit/theme-tokens.test.ts garante que os dois batem
// e que os contrastes exigidos pela spec continuam passando depois de qualquer troca de cor.
export const THEMES = ['dark', 'light'] as const
export type Theme = (typeof THEMES)[number]

export const TOKEN_NAMES = [
  'fundo', 'navegacao', 'superficie', 'superficie-2', 'foco', 'linha', 'linha-forte',
  'texto-forte', 'texto', 'texto-suave', 'texto-apagado',
  'destaque', 'sobre-destaque', 'sobre-etiqueta', 'ok', 'aviso', 'alerta',
  'grafico-1', 'grafico-2', 'grafico-3', 'grafico-4', 'grafico-5',
] as const
export type TokenName = (typeof TOKEN_NAMES)[number]

export const TOKENS: Record<Theme, Record<TokenName, string>> = {
  dark: {
    fundo: '#09191a', navegacao: '#071415', superficie: '#0f2627', 'superficie-2': '#123233',
    foco: '#1a4a49', linha: '#13292a', 'linha-forte': '#1d3d3d',
    'texto-forte': '#f3f8f7', texto: '#dfece9', 'texto-suave': '#8fb0aa', 'texto-apagado': '#4f7a75',
    destaque: '#e9d9b0', 'sobre-destaque': '#09191a', 'sobre-etiqueta': '#ffffff',
    ok: '#1f7a74', aviso: '#d8a23c', alerta: '#f08a6a',
    'grafico-1': '#e9d9b0', 'grafico-2': '#3aa597', 'grafico-3': '#9cc7bf', 'grafico-4': '#f08a6a', 'grafico-5': '#6b9a94',
  },
  light: {
    fundo: '#f3f6f5', navegacao: '#e8eeec', superficie: '#ffffff', 'superficie-2': '#dde9e6',
    foco: '#c3e0d9', linha: '#d3dedb', 'linha-forte': '#c3d1ce',
    'texto-forte': '#0d1b1a', texto: '#1d2d2b', 'texto-suave': '#4a6460', 'texto-apagado': '#7f9591',
    destaque: '#0f766e', 'sobre-destaque': '#ffffff', 'sobre-etiqueta': '#ffffff',
    ok: '#0f766e', aviso: '#964607', alerta: '#a8380a',
    'grafico-1': '#0f766e', 'grafico-2': '#b45309', 'grafico-3': '#4a6460', 'grafico-4': '#a8380a', 'grafico-5': '#5b8f88',
  },
}
