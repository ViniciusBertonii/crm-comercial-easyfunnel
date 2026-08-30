// tests/e2e/signup-onboarding.spec.ts
import { test, expect } from '@playwright/test'

test('um novo usuario cria conta, completa o onboarding e chega ao shell do CRM', async ({ page }) => {
  const uniqueEmail = `e2e-${Date.now()}@teste.local`

  await page.goto('/signup')
  await page.getByLabel('Nome completo').fill('Usuário E2E')
  await page.getByLabel('E-mail').fill(uniqueEmail)
  await page.getByLabel('Senha').fill('senha-forte-123')
  await page.getByRole('button', { name: 'Criar conta' }).click()

  await expect(page.getByRole('heading', { name: 'Como se chama sua empresa?' })).toBeVisible()
  await page.getByPlaceholder('Nome da empresa').fill('Empresa E2E')
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Crie seu primeiro pipeline')).toBeVisible()
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Convide seu time')).toBeVisible()
  await page.getByRole('button', { name: 'Pular por enquanto' }).click()

  await expect(page).toHaveURL('/')
  await expect(page.getByTestId('sidebar')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Tarefas' })).toBeVisible()
})
