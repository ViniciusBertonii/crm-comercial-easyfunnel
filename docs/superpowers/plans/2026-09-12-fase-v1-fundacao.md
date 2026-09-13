# Fase V.1 (Identidade visual — Fundação) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar a pele do CRM inteiro para os temas Petróleo (escuro, padrão) e Gelo (claro), com a escolha salva por usuário, a nova casca de navegação N1 e todas as 32 telas convertidas para tokens semânticos — sem mudar o layout de nenhuma tela.

**Architecture:** Uma única fonte de verdade dos tokens em TypeScript (`src/lib/theme/tokens.ts`), espelhada em variáveis CSS sob `[data-theme]` no `globals.css` e verificada por teste (valores iguais + contraste WCAG). As variáveis do shadcn passam a apontar para os tokens, então os primitivos herdam a pele. As 1.113 classes de cor fixa fora dos primitivos são trocadas por um conversor determinístico e testado; um teste de trava impede que voltem. O tema vem de um cookie lido no layout raiz (sem piscar) e é persistido em `profiles.ui_theme`.

**Tech Stack:** Next.js 16.3.3 (App Router), React 19, Tailwind CSS v4 (CSS-first, `@theme inline` + `@config`), shadcn/ui sobre Radix, Supabase (Postgres + RLS), Vitest + Testing Library, Playwright (`@playwright/test`), `tsx`.

**Spec:** `docs/superpowers/specs/2026-09-12-fase-v-identidade-visual-design.md` (Blocos A e B). Mockups aprovados em `docs/superpowers/specs/assets/2026-09-12-fase-v/` — em especial `navegacao-n1.html` e `temas-petroleo-gelo.html`.

## Global Constraints

- **Escuro Petróleo é o padrão**; claro Gelo é opcional. Valor ausente/inválido de tema = `dark`.
- **Valores exatos dos tokens** (spec A.1, já com a correção de contraste do Gelo):

  | token | dark | light |
  |---|---|---|
  | fundo | `#09191a` | `#f3f6f5` |
  | navegacao | `#071415` | `#e8eeec` |
  | superficie | `#0f2627` | `#ffffff` |
  | superficie-2 | `#123233` | `#dde9e6` |
  | foco | `#1a4a49` | `#c3e0d9` |
  | linha | `#13292a` | `#d3dedb` |
  | linha-forte | `#1d3d3d` | `#c3d1ce` |
  | texto-forte | `#f3f8f7` | `#0d1b1a` |
  | texto | `#dfece9` | `#1d2d2b` |
  | texto-suave | `#8fb0aa` | `#4a6460` |
  | texto-apagado | `#4f7a75` | `#7f9591` |
  | destaque | `#e9d9b0` | `#0f766e` |
  | sobre-destaque | `#09191a` | `#ffffff` |
  | sobre-etiqueta | `#ffffff` | `#ffffff` |
  | ok | `#1f7a74` | `#0f766e` |
  | aviso | `#d8a23c` | `#964607` |
  | alerta | `#f08a6a` | `#a8380a` |
  | grafico-1…5 | `#e9d9b0` `#3aa597` `#9cc7bf` `#f08a6a` `#6b9a94` | `#0f766e` `#b45309` `#4a6460` `#a8380a` `#5b8f88` |

  `sobre-etiqueta` é um acréscimo desta sub-fase à tabela da spec: texto branco sobre as cores de etiqueta escolhidas pelo usuário (dado, não tema).
- **Regras visuais (spec A.2):** sem gradiente, brilho, sombra decorativa ou pílula; raio de canto de 0 a 4px; estrutura por linhas de 1px; todo número em JetBrains Mono com `tabular-nums`; rótulo de seção em mono caixa-alta `tracking-[0.12em]` `text-texto-apagado`; ícones de traço (lucide). **Nunca texto sobre `ok`** (3,5:1 no escuro): `ok` é só friso/marcador. **Sobre `foco`, só `texto-forte` e `texto`.**
- **Server Actions** retornam `ActionResult<T>` (`src/server/action-result.ts`), nunca `throw` para o chamador; o componente verifica `result.ok`.
- **`'use server'` nunca divide arquivo com exportação não-action:** funções puras em `nome.ts` (`algoWithClient(supabase, ...)`), actions em `nome.actions.ts`.
- **Multi-tenant só por RLS.** Testes de isolamento sempre com dois usuários reais em duas organizações reais, contra o Supabase local.
- **Suíte roda contra o Supabase LOCAL** (`.env.test`, Docker/Colima). `npm run seed` e `.env.local` apontam para a NUVEM — nunca rodar nesta sub-fase.
- **Subagentes:** `npm run build` e `npm run test` completos sempre como chamada Bash **bloqueante** com `timeout: 600000`. Nunca `run_in_background`, nunca monitor.
- **Next 16 difere do conhecido:** antes de usar qualquer API do Next, conferir em `node_modules/next/dist/docs/`. Já verificado para este plano: `cookies()` é assíncrona; ler cookie em layout torna a rota dinâmica (aceito — as rotas do app já dependem de sessão); `cookies().set` só funciona em Server Function ou Route Handler.
- **Lint:** `npm run lint` não pode ganhar erro novo. Os 5 erros `react-hooks/set-state-in-effect` pré-existentes (`calendar-client`, `new-conversation-dialog` ×2, `goal-form-dialog`, `team-form-dialog`) continuam fora de escopo.
- **Branch:** `fase-v1-identidade-fundacao`, criada a partir de `master` com consentimento do usuário (Task 0).
- Commits terminam com `Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>`.

## Decisões deste plano além da spec

Tomadas ao investigar o código em 2026-09-12; o revisor deve tratá-las como decididas, não como desvio:

1. **Gráficos não são editados.** A spec pedia que os 4 arquivos de `recharts` lessem `var(--grafico-N)`; eles já leem `var(--chart-N)`, e o `globals.css` aponta `--chart-N` para `--grafico-N`. Mesmo efeito, zero arquivos tocados.
2. **Primitivos herdam via variáveis do shadcn** (`--primary`, `--muted`, `--input`…) apontadas para os tokens, com ajuste de raio e variantes; não são reescritos do zero.
3. **Não há casos ambíguos de verdade na conversão.** O inventário mostrou que os 8 `bg-gray-50` são todos bloco secundário e que só 3 `text-white` não têm fundo de ação na mesma linha (2 chips de etiqueta e o horário da mensagem enviada). Por isso a tabela é determinística (`hover:bg-gray-50 → hover:bg-superficie-2` inclusive) e esses 3 são resolvidos à mão na Task 6.
4. **`text-gray-400 → text-texto-suave`**, não `texto-apagado`: era usado em texto de apoio legível, e `texto-apagado` não passa 4,5:1.
5. **Token extra `sobre-etiqueta`** (branco nos dois temas) para os chips com cor escolhida pelo usuário.
6. **`rounded-full → rounded-sm`** entra na tabela (spec A.2: sem pílula).
7. **Nova regra de contraste:** nunca texto sobre `ok` (3,5:1 no escuro).

## File Structure

| arquivo | responsabilidade |
|---|---|
| `src/lib/theme/tokens.ts` (novo) | fonte única: nomes, temas e valores dos tokens |
| `src/lib/theme/contrast.ts` (novo) | `contrastRatio(hexA, hexB)` puro (WCAG 2.x) |
| `src/lib/theme/theme.ts` (novo) | `THEME_COOKIE`, `isTheme`, `parseTheme` — importável no cliente |
| `src/app/globals.css` (reescrito) | variáveis CSS por tema, mapeamento shadcn → tokens, utilitários Tailwind |
| `src/app/layout.tsx` | lê o cookie e renderiza `<html data-theme>` |
| `supabase/migrations/20260912120000_profiles_ui_theme.sql` (novo) | coluna `profiles.ui_theme` |
| `src/types/database.types.ts` | `ui_theme` no tipo de `profiles` |
| `src/server/theme.ts` (novo) | `getUserThemeWithClient`, `setUserThemeWithClient` |
| `src/server/theme.actions.ts` (novo) | Server Action `setTheme` (grava perfil + cookie) |
| `src/components/theme/theme-sync.tsx` (novo) | alinha cookie/atributo ao perfil depois do login |
| `src/components/theme/theme-toggle.tsx` (novo) | seletor Escuro/Claro |
| `src/components/ui/*.tsx` (11) | primitivos com raio ≤4px e variantes da marca |
| `src/components/layout/nav-items.ts` | grupos Vendas / Atendimento / Gestão |
| `src/server/nav-counters.ts` (novo) | contadores da barra lateral |
| `src/components/layout/sidebar.tsx` | casca N1 |
| `src/components/layout/header.tsx` | barra de topo nova |
| `src/app/(app)/layout.tsx` | liga casca, contadores e `ThemeSync` |
| `scripts/color-classes/map.ts` (novo) | tabela de equivalência classe antiga → token |
| `scripts/color-classes/convert.ts` (novo) | conversor puro `convertSource(source)` |
| `scripts/convert-color-classes.ts` (novo) | CLI que percorre `src/` |
| `tailwind.config.ts` | escalas antigas removidas no fim |
| `scripts/capture-screens.ts` (novo) | 32 rotas × 2 temas em PNG + galeria |

---

### Task 0: Preparar ambiente e branch

**Files:** nenhum arquivo de código.

- [ ] **Step 1: Pedir consentimento para a branch**

Perguntar ao usuário: "Crio a branch `fase-v1-identidade-fundacao` a partir de `master` para a V.1, como fizemos na 9.1?" Só seguir com "sim". Se recusar, trabalhar em `master`.

- [ ] **Step 2: Criar a branch**

```bash
git checkout master && git status --short   # precisa estar limpo
git checkout -b fase-v1-identidade-fundacao
```

- [ ] **Step 3: Subir a stack local do Supabase**

```bash
colima start
npx supabase start
```
Expected: `supabase start` termina listando `API URL: http://127.0.0.1:54321`.

- [ ] **Step 4: Linha de base da suíte**

Run (Bash bloqueante, `timeout: 600000`): `npm run test`
Expected: todos passam. Anotar o número de arquivos/testes para comparar no fim. Se algo falhar **antes** de qualquer mudança, parar e reportar — não é regressão desta fase.

---

### Task 1: Tokens e temas no CSS

**Files:**
- Create: `src/lib/theme/tokens.ts`, `src/lib/theme/contrast.ts`, `src/lib/theme/theme.ts`
- Modify: `src/app/globals.css` (reescrita completa), `src/app/layout.tsx`
- Test: `tests/unit/theme-tokens.test.ts` (novo)

**Interfaces:**
- Produces: `THEMES`, `type Theme = 'dark' | 'light'`, `TOKEN_NAMES`, `type TokenName`, `TOKENS: Record<Theme, Record<TokenName, string>>` (tokens.ts); `contrastRatio(a: string, b: string): number` (contrast.ts); `THEME_COOKIE = 'ef_theme'`, `DEFAULT_THEME: Theme = 'dark'`, `isTheme(v: unknown): v is Theme`, `parseTheme(v: string | undefined | null): Theme` (theme.ts). Classes Tailwind `bg-fundo`, `bg-navegacao`, `bg-superficie`, `bg-superficie-2`, `bg-foco`, `border-linha`, `border-linha-forte`, `text-texto-forte`, `text-texto`, `text-texto-suave`, `text-texto-apagado`, `bg-destaque`, `text-destaque`, `text-sobre-destaque`, `text-sobre-etiqueta`, `bg-ok`, `text-ok`, `text-aviso`, `bg-alerta`, `text-alerta` (e todos os prefixos `bg-/text-/border-/divide-/fill-/stroke-/ring-` para cada token).
- Nesta task as classes antigas (`gray-*`, `accent`, `danger-*`…) **continuam funcionando**; só somem na Task 7.

- [ ] **Step 1: Escrever o teste que falha**

