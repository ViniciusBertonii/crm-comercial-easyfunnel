// tests/e2e/leads-to-contact.spec.ts
import { test, expect } from '@playwright/test'

test('cria um lead, converte em contato e adiciona uma nota', async ({ page }) => {
  const uniqueEmail = `e2e-leads-${Date.now()}@teste.local`

  await page.goto('/signup')
  await page.getByLabel('Nome completo').fill('Usuário E2E Leads')
  await page.getByLabel('E-mail').fill(uniqueEmail)
  await page.getByLabel('Senha').fill('senha-forte-123')
  await page.getByRole('button', { name: 'Criar conta' }).click()

  await expect(page.getByRole('heading', { name: 'Como se chama sua empresa?' })).toBeVisible()
  await page.getByPlaceholder('Nome da empresa').fill('Empresa E2E Leads')
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Crie seu primeiro pipeline')).toBeVisible()
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Convide seu time')).toBeVisible()
  await page.getByRole('button', { name: 'Pular por enquanto' }).click()
  await expect(page).toHaveURL('/')

  await page.getByRole('link', { name: 'Leads' }).click()
  await expect(page).toHaveURL('/leads')

  await page.getByRole('button', { name: 'Novo lead' }).click()
  await page.getByLabel('Nome').fill('Cliente E2E')
  await page.getByRole('button', { name: 'Criar lead' }).click()

  const leadLink = page.getByRole('link', { name: 'Cliente E2E' })
  await expect(leadLink).toBeVisible()
  await leadLink.click()

  await expect(page.getByRole('heading', { name: 'Cliente E2E' })).toBeVisible()
  await page.getByRole('button', { name: 'Converter em contato' }).click()
  await page.getByRole('button', { name: 'Confirmar conversão' }).click()

  await expect(page).toHaveURL(/\/contacts\/.+/)
  await expect(page.getByRole('heading', { name: 'Cliente E2E' })).toBeVisible()

  await page.getByLabel('Nova nota').fill('Primeira conversa realizada com sucesso.')
  await page.getByRole('button', { name: 'Adicionar nota' }).click()

  await expect(page.getByText('Primeira conversa realizada com sucesso.')).toBeVisible()
})
