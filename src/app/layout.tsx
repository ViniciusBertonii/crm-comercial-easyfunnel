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
