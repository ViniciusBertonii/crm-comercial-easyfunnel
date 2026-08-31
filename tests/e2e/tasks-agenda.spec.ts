// tests/e2e/tasks-agenda.spec.ts
import { test, expect } from '@playwright/test'

function todayLocalISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

test('cria tarefa a partir do contato, vê na central de tarefas e na agenda, conclui e vê na timeline', async ({ page }) => {
  const uniqueEmail = `e2e-tasks-${Date.now()}@teste.local`

  await page.goto('/signup')
  await page.getByLabel('Nome completo').fill('Usuário E2E Tarefas')
  await page.getByLabel('E-mail').fill(uniqueEmail)
  await page.getByLabel('Senha').fill('senha-forte-123')
  await page.getByRole('button', { name: 'Criar conta' }).click()

  await expect(page.getByRole('heading', { name: 'Como se chama sua empresa?' })).toBeVisible()
  await page.getByPlaceholder('Nome da empresa').fill('Empresa E2E Tarefas')
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Crie seu primeiro pipeline')).toBeVisible()
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Convide seu time')).toBeVisible()
  await page.getByRole('button', { name: 'Pular por enquanto' }).click()
  await expect(page).toHaveURL('/')

  await page.getByRole('link', { name: 'Contatos' }).click()
  await expect(page).toHaveURL('/contacts')
  await page.getByRole('button', { name: 'Novo contato' }).click()
  await page.getByLabel('Nome').fill('Contato E2E Tarefas')
  await page.getByRole('button', { name: 'Criar contato' }).click()

  const contactLink = page.getByRole('link', { name: 'Contato E2E Tarefas' })
  await expect(contactLink).toBeVisible()
  await contactLink.click()
  await expect(page.getByRole('heading', { name: 'Contato E2E Tarefas' })).toBeVisible()

  // Criar a tarefa a partir do painel "Tarefas e atividades" do Contato (Task 18), com data de
  // hoje calculada localmente (nunca via toISOString) para cair no bucket "Hoje" e aparecer na
  // visão de mês da Agenda sem precisar navegar entre meses.
  const dueDate = todayLocalISO()
  await page.getByRole('button', { name: '+ Tarefa' }).click()
  await page.getByLabel('Título').fill('Ligar para negociar')
  await page.getByLabel('Data').fill(dueDate)
  await page.getByLabel('Horário').fill('14:00')
  await page.getByRole('button', { name: /salvar tarefa/i }).click()

  // Painel do próprio Contato já reflete a tarefa criada (router.refresh() recarrega os dados do
  // Server Component). Escopado ao botão do item de tarefa (role="button") porque a Timeline, no
  // mesmo painel, também registra um evento "Tarefa criada: ..." com o mesmo título — usar
  // getByText simples aqui causa strict mode violation por casar os dois.
  await expect(page.getByRole('button', { name: /Ligar para negociar/ })).toBeVisible()

  await page.goto('/tasks')
  await expect(page.getByText('Ligar para negociar')).toBeVisible()

  await page.goto('/calendar')
  await expect(page.getByText(/Ligar para negociar/)).toBeVisible()

  // Clicar no evento abre a tarefa de origem para edição (mesmo diálogo, título pré-preenchido) —
  // fecha sem salvar para não interferir no restante do fluxo.
  await page.getByText(/Ligar para negociar/).click()
  await expect(page.getByRole('heading', { name: 'Editar tarefa' })).toBeVisible()
  await expect(page.getByLabel('Título')).toHaveValue('Ligar para negociar')
  await page.keyboard.press('Escape')

  await page.goto('/tasks')
  await page.getByRole('button', { name: 'Concluir' }).click()
  const completeDialog = page.getByRole('dialog', { name: 'Concluir tarefa' })
  await completeDialog.getByLabel('Resultado (opcional)').fill('Cliente confirmou reunião')
  await completeDialog.getByRole('button', { name: /^concluir$/i }).click()
  await expect(completeDialog.getByText('Tarefa concluída.')).toBeVisible()
  await completeDialog.getByRole('button', { name: 'Fechar' }).click()

  // Concluir remove o evento-espelho: a tarefa não aparece mais na Agenda.
  await page.goto('/calendar')
  await expect(page.getByText(/Ligar para negociar/)).not.toBeVisible()

  // Timeline do Contato mostra a conclusão e a atividade gerada com o resultado informado.
  await page.goto('/contacts')
  await page.getByRole('link', { name: 'Contato E2E Tarefas' }).click()
  await expect(page.getByText('Tarefa concluída: "Ligar para negociar"')).toBeVisible()
  await expect(page.getByText('Atividade registrada: Cliente confirmou reunião')).toBeVisible()
})