`tests/unit/theme-tokens.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { THEMES, TOKEN_NAMES, TOKENS } from '@/lib/theme/tokens'
import { contrastRatio } from '@/lib/theme/contrast'
import { parseTheme, isTheme } from '@/lib/theme/theme'

const css = readFileSync(path.resolve(__dirname, '../../src/app/globals.css'), 'utf8')

function cssBlock(selector: string): string {
  const start = css.indexOf(selector)
  if (start === -1) throw new Error(`bloco ${selector} não encontrado no globals.css`)
  const open = css.indexOf('{', start)
  const close = css.indexOf('}', open)
  return css.slice(open + 1, close)
}

function cssValue(block: string, token: string): string | null {
  const match = block.match(new RegExp(`--${token}:\\s*(#[0-9a-fA-F]{6})\\s*;`))
  return match ? match[1].toLowerCase() : null
}

describe('contrastRatio', () => {
  it('bate com os valores de referência do WCAG', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1)
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5)
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 2)
  })
})

describe('tokens de tema', () => {
  it('cada tema define todos os tokens com hex de 6 dígitos', () => {
    for (const theme of THEMES) {
      for (const name of TOKEN_NAMES) {
        expect(TOKENS[theme][name], `${theme}.${name}`).toMatch(/^#[0-9a-f]{6}$/)
      }
    }
  })

  it('o globals.css tem exatamente os mesmos valores do tokens.ts nos dois temas', () => {
    const blocks = { dark: cssBlock(':root[data-theme="dark"]'), light: cssBlock(':root[data-theme="light"]') }
    for (const theme of THEMES) {
      for (const name of TOKEN_NAMES) {
        expect(cssValue(blocks[theme], name), `--${name} em ${theme}`).toBe(TOKENS[theme][name])
      }
    }
  })

  it('o escuro é o padrão quando não há data-theme', () => {
    expect(css).toMatch(/:root,\s*:root\[data-theme="dark"\]\s*\{/)
  })

  describe.each(THEMES)('contraste no tema %s', (theme) => {
    const t = TOKENS[theme]
    const TEXTOS = ['texto-forte', 'texto', 'texto-suave', 'aviso', 'alerta'] as const
    const FUNDOS = ['fundo', 'navegacao', 'superficie', 'superficie-2'] as const

    it.each(TEXTOS.flatMap((texto) => FUNDOS.map((fundo) => [texto, fundo] as const)))(
      '%s sobre %s passa 4,5:1', (texto, fundo) => {
        expect(contrastRatio(t[texto], t[fundo])).toBeGreaterThanOrEqual(4.5)
      })

    it.each(['texto-forte', 'texto'] as const)('%s sobre foco passa 4,5:1', (texto) => {
      expect(contrastRatio(t[texto], t.foco)).toBeGreaterThanOrEqual(4.5)
    })

    it('destaque como texto sobre fundo e superficie passa 4,5:1', () => {
      expect(contrastRatio(t.destaque, t.fundo)).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(t.destaque, t.superficie)).toBeGreaterThanOrEqual(4.5)
    })

    it('sobre-destaque passa 4,5:1 sobre destaque e sobre alerta', () => {
      expect(contrastRatio(t['sobre-destaque'], t.destaque)).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(t['sobre-destaque'], t.alerta)).toBeGreaterThanOrEqual(4.5)
    })

    it.each(['grafico-1', 'grafico-2', 'grafico-3', 'grafico-4', 'grafico-5'] as const)(
      '%s passa 3:1 sobre fundo e superficie', (g) => {
        expect(contrastRatio(t[g], t.fundo)).toBeGreaterThanOrEqual(3)
        expect(contrastRatio(t[g], t.superficie)).toBeGreaterThanOrEqual(3)
      })
  })
})

describe('parseTheme', () => {
  it('aceita dark e light e cai no escuro para qualquer outra coisa', () => {
    expect(parseTheme('light')).toBe('light')
    expect(parseTheme('dark')).toBe('dark')
    expect(parseTheme(undefined)).toBe('dark')
    expect(parseTheme('LIGHT')).toBe('dark')
    expect(parseTheme('')).toBe('dark')
    expect(isTheme('light')).toBe(true)
    expect(isTheme(3)).toBe(false)
  })
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/theme-tokens.test.ts`
Expected: FAIL — `Cannot find module '@/lib/theme/tokens'`.

- [ ] **Step 3: Criar `src/lib/theme/tokens.ts`**

```ts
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
```

- [ ] **Step 4: Criar `src/lib/theme/contrast.ts`**

```ts
function channel(value: number): number {
  const c = value / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function luminance(hex: string): number {
  const h = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((i) => channel(parseInt(h.slice(i, i + 2), 16)))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Razão de contraste WCAG 2.x entre duas cores hex de 6 dígitos (1 a 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
```

- [ ] **Step 5: Criar `src/lib/theme/theme.ts`**

```ts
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
```

- [ ] **Step 6: Reescrever `src/app/globals.css`**

Substituir o arquivo inteiro por:

```css
@import "tailwindcss";
@import "tw-animate-css";
@import "shadcn/tailwind.css";

/* A variante `dark:` dos primitivos do shadcn passa a seguir o atributo de tema (Fase V). */
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));

@theme inline {
  --font-sans: var(--font-manrope);
  --font-mono: var(--font-jetbrains-mono);
  --font-heading: var(--font-sans);

  /* Tokens semânticos da Fase V — fonte: src/lib/theme/tokens.ts */
  --color-fundo: var(--fundo);
  --color-navegacao: var(--navegacao);
  --color-superficie: var(--superficie);
  --color-superficie-2: var(--superficie-2);
  --color-foco: var(--foco);
  --color-linha: var(--linha);
  --color-linha-forte: var(--linha-forte);
  --color-texto-forte: var(--texto-forte);
  --color-texto: var(--texto);
  --color-texto-suave: var(--texto-suave);
  --color-texto-apagado: var(--texto-apagado);
  --color-destaque: var(--destaque);
  --color-sobre-destaque: var(--sobre-destaque);
  --color-sobre-etiqueta: var(--sobre-etiqueta);
  --color-ok: var(--ok);
  --color-aviso: var(--aviso);
  --color-alerta: var(--alerta);
  --color-grafico-1: var(--grafico-1);
  --color-grafico-2: var(--grafico-2);
  --color-grafico-3: var(--grafico-3);
  --color-grafico-4: var(--grafico-4);
  --color-grafico-5: var(--grafico-5);

  /* Variáveis do shadcn (primitivos em src/components/ui) apontando para os tokens. */
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-destructive: var(--destructive);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-chart-1: var(--chart-1);
  --color-chart-2: var(--chart-2);
  --color-chart-3: var(--chart-3);
  --color-chart-4: var(--chart-4);
  --color-chart-5: var(--chart-5);
  --color-sidebar: var(--sidebar);
  --color-sidebar-foreground: var(--sidebar-foreground);
  --color-sidebar-primary: var(--sidebar-primary);
  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);
  --color-sidebar-accent: var(--sidebar-accent);
  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);
  --color-sidebar-border: var(--sidebar-border);
  --color-sidebar-ring: var(--sidebar-ring);

  /* TEMPORÁRIO até a Task 7: `accent` ainda é a cor da marca para as telas não convertidas. */
  --color-accent: #0f766e;
  --color-accent-foreground: #ffffff;
  --color-accent-hover: #0c5f58;
  --color-accent-press: #0a4f49;
  --color-accent-soft: #edf5f3;

  /* Raio de canto: 0 a 4px (spec A.2). */
  --radius-sm: 2px;
  --radius-md: 3px;
  --radius-lg: 4px;
  --radius-xl: 4px;
  --radius-2xl: 4px;
  --radius-3xl: 4px;
  --radius-4xl: 4px;
  --radius-pill: 999px;
}

:root,
:root[data-theme="dark"] {
  --fundo: #09191a;
  --navegacao: #071415;
  --superficie: #0f2627;
  --superficie-2: #123233;
  --foco: #1a4a49;
  --linha: #13292a;
  --linha-forte: #1d3d3d;
  --texto-forte: #f3f8f7;
  --texto: #dfece9;
  --texto-suave: #8fb0aa;
  --texto-apagado: #4f7a75;
  --destaque: #e9d9b0;
  --sobre-destaque: #09191a;
  --sobre-etiqueta: #ffffff;
  --ok: #1f7a74;
  --aviso: #d8a23c;
  --alerta: #f08a6a;
  --grafico-1: #e9d9b0;
  --grafico-2: #3aa597;
  --grafico-3: #9cc7bf;
  --grafico-4: #f08a6a;
  --grafico-5: #6b9a94;
  color-scheme: dark;
}

:root[data-theme="light"] {
  --fundo: #f3f6f5;
  --navegacao: #e8eeec;
  --superficie: #ffffff;
  --superficie-2: #dde9e6;
  --foco: #c3e0d9;
  --linha: #d3dedb;
  --linha-forte: #c3d1ce;
  --texto-forte: #0d1b1a;
  --texto: #1d2d2b;
  --texto-suave: #4a6460;
  --texto-apagado: #7f9591;
  --destaque: #0f766e;
  --sobre-destaque: #ffffff;
  --sobre-etiqueta: #ffffff;
  --ok: #0f766e;
  --aviso: #964607;
  --alerta: #a8380a;
  --grafico-1: #0f766e;
  --grafico-2: #b45309;
  --grafico-3: #4a6460;
  --grafico-4: #a8380a;
  --grafico-5: #5b8f88;
  color-scheme: light;
}

/* Mapeamento shadcn → tokens (vale para os dois temas porque só referencia variáveis). */
:root {
  --background: var(--fundo);
  --foreground: var(--texto);
  --card: var(--superficie);
  --card-foreground: var(--texto);
  --popover: var(--superficie);
  --popover-foreground: var(--texto);
  --primary: var(--destaque);
  --primary-foreground: var(--sobre-destaque);
  --secondary: var(--superficie-2);
  --secondary-foreground: var(--texto-forte);
  --muted: var(--superficie-2);
  --muted-foreground: var(--texto-suave);
  --destructive: var(--alerta);
  --border: var(--linha);
  --input: var(--linha-forte);
  --ring: var(--destaque);
  --chart-1: var(--grafico-1);
  --chart-2: var(--grafico-2);
  --chart-3: var(--grafico-3);
  --chart-4: var(--grafico-4);
  --chart-5: var(--grafico-5);
  --sidebar: var(--navegacao);
  --sidebar-foreground: var(--texto-suave);
  --sidebar-primary: var(--destaque);
  --sidebar-primary-foreground: var(--sobre-destaque);
  --sidebar-accent: var(--superficie);
  --sidebar-accent-foreground: var(--texto-forte);
  --sidebar-border: var(--linha);
  --sidebar-ring: var(--destaque);
  --radius: 0.25rem;
}

@layer base {
  * {
    @apply border-border outline-ring/50;
  }
  html {
    @apply font-sans;
  }
  body {
    background-color: var(--fundo);
    color: var(--texto);
  }
}

/*
 * TEMPORÁRIO até a Task 7: escalas antigas (gray, teal, success, danger, warning) ainda usadas
 * pelas telas não convertidas. Vêm do tailwind.config.ts via @config.
 */
@config "../../tailwind.config.ts";

:root {
  --color-gray-0: #ffffff;
  --color-gray-25: #fafbfa;
  --color-gray-50: #f6f7f6;
  --color-gray-100: #edefee;
  --color-gray-200: #dce1e0;
  --color-gray-300: #c3cac8;
  --color-gray-400: #98a1a0;
  --color-gray-500: #6e7877;
  --color-gray-600: #5b6568;
  --color-gray-700: #3c4446;
  --color-gray-800: #242a2c;
  --color-gray-900: #14181a;
  --color-gray-950: #0e1113;
  --color-success-50: #e9f5ee;
  --color-success-600: #157f4c;
  --color-success-700: #11623b;
  --color-danger-50: #fdecea;
  --color-danger-600: #b42318;
  --color-danger-700: #8f1c13;
  --color-warning-50: #fdf3e3;
  --color-warning-600: #b45309;
  --color-warning-700: #8f4107;
}
```

- [ ] **Step 7: Rodar o teste de tokens**

Run: `npx vitest run tests/unit/theme-tokens.test.ts`
Expected: PASS em todos os casos.

- [ ] **Step 8: Layout raiz lê o cookie**

Substituir `src/app/layout.tsx` por:

```tsx
import { cookies } from 'next/headers'
import { Manrope, JetBrains_Mono } from 'next/font/google'
import { parseTheme, THEME_COOKIE } from '@/lib/theme/theme'
import './globals.css'

const manrope = Manrope({ subsets: ['latin'], variable: '--font-manrope' })
const jetbrainsMono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-jetbrains-mono' })

export const metadata = { title: 'EasyFunnel CRM' }

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Ler o cookie no servidor faz a página já nascer no tema certo, sem piscar do claro para o
  // escuro. Custo aceito: o layout raiz vira dinâmico (as rotas do app já dependem de sessão).
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value)

  return (
    <html
      lang="pt-BR"
      data-theme={theme}
      suppressHydrationWarning
      className={`${manrope.variable} ${jetbrainsMono.variable} font-sans`}
    >
      <body>{children}</body>
    </html>
  )
}
```

`suppressHydrationWarning` existe porque o `ThemeSync` (Task 2) pode trocar `data-theme` no cliente.

- [ ] **Step 9: Verificar tipos, build e o teste antigo de tokens**

Run: `npx tsc --noEmit`
Expected: sem erros.

Run: `npx vitest run tests/unit/design-tokens.test.ts tests/unit/theme-tokens.test.ts`
Expected: PASS (o teste antigo continua passando porque `tailwind.config.ts` ainda não mudou).

Run (bloqueante, `timeout: 600000`): `npm run build`
Expected: build conclui. Se o Next reclamar de `cookies()` no layout raiz, ler `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/cookies.md` e a mensagem citada, e reportar antes de contornar.

- [ ] **Step 10: Commit**

```bash
git add src/lib/theme src/app/globals.css src/app/layout.tsx tests/unit/theme-tokens.test.ts
git commit -m "feat(tema): tokens Petroleo/Gelo com fonte unica, contraste testado e data-theme no layout raiz

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 2: Persistência e troca de tema

