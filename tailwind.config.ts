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
