import { test, expect } from '@playwright/test'

test('Home mostra a central de trabalho com os 6 widgets em estado vazio para uma organização nova', async ({ page }) => {
  const uniqueEmail = `e2e-home-${Date.now()}@teste.local`

  await page.goto('/signup')
  await page.getByLabel('Nome completo').fill('Usuário E2E Home')
  await page.getByLabel('E-mail').fill(uniqueEmail)
  await page.getByLabel('Senha').fill('senha-forte-123')
  await page.getByRole('button', { name: 'Criar conta' }).click()

  await expect(page.getByRole('heading', { name: 'Como se chama sua empresa?' })).toBeVisible()
  await page.getByPlaceholder('Nome da empresa').fill('Empresa E2E Home')
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Crie seu primeiro pipeline')).toBeVisible()
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Convide seu time')).toBeVisible()
  await page.getByRole('button', { name: 'Pular por enquanto' }).click()
  await expect(page).toHaveURL('/')

  await expect(page.getByRole('heading', { name: 'Central de trabalho' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Minhas tarefas de hoje' })).toBeVisible()
  await expect(page.getByText('Nenhuma tarefa por aqui. Bom trabalho! 🎉')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Negócios que precisam de atenção' })).toBeVisible()
  await expect(page.getByText('Nenhum negócio precisando de atenção agora.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Resumo pessoal' })).toBeVisible()
  await expect(page.getByText('R$ 0,00')).toBeVisible()
})
