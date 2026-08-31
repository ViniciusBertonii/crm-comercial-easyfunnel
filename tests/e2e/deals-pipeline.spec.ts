// tests/e2e/deals-pipeline.spec.ts
import { test, expect } from '@playwright/test'

test('cria um negócio a partir de um contato, move para perdido com motivo e vê no histórico', async ({ page }) => {
  const uniqueEmail = `e2e-deals-${Date.now()}@teste.local`

  await page.goto('/signup')
  await page.getByLabel('Nome completo').fill('Usuário E2E Deals')
  await page.getByLabel('E-mail').fill(uniqueEmail)
  await page.getByLabel('Senha').fill('senha-forte-123')
  await page.getByRole('button', { name: 'Criar conta' }).click()

  await expect(page.getByRole('heading', { name: 'Como se chama sua empresa?' })).toBeVisible()
  await page.getByPlaceholder('Nome da empresa').fill('Empresa E2E Deals')
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Crie seu primeiro pipeline')).toBeVisible()
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Convide seu time')).toBeVisible()
  await page.getByRole('button', { name: 'Pular por enquanto' }).click()
  await expect(page).toHaveURL('/')

  await page.getByRole('link', { name: 'Contatos' }).click()
  await expect(page).toHaveURL('/contacts')
  await page.getByRole('button', { name: 'Novo contato' }).click()
  await page.getByLabel('Nome').fill('Contato E2E Deals')
  await page.getByRole('button', { name: 'Criar contato' }).click()

  const contactLink = page.getByRole('link', { name: 'Contato E2E Deals' })
  await expect(contactLink).toBeVisible()
  await contactLink.click()
  await expect(page.getByRole('heading', { name: 'Contato E2E Deals' })).toBeVisible()

  // Motivo de perda precisa existir antes do drag para a etapa "perdido".
  await page.goto('/settings/pipelines')
  await page.getByPlaceholder('Novo motivo de perda').fill('Preço')
  await page.getByRole('button', { name: /^adicionar$/i }).click()
  await expect(page.getByText('Preço')).toBeVisible()

  await page.goto('/deals?new=1')
  await page.getByLabel('Título').fill('Negócio E2E')
  await page.getByRole('button', { name: 'Selecionar contato' }).click()
  await page.getByRole('option', { name: 'Contato E2E Deals' }).click()
  await page.getByRole('button', { name: /^criar negócio$/i }).click()

  // `createDeal` é uma Server Action assíncrona — o drawer só fecha depois que ela resolve. Sem
  // esperar isso, o `page.goto` abaixo navega antes da criação terminar e cancela a request.
  await expect(page.getByRole('heading', { name: 'Novo negócio' })).not.toBeVisible()

  await page.goto('/pipeline')
  await expect(page.getByText('Negócio E2E')).toBeVisible()

  // Drag-and-drop nativo de verdade num browser real — diferente do teste unitário do
  // KanbanBoard (Task 13), que roda em jsdom e usa `fireEvent.drop(coluna, { dataTransfer })`
  // direto, sem nunca exercitar o `onDragStart` do card (que é quem chama
  // `dataTransfer.setData(...)`).
  //
  // `card.dragTo(lostColumn)` (a API de alto nível do Playwright) e uma sequência manual de
  // `mouse.move`/`down`/`up` foram testadas e não disparam o `drop` nativo de forma confiável
  // neste ambiente: o Chromium automatizado via CDP não reconhece de forma consistente o gesto
  // de iniciar um HTML5 drag a partir de mousedown+mousemove sintéticos aqui (confirmado
  // interativamente com o browser tool antes de trocar de abordagem). Em vez de simular o gesto
  // de mouse, disparamos a sequência real de `DragEvent`s do HTML5 Drag and Drop (dragstart →
  // dragenter → dragover → drop → dragend) com um `DataTransfer` de verdade, direto no DOM do
  // Chromium real — isso ainda exercita o `onDragStart` do card e o `onDrop` da coluna
  // (o código de produção real, não um mock), só não passa pela simulação do gesto de mouse.
  await page.evaluate(() => {
    const card = Array.from(document.querySelectorAll<HTMLElement>('[draggable="true"]'))
      .find((el) => el.textContent?.includes('Negócio E2E'))
    const column = document.querySelector<HTMLElement>('[aria-label="Coluna Fechado perdido"]')
    if (!card || !column) throw new Error('Card do negócio ou coluna "Fechado perdido" não encontrados para o drag-and-drop.')

    const dataTransfer = new DataTransfer()
    const fire = (type: string, target: HTMLElement) =>
      target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }))

    fire('dragstart', card)
    fire('dragenter', column)
    fire('dragover', column)
    fire('drop', column)
    fire('dragend', card)
  })

  // `getByLabel('Motivo da perda')` sozinho é ambíguo: o próprio `<div role="dialog">` do Radix
  // tem esse texto como nome acessível (via `aria-labelledby` apontando pro `DialogTitle`), então
  // bate tanto no diálogo quanto no `<select aria-label="Motivo da perda">` de fato. Escopar pelo
  // diálogo resolve.
  const lossReasonDialog = page.getByRole('dialog', { name: 'Motivo da perda' })
  await expect(lossReasonDialog.getByRole('heading', { name: 'Motivo da perda' })).toBeVisible()
  await lossReasonDialog.getByLabel('Motivo da perda').selectOption({ label: 'Preço' })
  await lossReasonDialog.getByRole('button', { name: 'Confirmar perda' }).click()

  await expect(page.getByRole('list', { name: 'Coluna Fechado perdido' }).getByText('Negócio E2E')).toBeVisible()

  // O card no kanban é só visual (sem link/onClick) — abrir o detalhe do negócio passa pela
  // lista em /deals, que já tem um link real para /deals/[id] (Task 16).
  await page.goto('/deals')
  await page.getByRole('link', { name: 'Negócio E2E' }).click()
  await expect(page.getByText('Negócio mudou de etapa')).toBeVisible()
})