**Files:**
- Create: `supabase/migrations/20260912120000_profiles_ui_theme.sql`, `src/server/theme.ts`, `src/server/theme.actions.ts`, `src/components/theme/theme-sync.tsx`, `src/components/theme/theme-toggle.tsx`
- Modify: `src/types/database.types.ts` (bloco `profiles`, linhas ~1802-1825), `src/app/(app)/settings/page.tsx`
- Test: `tests/integration/profile-theme.test.ts` (novo), `tests/unit/theme-toggle.test.tsx` (novo)

**Interfaces:**
- Consumes: `Theme`, `isTheme`, `parseTheme`, `THEME_COOKIE`, `THEME_COOKIE_MAX_AGE` (Task 1).
- Produces: `getUserThemeWithClient(supabase: SupabaseClient<Database>, userId: string): Promise<Theme>`; `setUserThemeWithClient(supabase: SupabaseClient<Database>, userId: string, theme: Theme): Promise<void>` (lança `Error('Não foi possível salvar o tema.')` se nenhuma linha foi atualizada); Server Action `setTheme(theme: Theme): Promise<ActionResult<Theme>>`; `<ThemeSync theme={Theme} />`; `<ThemeToggle initialTheme={Theme} />`.

- [ ] **Step 1: Migration**

`supabase/migrations/20260912120000_profiles_ui_theme.sql`:

```sql
-- Fase V.1: tema da interface escolhido por usuário (spec 2026-09-12, A.3).
-- Aditiva: nenhuma linha existente muda de significado; todos começam no escuro (padrão).
-- A escrita usa a policy "profiles_update_self" que já existe (id = auth.uid()).
alter table profiles
  add column ui_theme text not null default 'dark'
  check (ui_theme in ('dark', 'light'));
```

Run: `npx supabase db reset`
Expected: reaplica todas as migrations sem erro.

- [ ] **Step 2: Tipo gerado**

Em `src/types/database.types.ts`, no bloco `profiles`, acrescentar `ui_theme` em ordem alfabética nos três objetos (depois de `id`):

```ts
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string
          full_name: string | null
          id: string
          ui_theme: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          ui_theme?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          ui_theme?: string
        }
        Relationships: []
      }
```

- [ ] **Step 3: Teste de integração que falha**

`tests/integration/profile-theme.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { getUserThemeWithClient, setUserThemeWithClient } from '@/server/theme'
import { takeIdentity, adminClient } from '../helpers/supabase'

describe('profiles.ui_theme', () => {
  it('começa no escuro e o próprio usuário troca para claro e volta', async () => {
    const identity = await takeIdentity()
    await adminClient().from('profiles').update({ ui_theme: 'dark' }).eq('id', identity.id)

    expect(await getUserThemeWithClient(identity.client, identity.id)).toBe('dark')
    await setUserThemeWithClient(identity.client, identity.id, 'light')
    expect(await getUserThemeWithClient(identity.client, identity.id)).toBe('light')
    await setUserThemeWithClient(identity.client, identity.id, 'dark')
    expect(await getUserThemeWithClient(identity.client, identity.id)).toBe('dark')
  })

  it('um usuário não consegue trocar o tema de outro, mesmo chamando a API direto', async () => {
    const a = await takeIdentity()
    const b = await takeIdentity()
    await adminClient().from('profiles').update({ ui_theme: 'dark' }).eq('id', b.id)

    await expect(setUserThemeWithClient(a.client, b.id, 'light')).rejects.toThrow('Não foi possível salvar o tema.')
    const { data } = await adminClient().from('profiles').select('ui_theme').eq('id', b.id).single()
    expect(data!.ui_theme).toBe('dark')
  })

  it('o banco recusa valor de tema inválido', async () => {
    const identity = await takeIdentity()
    const { error } = await identity.client.from('profiles').update({ ui_theme: 'roxo' }).eq('id', identity.id)
    expect(error?.code).toBe('23514')
  })
})
```

Run: `npx vitest run tests/integration/profile-theme.test.ts`
Expected: FAIL — `Cannot find module '@/server/theme'`.

- [ ] **Step 4: Implementar `src/server/theme.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { parseTheme, type Theme } from '@/lib/theme/theme'

export async function getUserThemeWithClient(supabase: SupabaseClient<Database>, userId: string): Promise<Theme> {
  const { data, error } = await supabase.from('profiles').select('ui_theme').eq('id', userId).maybeSingle()
  if (error) console.error('[theme] leitura do tema falhou:', error)
  return parseTheme(data?.ui_theme)
}

export async function setUserThemeWithClient(
  supabase: SupabaseClient<Database>, userId: string, theme: Theme,
): Promise<void> {
  // `.select('id')` porque a RLS bloqueia em silêncio: sem linha devolvida, não houve escrita.
  const { data, error } = await supabase.from('profiles').update({ ui_theme: theme }).eq('id', userId).select('id')
  if (error || !data || data.length === 0) throw new Error('Não foi possível salvar o tema.')
}
```

Run: `npx vitest run tests/integration/profile-theme.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 5: Server Action `src/server/theme.actions.ts`**

```ts
'use server'

import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { isTheme, THEME_COOKIE, THEME_COOKIE_MAX_AGE, type Theme } from '@/lib/theme/theme'
import { setUserThemeWithClient } from './theme'
import type { ActionResult } from './action-result'

