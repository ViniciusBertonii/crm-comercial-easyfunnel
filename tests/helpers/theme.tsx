import type { ReactElement } from 'react'
import { render } from '@testing-library/react'
import { ThemeProvider } from '@/components/theme/theme-provider'
import type { Theme } from '@/lib/theme/theme'

/** Renderiza dentro do ThemeProvider, como o layout autenticado faz. */
export function renderWithTheme(ui: ReactElement, theme: Theme = 'dark') {
  return render(<ThemeProvider initialTheme={theme}>{ui}</ThemeProvider>)
}
