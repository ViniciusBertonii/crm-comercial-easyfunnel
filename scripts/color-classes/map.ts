// Tabela de equivalência da Fase V.1 (spec 2026-09-12, B.3). Artefato de revisão: cada linha é uma
// decisão. Classes com variante (hover:, disabled:, placeholder:) usam a mesma linha da classe base.
export const CLASS_MAP: Record<string, string> = {
  // linhas
  'border-gray-100': 'border-linha',
  'border-gray-200': 'border-linha',
  'border-gray-300': 'border-linha-forte',
  'divide-gray-100': 'divide-linha',
  'border-accent': 'border-destaque',

  // texto
  'text-gray-900': 'text-texto-forte',
  'text-gray-800': 'text-texto-forte',
  'text-gray-700': 'text-texto',
  'text-gray-600': 'text-texto-suave',
  'text-gray-500': 'text-texto-suave',
  // gray-400 aparecia em texto de apoio legível (vazios, subtítulos): vira suave, não apagado,
  // porque `texto-apagado` não passa 4,5:1 e só pode ser marca não essencial.
  'text-gray-400': 'text-texto-suave',
  'text-gray-300': 'text-texto-apagado',
  'text-accent': 'text-destaque',
  'text-accent-hover': 'text-destaque/80',
  'text-danger-600': 'text-alerta',
  'text-warning-700': 'text-aviso',
  'text-success-600': 'text-texto-forte',
  'text-emerald-600': 'text-texto-forte',
  'text-emerald-700': 'text-texto-forte',

  // fundos
  'bg-white': 'bg-superficie',
  'bg-gray-25': 'bg-fundo',
  // Os 8 bg-gray-50 do inventário são todos bloco secundário (cabeçalho de tabela, coluna,
  // esqueleto de carregamento, nota) — nenhum é fundo de página.
  'bg-gray-50': 'bg-superficie-2',
  'bg-gray-100': 'bg-superficie-2',
  'bg-gray-200': 'bg-linha-forte',
  'bg-gray-400': 'bg-texto-apagado',
  'bg-gray-900': 'bg-destaque',
  'bg-accent': 'bg-destaque',
  'bg-accent-hover': 'bg-destaque/90',
  'bg-accent-soft': 'bg-foco',
  'bg-danger-50': 'bg-alerta/10',
  'bg-danger-600': 'bg-alerta',
  'bg-danger-700': 'bg-alerta/90',
  'bg-emerald-50': 'bg-ok/10',
  'bg-emerald-500': 'bg-ok',
  'fill-accent': 'fill-destaque',

  // forma (spec A.2: sem pílula)
  'rounded-full': 'rounded-sm',
}

/** `text-white` depende do fundo da MESMA string de classes. */
export const CONTEXT_CLASSES: Record<string, { withBackground: string }> = {
  'text-white': { withBackground: 'text-sobre-destaque' },
}

/**
 * Fundos que, presentes na mesma linha, resolvem `text-white`.
 * `bg-emerald-500` foi removido de propósito: a regra de contraste é "nunca texto sobre ok"
 * (`bg-emerald-500` vira `bg-ok` no CLASS_MAP), então `text-white` ao lado dele nunca pode
 * ser auto-resolvido — precisa virar pendência para decisão manual.
 */
export const ACTION_BACKGROUNDS = ['bg-accent', 'bg-danger-600', 'bg-danger-700', 'bg-gray-900']

/**
 * Qualquer classe de cor da paleta antiga, com ou sem variante e opacidade.
 * Cobre a paleta padrão inteira do Tailwind (para nenhuma cor "escapar" sem virar pendência,
 * já que Task 7 reusa este mesmo padrão como trava) mais as escalas do projeto.
 * `transparent`, `current` e `inherit` não são cor de paleta e ficam de fora de propósito.
 * `accent-` como PREFIXO é o utilitário `accent-color` (ex.: `accent-gray-500`); o lookbehind
 * `(?<![\w-])` impede que ele case dentro de `bg-accent`/`text-accent-foreground`.
 */
export const LEGACY_COLOR_PATTERN =
  /(?<![\w-])(?:[a-z-]+:)*(?:bg|text|border|divide|ring-offset|ring|fill|stroke|outline|placeholder|shadow|from|to|via|caret|decoration|accent)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black|success|danger|warning|accent)(?:-(?:soft|hover|press|foreground|\d{1,3}))?(?:\/\d{1,3})?(?![\w-])/g