export async function setTheme(theme: Theme): Promise<ActionResult<Theme>> {
  if (!isTheme(theme)) return { ok: false, message: 'Tema inválido.' }
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { ok: false, message: 'Sua sessão expirou. Entre de novo.' }
    await setUserThemeWithClient(supabase, user.id, theme)
    ;(await cookies()).set(THEME_COOKIE, theme, { path: '/', maxAge: THEME_COOKIE_MAX_AGE, sameSite: 'lax' })
    return { ok: true, data: theme }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 6: Teste do seletor que falha**

`tests/unit/theme-toggle.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ThemeToggle } from '@/components/theme/theme-toggle'

vi.mock('@/server/theme.actions', () => ({ setTheme: vi.fn() }))

describe('ThemeToggle', () => {
  beforeEach(() => { document.documentElement.dataset.theme = 'dark' })

  it('aplica o claro na hora e salva', async () => {
    const { setTheme } = await import('@/server/theme.actions')
    vi.mocked(setTheme).mockResolvedValue({ ok: true, data: 'light' })
    render(<ThemeToggle initialTheme="dark" />)
    await userEvent.click(screen.getByRole('radio', { name: 'Claro' }))
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(setTheme).toHaveBeenCalledWith('light')
    expect(screen.getByRole('radio', { name: 'Claro' })).toBeChecked()
  })

  it('volta ao tema anterior e mostra a mensagem quando a action falha', async () => {
    const { setTheme } = await import('@/server/theme.actions')
    vi.mocked(setTheme).mockResolvedValue({ ok: false, message: 'Não foi possível salvar o tema.' })
    render(<ThemeToggle initialTheme="dark" />)
    await userEvent.click(screen.getByRole('radio', { name: 'Claro' }))
    expect(await screen.findByText('Não foi possível salvar o tema.')).toBeInTheDocument()
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(screen.getByRole('radio', { name: 'Escuro' })).toBeChecked()
  })
})
```

Run: `npx vitest run tests/unit/theme-toggle.test.tsx`
Expected: FAIL — módulo `@/components/theme/theme-toggle` não existe.

- [ ] **Step 7: `src/components/theme/theme-toggle.tsx`**

```tsx
'use client'

import { useState } from 'react'
import { setTheme } from '@/server/theme.actions'
import type { Theme } from '@/lib/theme/theme'

const OPTIONS: { value: Theme; label: string }[] = [
  { value: 'dark', label: 'Escuro' },
  { value: 'light', label: 'Claro' },
]

export function ThemeToggle({ initialTheme }: { initialTheme: Theme }) {
  const [theme, setCurrent] = useState<Theme>(initialTheme)
  const [error, setError] = useState('')

  async function choose(next: Theme) {
    if (next === theme) return
    const previous = theme
    setCurrent(next)
    setError('')
    document.documentElement.dataset.theme = next
    const result = await setTheme(next)
    if (!result.ok) {
      setCurrent(previous)
      document.documentElement.dataset.theme = previous
      setError(result.message)
    }
  }

  return (
    <div>
      <div role="radiogroup" aria-label="Tema da interface" className="inline-flex border border-linha-forte">
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={theme === option.value}
            onClick={() => choose(option.value)}
            className={
              theme === option.value
                ? 'bg-destaque px-3 py-1.5 text-sm font-bold text-sobre-destaque'
                : 'px-3 py-1.5 text-sm font-semibold text-texto-suave hover:text-texto-forte'
            }
          >
            {option.label}
          </button>
        ))}
      </div>
      {error && <p className="mt-1 text-xs text-alerta">{error}</p>}
    </div>
  )
}
```

Run: `npx vitest run tests/unit/theme-toggle.test.tsx`
Expected: PASS.

- [ ] **Step 8: `src/components/theme/theme-sync.tsx`**

```tsx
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
```

- [ ] **Step 9: Seção "Aparência" em Configurações**

Em `src/app/(app)/settings/page.tsx`, importar e renderizar a seção logo depois da primeira `<section>` (nome da organização):

```tsx
import { ThemeToggle } from '@/components/theme/theme-toggle'
import { getUserThemeWithClient } from '@/server/theme'
```

Dentro de `SettingsPage`, depois de `const { data: { user } } = ...`:

```tsx
  const theme = await getUserThemeWithClient(supabase, user!.id)
```

E no JSX, após a primeira `</section>`:

```tsx
      <section>
        <h2 className="mb-3 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-texto-apagado">Aparência</h2>
        <ThemeToggle initialTheme={theme} />
      </section>
```

(O `ThemeSync` e o atalho no menu do usuário entram na Task 4, junto com a casca.)

- [ ] **Step 10: Verificar**

Run: `npx tsc --noEmit && npx vitest run tests/integration/profile-theme.test.ts tests/unit/theme-toggle.test.tsx`
Expected: sem erros de tipo; 5 testes passando.

- [ ] **Step 11: Commit**

```bash
git add supabase/migrations/20260912120000_profiles_ui_theme.sql src/types/database.types.ts src/server/theme.ts src/server/theme.actions.ts src/components/theme src/app/\(app\)/settings/page.tsx tests/integration/profile-theme.test.ts tests/unit/theme-toggle.test.tsx
git commit -m "feat(tema): tema salvo em profiles.ui_theme com troca em Configuracoes

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 3: Primitivos

**Files:**
- Modify: `src/components/ui/button.tsx`, `input.tsx`, `textarea.tsx`, `select.tsx`, `dialog.tsx`, `dropdown-menu.tsx`, `popover.tsx`, `command.tsx`, `avatar.tsx`, `input-group.tsx`, `chart.tsx`
- Test: `tests/unit/ui-primitives.test.tsx` (novo)

**Interfaces:**
- Consumes: variáveis shadcn mapeadas na Task 1 (`bg-primary` = destaque, `border-input` = linha-forte, `bg-muted` = superficie-2, `text-destructive` = alerta, `ring` = destaque) e utilitários de token.
- Produces: `Button` com variantes `default` (principal), `outline` (secundário), `ghost`, `destructive` (perigo), `secondary`, `link` — **mesmos nomes de hoje**, para nenhum chamador quebrar.

- [ ] **Step 1: Teste que falha**

`tests/unit/ui-primitives.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'

const PILULA_OU_RAIO_GRANDE = /\brounded-(full|xl|2xl|3xl|4xl|\[)/

describe('primitivos na pele da Fase V', () => {
  it('botão principal usa destaque e nenhum raio grande', () => {
    render(<Button>Salvar</Button>)
    const cls = screen.getByRole('button', { name: 'Salvar' }).className
    expect(cls).toContain('bg-destaque')
    expect(cls).toContain('text-sobre-destaque')
    expect(cls).not.toMatch(PILULA_OU_RAIO_GRANDE)
  })

  it('botão secundário é contorno em linha-forte', () => {
    render(<Button variant="outline">Cancelar</Button>)
    const cls = screen.getByRole('button', { name: 'Cancelar' }).className
    expect(cls).toContain('border-linha-forte')
    expect(cls).not.toContain('bg-destaque')
  })

  it('botão de perigo usa alerta', () => {
    render(<Button variant="destructive">Excluir</Button>)
    expect(screen.getByRole('button', { name: 'Excluir' }).className).toContain('text-alerta')
  })

  it('campo usa superficie e linha-forte, sem raio grande', () => {
    render(<Input aria-label="Nome" />)
    const cls = screen.getByLabelText('Nome').className
    expect(cls).toContain('bg-superficie')
    expect(cls).toContain('border-linha-forte')
    expect(cls).not.toMatch(PILULA_OU_RAIO_GRANDE)
  })

  it('avatar é quadrado', () => {
    const { container } = render(<Avatar><AvatarFallback>MA</AvatarFallback></Avatar>)
    expect(container.innerHTML).not.toContain('rounded-full')
  })
})
```

Run: `npx vitest run tests/unit/ui-primitives.test.tsx`
Expected: FAIL (botão ainda usa `bg-primary`/`rounded-lg`, avatar `rounded-full`).

- [ ] **Step 2: `button.tsx` — trocar só a string base e as variantes do `cva`**

```ts
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-sm border border-transparent bg-clip-padding text-sm font-semibold whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-2 focus-visible:ring-destaque/60 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-alerta [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-destaque text-sobre-destaque font-bold hover:bg-destaque/90",
        outline:
          "border-linha-forte bg-transparent text-texto hover:bg-superficie-2 hover:text-texto-forte aria-expanded:bg-superficie-2",
        secondary:
          "bg-superficie-2 text-texto-forte hover:bg-foco aria-expanded:bg-foco",
        ghost:
          "text-texto-suave hover:bg-superficie-2 hover:text-texto-forte aria-expanded:bg-superficie-2",
        destructive:
          "border-alerta/40 bg-transparent text-alerta hover:bg-alerta/10 focus-visible:ring-alerta/40",
        link: "text-destaque underline-offset-4 hover:underline",
      },
      size: {
        default: "h-8 gap-1.5 px-3 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 px-2 text-xs has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 px-2.5 text-[0.8rem] has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-3.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        icon: "size-8",
        "icon-xs": "size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-7",
        "icon-lg": "size-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)
```

O restante do arquivo (função `Button`, exports) não muda.

- [ ] **Step 3: `input.tsx` e `textarea.tsx`**

`input.tsx`, string de classe:

```ts
"h-8 w-full min-w-0 rounded-sm border border-linha-forte bg-superficie px-2.5 py-1 text-base text-texto-forte transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-texto-forte placeholder:text-texto-apagado focus-visible:border-destaque focus-visible:ring-2 focus-visible:ring-destaque/30 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-alerta aria-invalid:ring-2 aria-invalid:ring-alerta/20 md:text-sm"
```

Em `textarea.tsx`, trocar a string de classe pelo mesmo conjunto, substituindo `h-8` por `min-h-16` e removendo os três `file:*`. Abrir o arquivo antes de editar e preservar atributos/props que não são classe.

- [ ] **Step 4: Demais primitivos — regra de troca, arquivo por arquivo**

Abrir cada arquivo e aplicar, **apenas nas strings de classe**:

| encontrado | trocar por |
|---|---|
| `rounded-lg`, `rounded-xl`, `rounded-2xl`, `rounded-md` e `rounded-[...]` | `rounded-sm` |
| `rounded-full` | `rounded-sm` |
| `bg-popover` / `text-popover-foreground` | manter (já apontam para `superficie`/`texto`) |
| `shadow-md`, `shadow-lg`, `shadow-xl` em conteúdo sobreposto (menu, popover, diálogo, select) | `shadow-[0_18px_40px_rgba(0,0,0,0.35)]` |
| `shadow-xs`, `shadow-sm` em campos e botões | remover |
| `ring-1 ring-foreground/10` e `ring-foreground/5` | `border border-linha-forte` |
| `bg-black/10` (overlay do `dialog.tsx`) | `bg-fundo/80` |
| `focus:bg-accent focus:text-accent-foreground` e `data-highlighted:bg-accent …` | manter (Task 7 reaponta `accent` para `superficie-2`) |
| qualquer `dark:*` | manter |

Arquivos: `select.tsx`, `dialog.tsx`, `dropdown-menu.tsx`, `popover.tsx`, `command.tsx`, `input-group.tsx`, `chart.tsx`, `avatar.tsx`.

- [ ] **Step 5: Rodar o teste dos primitivos e a suíte de UI**

Run: `npx vitest run tests/unit/ui-primitives.test.tsx`
Expected: PASS.

Run: `npx vitest run tests/unit`
Expected: PASS. Se algum teste de componente quebrar por depender de classe de primitivo, ajustar o **teste** para o comportamento (papel/texto), não a classe.

- [ ] **Step 6: Verificar tipos**

Run: `npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 7: Commit**

```bash
git add src/components/ui tests/unit/ui-primitives.test.tsx
git commit -m "feat(tema): primitivos shadcn na pele Fase V (raio ate 4px, variantes da marca)

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 4: Casca N1 — barra lateral agrupada, contadores e barra de topo

**Files:**
- Create: `src/server/nav-counters.ts`, `src/components/layout/user-menu-theme.tsx`
- Modify: `src/components/layout/nav-items.ts`, `src/components/layout/sidebar.tsx`, `src/components/layout/header.tsx`, `src/app/(app)/layout.tsx`
- Test: `tests/integration/nav-counters.test.ts` (novo), `tests/unit/sidebar.test.tsx`, `tests/unit/header.test.tsx`

**Interfaces:**
- Consumes: `ThemeSync`, `getUserThemeWithClient`, `setTheme` (Task 2); `getLocalDateISO` de `src/lib/dates.ts`.
- Produces:
  - `NAV_GROUPS: NavGroup[]` com `type NavGroup = { label: string; items: NavItem[] }`, `type NavItem = { label: string; href: string; icon: LucideIcon; counter?: NavCounterKey }`, `type NavCounterKey = keyof NavCounters`; `SETTINGS_ITEM` mantido; `NAV_ITEMS` mantido como `NAV_GROUPS.flatMap(g => g.items)` (a paleta de comandos importa `NAV_ITEMS`).
  - `type NavCounters = { openLeads: number; openDeals: number; unreadConversations: number; tasksToday: number }`
  - `getNavCountersWithClient(supabase: SupabaseClient<Database>, organizationId: string, userId: string, now?: Date): Promise<NavCounters>`
  - `<Sidebar organizationName: string; memberCount: number; counters?: NavCounters />`
  - `<Header userEmail organizationId initialNotifications? initialUnreadCount? theme: Theme />` — **sem** `organizationName` (foi para a barra lateral).

- [ ] **Step 1: Conferir quem importa `NAV_ITEMS` e `Header`**

Run: `grep -rn "NAV_ITEMS\|SETTINGS_ITEM\|<Header\|<Sidebar" src tests --include='*.ts' --include='*.tsx'`
Expected: `command-palette.tsx`, `sidebar.tsx`, `(app)/layout.tsx` e os testes. Qualquer outro chamador precisa ser ajustado nesta task.

- [ ] **Step 2: Teste de integração dos contadores que falha**

`tests/integration/nav-counters.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { getNavCountersWithClient } from '@/server/nav-counters'
import { getLocalDateISO } from '@/lib/dates'
import { takeIdentity } from '../helpers/supabase'

async function seedOrg(client: Awaited<ReturnType<typeof takeIdentity>>['client'], userId: string, label: string) {
  const suffix = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const { data: org } = await client.rpc('create_organization', { org_name: `Nav ${label}`, org_slug: `nav-${suffix}` })
  const orgId = (org as { id: string }).id
  const today = getLocalDateISO()

  await client.from('leads').insert([
    { organization_id: orgId, name: 'Lead novo', status: 'novo' },
    { organization_id: orgId, name: 'Lead convertido', status: 'convertido' },
  ])
  const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
  const { data: open } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberta', position: 0, stage_type: 'open' }).select().single()
  const { data: won } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Ganho', position: 1, stage_type: 'won' }).select().single()
  const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato' }).select().single()
  await client.from('deals').insert([
    { organization_id: orgId, pipeline_id: pipeline!.id, stage_id: open!.id, title: 'Aberto 1', contact_id: contact!.id },
    { organization_id: orgId, pipeline_id: pipeline!.id, stage_id: open!.id, title: 'Aberto 2', contact_id: contact!.id },
    { organization_id: orgId, pipeline_id: pipeline!.id, stage_id: won!.id, title: 'Ganho', contact_id: contact!.id },
  ])
  await client.from('tasks').insert([
    { organization_id: orgId, title: 'Hoje', owner_id: userId, due_date: today },
    { organization_id: orgId, title: 'Sem data', owner_id: userId },
  ])
  const { data: conversation } = await client.from('conversations').insert({
    organization_id: orgId, contact_id: contact!.id, channel: 'email', assignee_id: userId,
  }).select().single()
  return { orgId, conversationId: conversation!.id }
}

describe('getNavCountersWithClient', () => {
  it('conta só a organização pedida, e o usuário da org A não enxerga a org B', async () => {
    const a = await takeIdentity()
    const b = await takeIdentity()
    const orgA = await seedOrg(a.client, a.id, 'A')
    await seedOrg(b.client, b.id, 'B')

    // mensagem recebida torna a conversa não lida (trigger existente de preview/contagem)
    await a.client.from('messages').insert({ organization_id: orgA.orgId, conversation_id: orgA.conversationId, direction: 'inbound', body: 'Oi' })

    const countersA = await getNavCountersWithClient(a.client, orgA.orgId, a.id)
    expect(countersA.openLeads).toBe(1)
    expect(countersA.openDeals).toBe(2)
    expect(countersA.tasksToday).toBe(1)
    expect(countersA.unreadConversations).toBeGreaterThanOrEqual(1)

    // B pedindo os números da org A: RLS devolve zero em tudo
    const leak = await getNavCountersWithClient(b.client, orgA.orgId, b.id)
    expect(leak).toEqual({ openLeads: 0, openDeals: 0, unreadConversations: 0, tasksToday: 0 })
  })
})
```

Run: `npx vitest run tests/integration/nav-counters.test.ts`
Expected: FAIL — módulo `@/server/nav-counters` não existe.

Se o `unread_count` não subir com a mensagem recebida (a asserção `toBeGreaterThanOrEqual(1)`), ler `supabase/migrations/20260831230100_messages.sql` para ver como a contagem é mantida e ajustar **o teste** para o mecanismo real — não criar trigger nova.

- [ ] **Step 3: `src/server/nav-counters.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { getLocalDateISO } from '@/lib/dates'

export type NavCounters = {
  openLeads: number
  openDeals: number
  unreadConversations: number
  tasksToday: number
}

const OPEN_LEAD_STATUSES = ['novo', 'contatado', 'qualificado'] as const

/**
 * Contadores da barra lateral. Uma falha aqui NUNCA derruba a casca: loga e devolve 0, no mesmo
 * espírito de src/server/home.ts. Tudo passa pela RLS do usuário — nunca service role.
 */
export async function getNavCountersWithClient(
  supabase: SupabaseClient<Database>, organizationId: string, userId: string, now: Date = new Date(),
): Promise<NavCounters> {
  const today = getLocalDateISO(now)

  const [leads, deals, conversations, tasks] = await Promise.all([
    supabase.from('leads').select('id', { count: 'exact', head: true })
      .eq('organization_id', organizationId).in('status', [...OPEN_LEAD_STATUSES]),
    supabase.from('deals').select('id, pipeline_stages!inner(stage_type)', { count: 'exact', head: true })
      .eq('organization_id', organizationId).eq('pipeline_stages.stage_type', 'open'),
    supabase.from('conversations').select('unread_count')
      .eq('organization_id', organizationId).eq('assignee_id', userId).eq('status', 'open').gt('unread_count', 0),
    supabase.from('tasks').select('id', { count: 'exact', head: true })
      .eq('organization_id', organizationId).eq('owner_id', userId).eq('status', 'pending').eq('due_date', today),
  ])

  for (const [name, result] of [['leads', leads], ['deals', deals], ['conversations', conversations], ['tasks', tasks]] as const) {
    if (result.error) console.error(`[nav-counters] ${name} falhou:`, result.error)
  }

  return {
    openLeads: leads.count ?? 0,
    openDeals: deals.count ?? 0,
    unreadConversations: (conversations.data ?? []).reduce((sum, c) => sum + c.unread_count, 0),
    tasksToday: tasks.count ?? 0,
  }
}
```

Run: `npx vitest run tests/integration/nav-counters.test.ts`
Expected: PASS.

- [ ] **Step 4: `nav-items.ts` agrupado**

```ts
import {
  Home, Users, Building2, Handshake, Filter, CheckSquare,
  Calendar, MessagesSquare, BarChart3, Target, Workflow, Package, Settings, Contact,
  type LucideIcon,
} from 'lucide-react'
import type { NavCounters } from '@/server/nav-counters'

export type NavCounterKey = keyof NavCounters
export type NavItem = { label: string; href: string; icon: LucideIcon; counter?: NavCounterKey }
export type NavGroup = { label: string; items: NavItem[] }

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Vendas',
    items: [
      { label: 'Início', href: '/', icon: Home },
      { label: 'Leads', href: '/leads', icon: Contact, counter: 'openLeads' },
      { label: 'Contatos', href: '/contacts', icon: Users },
      { label: 'Empresas', href: '/companies', icon: Building2 },
      { label: 'Negócios', href: '/deals', icon: Handshake },
      { label: 'Pipeline', href: '/pipeline', icon: Filter, counter: 'openDeals' },
    ],
  },
  {
    label: 'Atendimento',
    items: [
      { label: 'Conversas', href: '/conversations', icon: MessagesSquare, counter: 'unreadConversations' },
      { label: 'Tarefas', href: '/tasks', icon: CheckSquare, counter: 'tasksToday' },
      { label: 'Agenda', href: '/calendar', icon: Calendar },
    ],
  },
  {
    label: 'Gestão',
    items: [
      { label: 'Relatórios', href: '/reports', icon: BarChart3 },
      { label: 'Metas', href: '/goals', icon: Target },
      { label: 'Automações', href: '/automations', icon: Workflow },
      { label: 'Produtos', href: '/products', icon: Package },
    ],
  },
]

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((group) => group.items)

export const SETTINGS_ITEM: NavItem = { label: 'Configurações', href: '/settings', icon: Settings }
```

`nav-items.ts` importa só um **tipo** de `@/server/nav-counters` (apagado no build), então continua importável pelo cliente. Se o lint/build reclamar da fronteira servidor/cliente, mover `NavCounters` para `src/lib/nav-counters-types.ts` e importar de lá nos dois arquivos.

- [ ] **Step 5: Atualizar `tests/unit/sidebar.test.tsx` (falhando)**

```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Sidebar } from '@/components/layout/sidebar'

