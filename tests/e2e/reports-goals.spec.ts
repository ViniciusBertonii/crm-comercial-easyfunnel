import { test, expect, type Page } from '@playwright/test'

// Usuários da org de demo "Steel Fit Academias" (ver `src/server/seed.ts`, `npm run seed`).
// Diferente de `home.spec.ts`/`deals-pipeline.spec.ts` (que criam uma org nova via /signup),
// este spec exercita `/reports` e `/goals` contra dados reais de demonstração — login direto
// com um usuário já existente, sem passar pelo onboarding.
async function login(page: Page, email: string) {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('demo-senha-123')
  await page.getByRole('button', { name: 'Entrar' }).click()
  // Timeout maior que o default (5s): a primeira chamada de auth do processo, logo após o
  // `npm run dev` subir a frio, pode demorar mais que isso para resolver.
  await expect(page).toHaveURL('/', { timeout: 15_000 })
}

test('gestor vê dashboard de relatórios, navega entre abas preservando o período e vê metas com progresso', async ({ page }) => {
  await login(page, 'rafael.souza@steelfit.demo')

  await page.goto('/reports')
  await expect(page.getByRole('heading', { name: 'Relatórios' })).toBeVisible()
  await expect(page.getByText('Sem dados no período')).not.toBeVisible()

  // Pelo menos um KpiCard com valor não vazio/zero — confirma que o dashboard carregou dados
  // reais do seed (Fase 7 populou ~10 negócios históricos nos últimos 90 dias).
  const dealsCreatedValue = page
    .locator('span', { hasText: 'Negócios criados' })
    .locator('xpath=following-sibling::span[1]')
  await expect(dealsCreatedValue).toBeVisible()
  await expect(dealsCreatedValue).not.toHaveText('0')

  // `getByLabel('Período')` sozinho é ambíguo: o próprio <select> tem seu nome acessível
  // computado como o texto do <label> concatenado com o texto de todas as <option> (não só
  // "Período"), e o gráfico de receita tem um `role="img"` com aria-label "Receita ganha por
  // período" — ambos contêm "período". Escopar por `<label>` (só o filtro de período tem um
  // `<label>` com esse texto) resolve.
  const periodSelect = page.locator('label', { hasText: 'Período' }).locator('select')

  // Muda o período para 90 dias antes de trocar de aba, para poder verificar que o filtro
  // sobrevive à navegação entre abas (feita via <Link> que reanexa a querystring atual).
  await periodSelect.selectOption({ label: 'Últimos 90 dias' })
  await expect(page).toHaveURL(/[?&]period=90d/)

  await page.getByRole('link', { name: 'Funil' }).click()
  await expect(page).toHaveURL(/\/reports\/funnel\?.*period=90d/)

  // Muda o período de novo, agora a partir da aba Funil — a página deve recarregar (nova
  // querystring, novo fetch no server component) sem lançar erro nem sumir com o layout.
  await page.locator('label', { hasText: 'Período' }).locator('select').selectOption({ label: 'Últimos 30 dias' })
  await expect(page).toHaveURL(/\/reports\/funnel\?.*period=30d/)
  await expect(page.getByRole('heading', { name: 'Relatórios' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Relatórios' })).toBeVisible()

  await page.goto('/goals')
  // A barra de progresso em si (`data-testid="goal-progress-fill"`) tem `width: {pct}%` inline —
  // numa meta com 0% de progresso ela colapsa pra largura zero, o que o Playwright trata como
  // "hidden" (sem bounding box). Isso é um estado legítimo, não um bug: checamos a existência
  // (>= 1 meta com barra de progresso) e a visibilidade do trilho ao redor (`w-full`, sempre com
  // largura não-nula), não do preenchimento em si.
  const progressFills = page.locator('[data-testid="goal-progress-fill"]')
  expect(await progressFills.count()).toBeGreaterThanOrEqual(1)
  await expect(progressFills.first().locator('..')).toBeVisible()
  await expect(page.getByText(/\d+%/).first()).toBeVisible()
})

test('vendedor não vê filtro de vendedor em relatórios nem o botão de criar meta', async ({ page }) => {
  await login(page, 'juliana.alves@steelfit.demo')

  await page.goto('/reports')
  await expect(page.getByRole('heading', { name: 'Relatórios' })).toBeVisible()
  await expect(page.getByLabel('Vendedor')).not.toBeVisible()

  await page.goto('/goals')
  await expect(page.getByRole('heading', { name: 'Metas' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Nova meta' })).not.toBeVisible()
})
