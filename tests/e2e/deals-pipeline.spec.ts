// tests/e2e/deals-pipeline.spec.ts
import { test, expect, type Page } from '@playwright/test'

// Cada `test()` do Playwright roda em um contexto de browser novo (sem sessão nem dados
// compartilhados com outros testes do arquivo) — por isso este setup (signup + contato +
// negócio) é repetido em cada teste que precisa de um "Negócio E2E" na tela, em vez de
// assumir o estado deixado por um teste anterior.
async function createDealOnPipeline(page: Page) {
  const uniqueEmail = `e2e-deals-${Date.now()}-${Math.random().toString(36).slice(2)}@teste.local`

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
}

test('cria um negócio a partir de um contato, move para perdido com motivo e vê no histórico', async ({ page }) => {
  await createDealOnPipeline(page)

  // O quadro usa dnd-kit (eventos de ponteiro), então o mouse real do Playwright
  // exercita o mesmo caminho do usuário — incluindo a distância de ativação de 6px.
  const card = page.locator('article', { hasText: 'Negócio E2E' }).first()
  const lostColumn = page.getByRole('list', { name: 'Etapa Fechado perdido' })

  const cardBox = (await card.boundingBox())!
  await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2)
  await page.mouse.down()
  // Passa da distância de ativação de 6px antes de medir a coluna: "Fechado perdido" fica
  // mais larga durante o arrasto (96px → 200px, ver `ClosedColumn`), e como "Fechado ganho"
  // vem antes dela na mesma fileira, o alargamento das colunas fechadas desloca a "Fechado
  // perdido" para a direita. Medir a caixa antes do arrasto começar mira na posição de
  // repouso, que já não é onde a coluna está depois que o arrasto ativa.
  await page.mouse.move(cardBox.x + cardBox.width / 2 + 20, cardBox.y + cardBox.height / 2, { steps: 5 })
  // Espera o React repintar a largura alargada (200px) antes de medir a caixa — sem isso a
  // medição pode capturar a posição de repouso, um instante antes do re-render do estado
  // de arrasto (`isDragging`) chegar ao DOM.
  await expect(lostColumn).toHaveCSS('width', '200px')
  // O quadro rola horizontalmente (`overflow-x-auto`) e a coluna "Fechado perdido" fica fora
  // da viewport com 6 etapas abertas — `boundingBox()` não rola a página como as ações de
  // alto nível do Playwright (`click`, `hover`) fazem, então sem isso a caixa medida cai fora
  // da viewport visível e o `mouse.move` mira em coordenadas inexistentes na tela.
  await lostColumn.scrollIntoViewIfNeeded()
  const columnBox = (await lostColumn.boundingBox())!
  await page.mouse.move(columnBox.x + columnBox.width / 2, columnBox.y + columnBox.height / 2, { steps: 15 })
  await page.mouse.up()

  // `getByLabel('Motivo da perda')` sozinho é ambíguo: o próprio `<div role="dialog">` do Radix
  // tem esse texto como nome acessível (via `aria-labelledby` apontando pro `DialogTitle`), então
  // bate tanto no diálogo quanto no `<select aria-label="Motivo da perda">` de fato. Escopar pelo
  // diálogo resolve.
  const lossReasonDialog = page.getByRole('dialog', { name: 'Motivo da perda' })
  await expect(lossReasonDialog.getByRole('heading', { name: 'Motivo da perda' })).toBeVisible()
  await lossReasonDialog.getByLabel('Motivo da perda').selectOption({ label: 'Preço' })
  await lossReasonDialog.getByRole('button', { name: 'Confirmar perda' }).click()

  // Um negócio que fecha SAI do quadro: as colunas Ganho/Perdido mostram só o total do mês,
  // não cartões (spec C.1). Então o que se verifica aqui é o desaparecimento do cartão do
  // quadro, e a etapa nova é confirmada logo abaixo, na página do negócio.
  await expect(page.locator('article', { hasText: 'Negócio E2E' })).toHaveCount(0)

  // O card no quadro hoje é um <button> que abre o painel lateral (Task 9) — mas o painel
  // já fechou (etapa fechada não desenha cartão) e o clique deste teste é sobre outro
  // fluxo (o histórico de etapa). O caminho de abrir/fechar o painel pelo cartão tem
  // teste dedicado logo abaixo.
  await page.goto('/deals')
  await page.getByRole('link', { name: 'Negócio E2E' }).click()
  await expect(page.getByText('Negócio mudou de etapa')).toBeVisible()
})

test('arrastar mostra o espaço de destino e soltar move o cartão', async ({ page }) => {
  await createDealOnPipeline(page)

  const card = page.locator('article', { hasText: 'Negócio E2E' }).first()
  // O pipeline padrão (`DEFAULT_STAGES` em src/server/pipelines.ts) já nasce com várias
  // etapas abertas ("Novo Lead", "Contato realizado", ...) — a segunda é o alvo do arrasto.
  const alvo = page.getByRole('list', { name: /^Etapa / }).nth(1)

  await alvo.scrollIntoViewIfNeeded()
  const cardBox = (await card.boundingBox())!
  const alvoBox = (await alvo.boundingBox())!
  await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(alvoBox.x + alvoBox.width / 2, alvoBox.y + 40, { steps: 15 })

  // O espaço tracejado aparece na posição em que o cartão vai ficar.
  await expect(page.locator('[data-espaco-destino="true"]')).toBeVisible()

  await page.mouse.up()
  await expect(alvo.locator('article', { hasText: 'Negócio E2E' })).toBeVisible()
  await expect(page.locator('[data-espaco-destino="true"]')).toHaveCount(0)
})

test('clicar no cartão abre o painel lateral do negócio e Esc fecha', async ({ page }) => {
  await createDealOnPipeline(page)

  // O cartão do quadro é um <button> (não é mais só visual): clicar nele abre o painel
  // lateral do negócio, é a interação principal da fase e não tinha cobertura e2e.
  await page.getByRole('button', { name: 'Abrir negócio de Contato E2E Deals' }).click()

  await expect(page).toHaveURL(/[?&]negocio=/)
  const drawer = page.getByRole('dialog')
  await expect(drawer.getByRole('heading', { name: 'Contato E2E Deals' })).toBeVisible()

  await page.keyboard.press('Escape')

  await expect(drawer).not.toBeVisible()
  await expect(page).not.toHaveURL(/[?&]negocio=/)
})