vi.mock('next/navigation', () => ({ usePathname: () => '/tasks' }))

const counters = { openLeads: 12, openDeals: 18, unreadConversations: 3, tasksToday: 7 }

describe('Sidebar (N1)', () => {
  it('mostra a organização e os três grupos com seus itens', () => {
    render(<Sidebar organizationName="Steel Fit Academias" memberCount={4} counters={counters} />)
    expect(screen.getByText('Steel Fit Academias')).toBeInTheDocument()
    const vendas = screen.getByRole('group', { name: 'Vendas' })
    expect(within(vendas).getByRole('link', { name: /pipeline/i })).toBeInTheDocument()
    const atendimento = screen.getByRole('group', { name: 'Atendimento' })
    expect(within(atendimento).getByRole('link', { name: /conversas/i })).toBeInTheDocument()
    const gestao = screen.getByRole('group', { name: 'Gestão' })
    expect(within(gestao).getByRole('link', { name: /automações/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /configurações/i })).toBeInTheDocument()
  })

  it('marca a rota atual como ativa', () => {
    render(<Sidebar organizationName="Org" memberCount={1} counters={counters} />)
    expect(screen.getByRole('link', { name: /tarefas/i })).toHaveAttribute('data-active', 'true')
    expect(screen.getByRole('link', { name: /leads/i })).toHaveAttribute('data-active', 'false')
  })

  it('mostra os contadores, com "hoje" nas tarefas, e esconde contador zerado', () => {
    render(<Sidebar organizationName="Org" memberCount={1} counters={{ ...counters, openLeads: 0 }} />)
    expect(screen.getByRole('link', { name: /conversas/i })).toHaveTextContent('3')
    expect(screen.getByRole('link', { name: /tarefas/i })).toHaveTextContent('7 hoje')
    expect(screen.getByRole('link', { name: /leads/i })).not.toHaveTextContent('0')
  })

  it('recolhe e esconde os rótulos ao clicar no botão de recolher', async () => {
    render(<Sidebar organizationName="Org" memberCount={1} counters={counters} />)
    await userEvent.click(screen.getByRole('button', { name: /recolher menu/i }))
    expect(screen.queryByText('Tarefas')).not.toBeInTheDocument()
  })
})
```

Run: `npx vitest run tests/unit/sidebar.test.tsx`
Expected: FAIL.

- [ ] **Step 6: `sidebar.tsx`**

```tsx
'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { ChevronsLeft, ChevronsRight } from 'lucide-react'
import { NAV_GROUPS, SETTINGS_ITEM, type NavItem } from './nav-items'
import type { NavCounters } from '@/server/nav-counters'
import { cn } from '@/lib/utils'

const COLLAPSE_KEY = 'ef_sidebar_collapsed'

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join('')
}

function counterLabel(item: NavItem, counters?: NavCounters): string | null {
  if (!item.counter || !counters) return null
  const value = counters[item.counter]
  if (value <= 0) return null
  return item.counter === 'tasksToday' ? `${value} hoje` : String(value)
}

export function Sidebar({
  organizationName, memberCount, counters,
}: { organizationName: string; memberCount: number; counters?: NavCounters }) {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    try {
      if (window.localStorage.getItem(COLLAPSE_KEY) === '1') setCollapsed(true) // eslint-disable-line react-hooks/set-state-in-effect -- leitura única de preferência do navegador na montagem
    } catch { /* armazenamento indisponível: fica expandido */ }
  }, [])

  function toggle() {
    setCollapsed((value) => {
      try { window.localStorage.setItem(COLLAPSE_KEY, value ? '0' : '1') } catch { /* ignora */ }
      return !value
    })
  }

  function renderItem(item: NavItem) {
    const isActive = item.href === '/' ? pathname === '/' : pathname === item.href || pathname.startsWith(`${item.href}/`)
    const counter = counterLabel(item, counters)
    return (
      <Link
        key={item.href}
        href={item.href}
        data-active={isActive}
        title={collapsed ? item.label : undefined}
        className={cn(
          'flex h-[31px] items-center gap-3 px-5 text-[13px] font-semibold text-texto-suave hover:text-texto-forte',
          isActive && 'bg-superficie text-texto-forte shadow-[inset_3px_0_0_var(--destaque)] [&>svg]:text-destaque',
          collapsed && 'justify-center px-0',
        )}
      >
        <item.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.7} aria-hidden />
        {!collapsed && <span>{item.label}</span>}
        {!collapsed && counter && (
          <span
            className={cn(
              'ml-auto font-mono text-[11px] tabular-nums',
              item.counter === 'unreadConversations' ? 'bg-destaque px-1.5 font-bold text-sobre-destaque' : 'text-texto-apagado',
            )}
          >
            {counter}
          </span>
        )}
      </Link>
    )
  }

  return (
    <aside
      data-testid="sidebar"
      className={cn('flex h-full flex-col border-r border-linha bg-navegacao py-3 transition-[width]', collapsed ? 'w-16' : 'w-56')}
    >
      <div className={cn('mx-3 mb-2 flex h-10 items-center gap-2 border border-linha-forte px-2', collapsed && 'mx-2 justify-center px-0')}>
        <span className="grid h-6 w-6 shrink-0 place-items-center bg-destaque text-[11px] font-extrabold text-sobre-destaque">
          {initials(organizationName) || 'EF'}
        </span>
        {!collapsed && (
          <div className="min-w-0">
            <div className="truncate text-[13px] font-extrabold leading-tight text-texto-forte">{organizationName}</div>
            <div className="text-[11px] text-texto-suave">
              <span className="font-mono tabular-nums">{memberCount}</span> {memberCount === 1 ? 'usuário' : 'usuários'}
            </div>
          </div>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} role="group" aria-label={group.label}>
            {!collapsed && (
              <div className="px-5 pb-1 pt-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-texto-apagado">
                {group.label}
              </div>
            )}
            {group.items.map(renderItem)}
          </div>
        ))}
      </nav>

      <div className="border-t border-linha pt-1.5">
        {renderItem(SETTINGS_ITEM)}
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
          className="mt-1 flex w-full items-center justify-center p-2 text-texto-apagado hover:text-texto-forte"
        >
          {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
        </button>
      </div>
    </aside>
  )
}
```

A barra usa `w-56` (224px). Note o comentário `eslint-disable-line` com justificativa: é leitura de preferência do navegador, que só existe no cliente; **não** conta como erro novo de lint. Se o revisor preferir, a alternativa sem supressão é `useSyncExternalStore` lendo o `localStorage` — aceitável também.

Run: `npx vitest run tests/unit/sidebar.test.tsx`
Expected: PASS.

- [ ] **Step 7: Atualizar `tests/unit/header.test.tsx` (falhando)**

Trocar o primeiro teste e as renderizações:

```tsx
// no topo, junto dos outros mocks:
vi.mock('@/server/theme.actions', () => ({ setTheme: vi.fn().mockResolvedValue({ ok: true, data: 'light' }) }))

const props = { userEmail: 'ana@empresa.com', organizationId: 'org-1', theme: 'dark' as const }

it('mostra a busca global com o atalho ⌘K', () => {
  render(<Header {...props} />)
  expect(screen.getByLabelText(/busca global/i)).toBeInTheDocument()
  expect(screen.getByText('⌘K')).toBeInTheDocument()
})

it('lista as opcoes de entidade no menu Novo', async () => {
  render(<Header {...props} />)
  await userEvent.click(screen.getByRole('button', { name: /novo/i }))
  expect(screen.getByRole('menuitem', { name: 'Lead' })).toBeInTheDocument()
  expect(screen.getByRole('menuitem', { name: 'Negócio' })).toBeInTheDocument()
})

it('troca o tema pelo menu do perfil', async () => {
  const { setTheme } = await import('@/server/theme.actions')
  render(<Header {...props} />)
  await userEvent.click(screen.getByLabelText('Menu do perfil'))
  await userEvent.click(screen.getByRole('menuitem', { name: /tema claro/i }))
  expect(setTheme).toHaveBeenCalledWith('light')
})
```

Nos dois testes restantes (notificações e busca), trocar `render(<Header userEmail=… organizationName=… organizationId=… />)` por `render(<Header {...props} />)`.

Run: `npx vitest run tests/unit/header.test.tsx tests/unit/header-notifications.test.tsx`
Expected: FAIL. Abrir `header-notifications.test.tsx` e aplicar a mesma troca de props (remover `organizationName`, adicionar `theme="dark"`).

- [ ] **Step 8: `src/components/layout/user-menu-theme.tsx`**

```tsx
'use client'

import { useState } from 'react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { setTheme } from '@/server/theme.actions'
import type { Theme } from '@/lib/theme/theme'

export function UserMenuTheme({ initialTheme }: { initialTheme: Theme }) {
  const [theme, setCurrent] = useState<Theme>(initialTheme)
  const next: Theme = theme === 'dark' ? 'light' : 'dark'

  async function onSelect() {
    const previous = theme
    setCurrent(next)
    document.documentElement.dataset.theme = next
    const result = await setTheme(next)
    if (!result.ok) {
      setCurrent(previous)
      document.documentElement.dataset.theme = previous
      window.alert(result.message)
    }
  }

  return (
    <DropdownMenuItem onSelect={onSelect}>
      {next === 'light' ? 'Usar tema claro' : 'Usar tema escuro'}
    </DropdownMenuItem>
  )
}
```

- [ ] **Step 9: `header.tsx`**

Mudanças, mantendo toda a lógica de busca e notificações:

1. Props: remover `organizationName`; adicionar `theme: Theme` (import `type Theme` de `@/lib/theme/theme`) e importar `UserMenuTheme`.
2. `<header>`: `className="flex h-[52px] items-center gap-3 border-b border-linha bg-fundo px-5"`.
3. Gatilho da busca: envolver em caixa de campo e mostrar o atalho:

```tsx
          <div className="flex h-8 w-[420px] max-w-full items-center gap-2 border border-linha-forte bg-superficie px-2.5 text-texto-apagado">
            <Search className="h-4 w-4 shrink-0" strokeWidth={1.7} />
            <input
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder="Buscar cliente, negócio ou ação…"
              aria-label="Busca global"
              className="min-w-0 flex-1 bg-transparent text-[13px] text-texto-forte outline-none placeholder:text-texto-apagado"
            />
            <kbd className="border border-linha-forte px-1.5 font-mono text-[10.5px] text-texto-suave">⌘K</kbd>
          </div>
```

4. Remover `<span className="text-sm text-gray-500">{organizationName}</span>` e inserir `<div className="flex-1" />` antes do grupo da direita.
5. Botão de criar: `className="flex h-8 items-center gap-1.5 bg-destaque px-3 text-[12.5px] font-extrabold text-sobre-destaque hover:bg-destaque/90"` e rótulo `Novo` (ícone `Plus` mantido).
6. Contador de notificações: `bg-alerta ... text-sobre-destaque` no lugar de `bg-danger-600 ... text-white`, sem `rounded-full`.
7. Menu do perfil: gatilho `className="grid h-7 w-7 place-items-center bg-superficie-2 text-[11px] font-extrabold text-texto-forte"`; dentro do `DropdownMenuContent`, depois do item de Configurações, `<UserMenuTheme initialTheme={theme} />`.
8. Todas as demais classes de cor fixa do arquivo seguem a tabela da Task 5 (`text-gray-900 → text-texto-forte`, `text-gray-400 → text-texto-suave`, `text-gray-500 → text-texto-suave`, `hover:bg-gray-50 → hover:bg-superficie-2`, `text-accent → text-destaque`), para o arquivo sair desta task já sem cor fixa.

Run: `npx vitest run tests/unit/header.test.tsx tests/unit/header-notifications.test.tsx tests/unit/command-palette.test.tsx`
Expected: PASS.

- [ ] **Step 10: `(app)/layout.tsx`**

Substituir o `return` e acrescentar as consultas:

```tsx
import { ThemeSync } from '@/components/theme/theme-sync'
import { getUserThemeWithClient } from '@/server/theme'
import { getNavCountersWithClient } from '@/server/nav-counters'
```

Depois do bloco que carrega `memberships`:

```tsx
  const organizationId = memberships[0].organization_id

  const [initialNotifications, initialUnreadCount, theme, counters, members] = await Promise.all([
    listNotificationsForUserWithClient(supabase, { limit: 10 }),
    countUnreadNotificationsWithClient(supabase),
    getUserThemeWithClient(supabase, user.id),
    getNavCountersWithClient(supabase, organizationId, user.id),
    supabase.from('memberships').select('id', { count: 'exact', head: true }).eq('organization_id', organizationId),
  ])

  return (
    <div className="flex h-screen bg-fundo">
      <ThemeSync theme={theme} />
      <Sidebar
        organizationName={memberships[0].organizations?.name ?? ''}
        memberCount={members.count ?? 1}
        counters={counters}
      />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Header
          userEmail={user.email!}
          organizationId={organizationId}
          initialNotifications={initialNotifications}
          initialUnreadCount={initialUnreadCount}
          theme={theme}
        />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
      <CommandPalette />
    </div>
  )
```

- [ ] **Step 11: Verificar**

Run: `npx tsc --noEmit && npx vitest run tests/unit/sidebar.test.tsx tests/unit/header.test.tsx tests/unit/header-notifications.test.tsx tests/unit/command-palette.test.tsx tests/integration/nav-counters.test.ts`
Expected: sem erro de tipo; todos PASS.

Run: `npm run lint`
Expected: nenhum erro novo além dos 5 pré-existentes.

- [ ] **Step 12: Commit**

```bash
git add src/server/nav-counters.ts src/components/layout src/app/\(app\)/layout.tsx tests/integration/nav-counters.test.ts tests/unit/sidebar.test.tsx tests/unit/header.test.tsx tests/unit/header-notifications.test.tsx
git commit -m "feat(casca): barra lateral N1 agrupada com contadores e barra de topo nova

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 5: Conversor de classes de cor (sem aplicar)

**Files:**
- Create: `scripts/color-classes/map.ts`, `scripts/color-classes/convert.ts`, `scripts/convert-color-classes.ts`
- Modify: `package.json` (script `convert:colors`)
- Test: `tests/unit/color-classes-convert.test.ts` (novo)

**Interfaces:**
- Produces:
  - `CLASS_MAP: Record<string, string>` (map.ts) — chave = classe antiga **sem** variante; valor = classe nova.
  - `CONTEXT_CLASSES: Record<string, { withBackground: string }>` — hoje só `text-white`.
  - `LEGACY_COLOR_PATTERN: RegExp` — reconhece qualquer classe de cor antiga (usado pelo conversor e pela trava da Task 7).
  - `convertSource(source: string): { output: string; replaced: number; unresolved: { line: number; className: string }[] }` (convert.ts, puro; varredura por token, contexto de `text-white` = mesma linha).
  - CLI `npm run convert:colors -- [--check]`: percorre `src/**/*.{ts,tsx}` exceto `src/components/ui/`, grava as mudanças (ou só relata com `--check`) e sai com código 1 se houver `unresolved`.

- [ ] **Step 1: Teste que falha**

`tests/unit/color-classes-convert.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { convertSource } from '../../scripts/color-classes/convert'
import { CLASS_MAP, LEGACY_COLOR_PATTERN } from '../../scripts/color-classes/map'

describe('convertSource', () => {
  it('troca classes simples e com variantes, preservando o resto', () => {
    const src = `<div className="flex border-b border-gray-200 text-gray-500 hover:bg-gray-50 md:p-4" />`
    const { output, replaced, unresolved } = convertSource(src)
    expect(output).toBe(`<div className="flex border-b border-linha text-texto-suave hover:bg-superficie-2 md:p-4" />`)
    expect(replaced).toBe(3)
    expect(unresolved).toEqual([])
  })

  it('converte dentro de template literal e de ternário', () => {
    const src = "className={`px-2 ${active ? 'bg-accent text-white' : 'text-gray-600 hover:bg-gray-100'}`}"
    expect(convertSource(src).output).toBe(
      "className={`px-2 ${active ? 'bg-destaque text-sobre-destaque' : 'text-texto-suave hover:bg-superficie-2'}`}",
    )
  })

  it('text-white vira sobre-destaque quando a mesma linha tem fundo de ação', () => {
    expect(convertSource(`"bg-danger-600 text-white"`).output).toBe(`"bg-alerta text-sobre-destaque"`)
    expect(convertSource(`"bg-gray-900 text-white"`).output).toBe(`"bg-destaque text-sobre-destaque"`)
  })

  it('preserva o modificador important (!)', () => {
    expect(convertSource(`className="!bg-gray-400"`).output).toBe(`className="!bg-texto-apagado"`)
  })

  it('text-white sem fundo de ação na mesma linha não é adivinhado', () => {
    const { output, unresolved } = convertSource(`const a = 1\n<span className="rounded px-1 text-white" />`)
    expect(output).toContain('text-white')
    expect(unresolved).toEqual([{ line: 2, className: 'text-white' }])
  })

  it('não mexe em palavra que só se parece com classe', () => {
    const src = `const note = "texto sobre gray-200 e border"; const x = 'bg-transparent border-transparent'`
    expect(convertSource(src).output).toBe(src)
  })

  it('mantém modificador de opacidade', () => {
    expect(convertSource(`"bg-gray-50/50"`).output).toBe(`"bg-superficie-2/50"`)
  })

  it('troca rounded-full por rounded-sm', () => {
    expect(convertSource(`"h-2 rounded-full bg-gray-100"`).output).toBe(`"h-2 rounded-sm bg-superficie-2"`)
  })

  it('classe de cor antiga fora da tabela vira pendência', () => {
    const { unresolved } = convertSource(`"text-gray-950"`)
    expect(unresolved).toEqual([{ line: 1, className: 'text-gray-950' }])
  })

  it('toda chave da tabela é reconhecida como classe antiga e todo valor não é', () => {
    for (const [from, to] of Object.entries(CLASS_MAP)) {
      if (from === 'rounded-full') continue
      expect(LEGACY_COLOR_PATTERN.test(from), from).toBe(true)
      LEGACY_COLOR_PATTERN.lastIndex = 0
      expect(LEGACY_COLOR_PATTERN.test(to), to).toBe(false)
      LEGACY_COLOR_PATTERN.lastIndex = 0
    }
  })
})
```

Run: `npx vitest run tests/unit/color-classes-convert.test.ts`
Expected: FAIL — módulo não existe.

- [ ] **Step 2: `scripts/color-classes/map.ts`**

A tabela cobre as 49 classes distintas encontradas fora de `src/components/ui/` no inventário de 2026-09-12. Variantes (`hover:`, `disabled:`, `placeholder:`…) são tratadas pelo conversor, então a tabela lista a classe **base**.

```ts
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
  'text-success-600': 'text-ok',
  'text-emerald-600': 'text-ok',
  'text-emerald-700': 'text-ok',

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

/** Fundos que, presentes na mesma linha, resolvem `text-white`. */
export const ACTION_BACKGROUNDS = ['bg-accent', 'bg-danger-600', 'bg-danger-700', 'bg-gray-900', 'bg-emerald-500']

/**
 * Qualquer classe de cor da paleta antiga, com ou sem variante e opacidade.
 * `transparent`, `current` e `inherit` não são cor de paleta e ficam de fora de propósito.
 */
export const LEGACY_COLOR_PATTERN =
  /(?<![\w-])(?:[a-z-]+:)*(?:bg|text|border|divide|ring|fill|stroke|outline|placeholder|shadow|from|to|via)-(?:gray|white|black|teal|success|danger|warning|accent|emerald|red|green|blue|amber|yellow|orange|slate|zinc|neutral)(?:-(?:soft|hover|press|foreground|\d{1,3}))?(?:\/\d{1,3})?(?![\w-])/g
```

- [ ] **Step 3: `scripts/color-classes/convert.ts`**

Varredura por token, linha a linha. Não tenta entender strings nem JSX: uma classe só é trocada se o
token inteiro for exatamente uma chave da tabela (com variantes, `!` e opacidade), e identificadores
JavaScript não podem conter `-`, então não há falso positivo em código. Comentários que citam uma
classe antiga também são atualizados, o que é desejável. `text-white` só é resolvido quando a
**mesma linha** tem um fundo de ação; caso contrário vira pendência.

```ts
import { ACTION_BACKGROUNDS, CLASS_MAP, CONTEXT_CLASSES, LEGACY_COLOR_PATTERN } from './map'

export type Unresolved = { line: number; className: string }
export type ConvertResult = { output: string; replaced: number; unresolved: Unresolved[] }

// Separadores de token: espaço, aspas, crase, chaves, parênteses, vírgula, ponto e vírgula, < e >.
// Colchetes e `=` NÃO separam, para `data-[state=open]:bg-gray-50` continuar sendo um token só.
const TOKEN = /[^\s'"`{}(),;<>]+/g

type Parts = { variants: string; important: string; base: string; opacity: string }

function split(token: string): Parts {
  const lastColon = token.lastIndexOf(':')
  const variants = lastColon === -1 ? '' : token.slice(0, lastColon + 1)
  let rest = lastColon === -1 ? token : token.slice(lastColon + 1)
  const important = rest.startsWith('!') ? '!' : ''
  if (important) rest = rest.slice(1)
  const slash = rest.lastIndexOf('/')
  const hasOpacity = slash !== -1 && /^\d{1,3}$/.test(rest.slice(slash + 1))
  return {
    variants,
    important,
    base: hasOpacity ? rest.slice(0, slash) : rest,
    opacity: hasOpacity ? rest.slice(slash) : '',
  }
}

function isLegacyColor(base: string): boolean {
  LEGACY_COLOR_PATTERN.lastIndex = 0
  const match = LEGACY_COLOR_PATTERN.exec(base)
  return match !== null && match[0] === base
}

export function convertSource(source: string): ConvertResult {
  let replaced = 0
  const unresolved: Unresolved[] = []

  const output = source.split('\n').map((line, index) => {
    const tokens = line.match(TOKEN) ?? []
    const hasActionBackground = tokens.some((token) => ACTION_BACKGROUNDS.includes(split(token).base))

    return line.replace(TOKEN, (token) => {
      const { variants, important, base, opacity } = split(token)
      const mapped = CLASS_MAP[base]
      if (mapped) {
        replaced++
        // a opacidade original prevalece sobre a que a tabela eventualmente traga (ex.: bg-alerta/10)
        const target = opacity ? mapped.replace(/\/\d{1,3}$/, '') + opacity : mapped
        return `${variants}${important}${target}`
      }
      const contextual = CONTEXT_CLASSES[base]
      if (contextual && hasActionBackground) {
        replaced++
        return `${variants}${important}${contextual.withBackground}${opacity}`
      }
      if (contextual || isLegacyColor(base)) {
        unresolved.push({ line: index + 1, className: token })
      }
      return token
    })
  }).join('\n')

  return { output, replaced, unresolved }
}
```

Run: `npx vitest run tests/unit/color-classes-convert.test.ts`
Expected: PASS.

- [ ] **Step 4: CLI `scripts/convert-color-classes.ts`**

```ts
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { convertSource } from './color-classes/convert'

const ROOT = path.resolve(__dirname, '../src')
const EXCLUDED = [path.join(ROOT, 'components', 'ui')]
const checkOnly = process.argv.includes('--check')

function walk(dir: string): string[] {
  if (EXCLUDED.some((ex) => dir.startsWith(ex))) return []
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) return walk(full)
    return /\.(ts|tsx)$/.test(name) ? [full] : []
  })
}

let totalReplaced = 0
let filesChanged = 0
const pending: string[] = []

for (const file of walk(ROOT)) {
  const source = readFileSync(file, 'utf8')
  const { output, replaced, unresolved } = convertSource(source)
  const rel = path.relative(process.cwd(), file)
  for (const u of unresolved) pending.push(`${rel}:${u.line}  ${u.className}`)
  if (replaced > 0) {
    totalReplaced += replaced
    filesChanged++
    if (!checkOnly) writeFileSync(file, output)
  }
}

console.log(`${checkOnly ? '[check] ' : ''}${totalReplaced} classes trocadas em ${filesChanged} arquivos.`)
if (pending.length > 0) {
  console.error(`\n${pending.length} pendências que precisam de decisão manual:\n${pending.join('\n')}`)
  process.exit(1)
}
```

Em `package.json`, dentro de `scripts`, acrescentar:

```json
    "convert:colors": "tsx scripts/convert-color-classes.ts",
```

- [ ] **Step 5: Ensaio sem gravar**

Run: `npm run convert:colors -- --check`
Expected: termina com código 1 listando **exatamente** estas pendências (os números de linha podem variar):

```
src/components/tags/tag-picker.tsx:<n>  text-white
src/components/kanban/kanban-board.tsx:<n>  text-white
src/components/conversations/conversation-thread.tsx:<n>  text-white/70
```

e um total próximo de 1.100 trocas. Se aparecer qualquer outra pendência, **não** editar a tabela para escondê-la: registrar a classe, o arquivo e o contexto no relatório da task para decisão do revisor.

`git status --short` deve mostrar só os arquivos desta task (nada em `src/` foi gravado).

- [ ] **Step 6: Commit**

```bash
git add scripts/color-classes scripts/convert-color-classes.ts package.json tests/unit/color-classes-convert.test.ts
git commit -m "chore(tema): conversor deterministico de classes de cor antigas para tokens

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 6: Aplicar a conversão nas telas

**Files:**
- Modify: `src/components/tags/tag-picker.tsx`, `src/components/kanban/kanban-board.tsx`, `src/components/conversations/conversation-thread.tsx` (manual), e todos os arquivos que o conversor alterar (~92)
- Test: `tests/unit/conversation-list.test.tsx`

**Interfaces:**
- Consumes: `npm run convert:colors` (Task 5); tokens (Task 1).
- Produces: `src/` sem classe de cor antiga fora de `src/components/ui/`.

- [ ] **Step 1: Resolver à mão os três casos de contexto**

`src/components/tags/tag-picker.tsx` e `src/components/kanban/kanban-board.tsx`: nos chips de etiqueta com `style={{ backgroundColor: tag.color }}`, trocar `text-white` por `text-sobre-etiqueta`.

`src/components/conversations/conversation-thread.tsx`, linha do horário da mensagem:

```tsx
            <p className={`mt-1 text-xs ${m.direction === 'outbound' ? 'text-sobre-destaque/70' : 'text-gray-400'}`}>
```

(o `text-gray-400` desse ternário o conversor troca no próximo passo).

- [ ] **Step 2: Rodar o conversor de verdade**

Run: `npm run convert:colors`
Expected: código 0, "~1.100 classes trocadas em ~92 arquivos", nenhuma pendência.

- [ ] **Step 3: Ajustar o teste que dependia da classe antiga**

Em `tests/unit/conversation-list.test.tsx`, linhas ~85-98, trocar `'bg-gray-50'` por `'bg-superficie-2'` nas quatro asserções (o componente foi convertido pela mesma tabela).

- [ ] **Step 4: Conferir o que sobrou**

Run: `npm run convert:colors -- --check`
Expected: `0 classes trocadas em 0 arquivos.` e código 0.

Run: `grep -rEn "text-white|bg-white" src --include='*.tsx' --include='*.ts' | grep -v "src/components/ui/"`
Expected: nenhuma linha.

- [ ] **Step 5: Tipos e testes de componente**

Run: `npx tsc --noEmit`
Expected: sem erros.

Run: `npx vitest run tests/unit`
Expected: PASS.

- [ ] **Step 6: Build**

Run (bloqueante, `timeout: 600000`): `npm run build`
Expected: conclui sem erro.

- [ ] **Step 7: Commit (o diff é grande; o commit é só da conversão)**

```bash
git add -A src tests/unit/conversation-list.test.tsx
git commit -m "refactor(tema): 32 telas convertidas de cores fixas para tokens semanticos

Gerado por npm run convert:colors (tabela em scripts/color-classes/map.ts),
mais tres casos de contexto resolvidos a mao: chips de etiqueta usam
text-sobre-etiqueta e o horario da mensagem enviada usa text-sobre-destaque/70.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 7: Trava contra cor fixa e remoção da paleta antiga

**Files:**
- Create: `tests/unit/no-legacy-colors.test.ts`
- Modify: `tailwind.config.ts`, `src/app/globals.css`, `tests/unit/design-tokens.test.ts`

**Interfaces:**
- Consumes: `LEGACY_COLOR_PATTERN` (Task 5), `TOKEN_NAMES` (Task 1).
- Produces: `bg-accent`/`focus:bg-accent` dos primitivos passam a significar o realce neutro do shadcn (`superficie-2`), não mais a cor da marca.

- [ ] **Step 1: Teste de trava**

`tests/unit/no-legacy-colors.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { LEGACY_COLOR_PATTERN } from '../../scripts/color-classes/map'

const SRC = path.resolve(__dirname, '../../src')

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) return files(full)
    return /\.(ts|tsx)$/.test(name) ? [full] : []
  })
}

describe('trava de cores (Fase V)', () => {
  it('nenhum arquivo de src/ usa classe da paleta antiga', () => {
    const offenders: string[] = []
    for (const file of files(SRC)) {
      const lines = readFileSync(file, 'utf8').split('\n')
      lines.forEach((line, i) => {
        LEGACY_COLOR_PATTERN.lastIndex = 0
        for (const match of line.matchAll(LEGACY_COLOR_PATTERN)) {
          // `accent`/`accent-foreground` dos primitivos shadcn são variáveis semânticas, não a paleta
          if (file.includes(`${path.sep}components${path.sep}ui${path.sep}`) && /(^|:)(bg|text)-accent(-foreground)?$/.test(match[0])) continue
          offenders.push(`${path.relative(SRC, file)}:${i + 1} ${match[0]}`)
        }
      })
    }
    expect(offenders).toEqual([])
  })

  it('nenhum arquivo de src/ usa hex de cor fora de dados de seed', () => {
    const offenders = files(SRC)
      .filter((file) => !file.endsWith(`${path.sep}server${path.sep}seed.ts`) && !file.includes(`${path.sep}lib${path.sep}theme${path.sep}`))
      .flatMap((file) => readFileSync(file, 'utf8').split('\n').map((line, i) => [file, i + 1, line] as const))
      .filter(([, , line]) => /#[0-9a-fA-F]{6}\b/.test(line))
      .map(([file, n]) => `${path.relative(SRC, file)}:${n}`)
    expect(offenders).toEqual([])
  })
})
```

Run: `npx vitest run tests/unit/no-legacy-colors.test.ts`
Expected: PASS (as Tasks 3, 4 e 6 já limparam `src/`). Se falhar, a lista mostra onde: corrigir o **arquivo** com a tabela da Task 5, nunca afrouxar a trava.

- [ ] **Step 2: Remover a paleta antiga do `tailwind.config.ts`**

Substituir o arquivo por:

```ts
import type { Config } from 'tailwindcss'

// Cores e raios vivem em src/app/globals.css (tokens da Fase V, fonte em src/lib/theme/tokens.ts).
// Aqui fica só a família tipográfica, que o teste de design tokens verifica.
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Manrope', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
}

export default config
```

- [ ] **Step 3: Limpar o `globals.css`**

1. Apagar o bloco `:root { --color-gray-0 … --color-warning-700 }` do fim do arquivo e o comentário "TEMPORÁRIO até a Task 7" que o precede (manter a linha `@config "../../tailwind.config.ts";`).
2. No `@theme inline`, trocar o bloco "TEMPORÁRIO até a Task 7: `accent`…" por:

```css
  /* `accent` é o realce neutro do shadcn (itens de menu, comando). A cor da marca é `destaque`. */
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
```

3. No bloco `:root` de mapeamento shadcn, acrescentar:

```css
  --accent: var(--superficie-2);
  --accent-foreground: var(--texto-forte);
```

- [ ] **Step 4: Atualizar `tests/unit/design-tokens.test.ts`**

```ts
// tests/unit/design-tokens.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import tailwindConfig from '../../tailwind.config'
import { TOKEN_NAMES } from '@/lib/theme/tokens'

describe('design tokens', () => {
  it('expõe todos os tokens semânticos como cor utilitária do Tailwind', () => {
    const css = readFileSync(path.resolve(__dirname, '../../src/app/globals.css'), 'utf8')
    for (const name of TOKEN_NAMES) {
      expect(css, `--color-${name}`).toContain(`--color-${name}: var(--${name});`)
    }
  })

  it('não expõe mais as escalas de cor antigas', () => {
    const colors = tailwindConfig.theme?.extend?.colors as Record<string, unknown> | undefined
    expect(colors).toBeUndefined()
  })

  it('expõe Manrope e JetBrains Mono como fontes', () => {
    const fontFamily = tailwindConfig.theme?.extend?.fontFamily as Record<string, string[]>
    expect(fontFamily.sans[0]).toBe('Manrope')
    expect(fontFamily.mono[0]).toBe('JetBrains Mono')
  })
})
```

(A verificação de contraste dos dois temas fica em `tests/unit/theme-tokens.test.ts`, da Task 1.)

- [ ] **Step 5: Verificação completa**

Run: `npx tsc --noEmit`
Expected: sem erros.

Run: `npm run lint`
Expected: nenhum erro novo além dos 5 pré-existentes.

Run (bloqueante, `timeout: 600000`): `npm run build`
Expected: conclui.

Run (bloqueante, `timeout: 600000`): `npm run test`
Expected: tudo PASS; número de testes = linha de base da Task 0 + os testes novos desta fase.

- [ ] **Step 6: Commit**

```bash
git add tests/unit/no-legacy-colors.test.ts tests/unit/design-tokens.test.ts tailwind.config.ts src/app/globals.css
git commit -m "chore(tema): remove paleta antiga e trava reintroducao de cor fixa em src/

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 8: Captura visual das 32 rotas nos dois temas

**Files:**
- Create: `scripts/capture-screens.ts`
- Modify: `package.json` (scripts `capture:dev` e `capture:screens`), `.gitignore` (nada — a saída vai para `.superpowers/`, já ignorado)

**Interfaces:**
- Consumes: seed local (`npm run seed:local`, usuários `*@steelfit.demo` com senha `demo-senha-123`), `profiles.ui_theme` (Task 2), Playwright `chromium`.
- Produces: `.superpowers/capturas/v1/<tema>/<rota>.png` (64 arquivos) e `.superpowers/capturas/v1/index.html` (galeria lado a lado).

- [ ] **Step 1: Popular o banco LOCAL**

Run: `npm run seed:local`
Expected: imprime `Alvo: http://127.0.0.1:54321` e "Organização de demonstração criada" (ou "já existia"). Se a URL impressa **não** for 127.0.0.1, interromper: é a nuvem.

- [ ] **Step 2: Scripts no `package.json`**

```json
    "capture:dev": "dotenv -e .env.test -- next dev -p 3100",
    "capture:screens": "dotenv -e .env.test -- tsx scripts/capture-screens.ts",
```

- [ ] **Step 3: `scripts/capture-screens.ts`**

```ts
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { chromium, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../src/types/database.types'

const BASE = 'http://localhost:3100'
const OUT = path.resolve(__dirname, '../.superpowers/capturas/v1')
const EMAIL = 'carla.mendes@steelfit.demo'
const PASSWORD = 'demo-senha-123'
const THEMES = ['dark', 'light'] as const

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url)) {
  console.error(`RECUSADO: ${url} não é o Supabase local.`)
  process.exit(1)
}
const admin = createClient<Database>(url, process.env.SUPABASE_SERVICE_ROLE_KEY!)

async function firstId(table: 'contacts' | 'companies' | 'deals' | 'leads' | 'automations' | 'conversations', orgId: string) {
  const { data } = await admin.from(table).select('id').eq('organization_id', orgId).limit(1).maybeSingle()
  return data?.id ?? '00000000-0000-0000-0000-000000000000'
}

function slug(route: string) {
  return route === '/' ? 'inicio' : route.replace(/^\//, '').replace(/[/?=&]/g, '_')
}

async function shoot(page: Page, theme: string, route: string) {
  await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(400)
  const file = path.join(OUT, theme, `${slug(route)}.png`)
  await page.screenshot({ path: file, fullPage: false })
  return { route, file: path.relative(OUT, file) }
}

async function main() {
  const { data: user } = await admin.from('profiles').select('id').eq('email', EMAIL).single()
  const { data: membership } = await admin.from('memberships').select('organization_id').eq('user_id', user!.id).limit(1).single()
  const orgId = membership!.organization_id

  const [contact, company, deal, lead, automation, conversation] = await Promise.all([
    firstId('contacts', orgId), firstId('companies', orgId), firstId('deals', orgId),
    firstId('leads', orgId), firstId('automations', orgId), firstId('conversations', orgId),
  ])

  const publicRoutes = ['/login', '/signup', '/recuperar-senha', '/definir-senha', '/invite/token-invalido']
  const appRoutes = [
    '/', '/leads', `/leads/${lead}`, '/contacts', `/contacts/${contact}`, '/companies', `/companies/${company}`,
    '/deals', `/deals/${deal}`, '/pipeline', '/tasks', '/calendar', '/conversations', `/conversations/${conversation}`,
    '/reports', '/reports/funnel', '/reports/pipeline', '/reports/forecast', '/reports/sellers', '/reports/sources',
    '/reports/losses', '/goals', '/automations', '/automations/new', `/automations/${automation}`, '/products',
    '/notifications', '/settings', '/settings/pipelines', '/settings/teams', '/settings/permissions', '/onboarding',
  ]

  const browser = await chromium.launch()
  const shots: Record<string, { route: string; file: string }[]> = {}

  for (const theme of THEMES) {
    mkdirSync(path.join(OUT, theme), { recursive: true })
    await admin.from('profiles').update({ ui_theme: theme }).eq('id', user!.id)
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await context.addCookies([{ name: 'ef_theme', value: theme, url: BASE }])
    const page = await context.newPage()
    shots[theme] = []

    for (const route of publicRoutes) shots[theme].push(await shoot(page, theme, route))

    await page.goto(`${BASE}/login`)
    await page.getByLabel('E-mail').fill(EMAIL)
    await page.getByLabel('Senha').fill(PASSWORD)
    await page.getByRole('button', { name: 'Entrar' }).click()
    await page.waitForURL(`${BASE}/`)

    for (const route of appRoutes) shots[theme].push(await shoot(page, theme, route))
    await context.close()
  }
  await browser.close()
  await admin.from('profiles').update({ ui_theme: 'dark' }).eq('id', user!.id)

  const rows = shots.dark.map((d, i) => `
    <section><h2>${d.route}</h2>
      <div class="pair"><figure><img src="${d.file}" loading="lazy"><figcaption>Petróleo</figcaption></figure>
      <figure><img src="${shots.light[i].file}" loading="lazy"><figcaption>Gelo</figcaption></figure></div>
    </section>`).join('')
  writeFileSync(path.join(OUT, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Capturas V.1</title>
    <style>body{font-family:system-ui;margin:24px;background:#222;color:#eee}h2{font-family:monospace;font-size:14px}
    .pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}img{width:100%;border:1px solid #444}
    figcaption{font-size:12px;opacity:.7}section{margin-bottom:36px}</style>${rows}`)
  console.log(`${shots.dark.length + shots.light.length} capturas em ${OUT}`)
}

main().catch((error) => { console.error(error); process.exit(1) })
```

Antes de rodar, conferir os rótulos do formulário de login em `src/components/auth/login-form.tsx` (`E-mail`, `Senha`, botão `Entrar`) e ajustar os três seletores se forem diferentes.

- [ ] **Step 4: Instalar o navegador e capturar**

Run: `npx playwright install chromium`

Em um terminal (Bash com `run_in_background: true` é permitido **só** para o servidor de desenvolvimento, que não termina sozinho): `npm run capture:dev`
Esperar `Ready` no log.

Run (bloqueante, `timeout: 600000`): `npm run capture:screens`
Expected: `74 capturas em …/.superpowers/capturas/v1` (37 rotas × 2 temas: as 32 páginas mais as variações com id).

Encerrar o servidor de desenvolvimento.

- [ ] **Step 5: Revisar a galeria**

Abrir `.superpowers/capturas/v1/index.html` e verificar, **tela por tela, nos dois temas**:
1. nenhum bloco branco sobrando no escuro nem bloco escuro no claro;
2. texto legível sobre todo fundo (atenção a cabeçalhos de tabela, chips e estados vazios);
3. nada com raio grande ou pílula;
4. gráficos dos Relatórios usando a paleta do tema;
5. barra lateral com os três grupos e contadores.

Registrar cada problema como `rota — tema — o que está errado`. Problemas de cor/contraste são corrigidos nesta task (commit separado por correção); problemas de **layout** não são desta sub-fase e vão para a lista de pendências da V.2+.

- [ ] **Step 6: Mostrar ao usuário**

O controlador (não o subagente) publica a galeria para o usuário revisar antes de fechar a V.1, e só segue com a aprovação dele.

- [ ] **Step 7: Commit do script**

```bash
git add scripts/capture-screens.ts package.json
git commit -m "chore(tema): captura das rotas nos dois temas para revisao visual

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Fora desta sub-fase (vai para V.2–V.4)

Funil reto, cartão K1, `dnd-kit`, painel lateral do negócio (V.2); Fila do dia (V.3); fila de resposta e `last_message_direction` (V.4). Nenhuma tela muda de **layout** na V.1 — só de pele.
