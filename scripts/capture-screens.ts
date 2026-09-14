import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { chromium, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../src/types/database.types'

const BASE = 'http://localhost:3100'
const OUT = path.resolve(__dirname, '../.superpowers/capturas/v1')
const EMAIL = 'carla.mendes@steelfit.demo'
const PASSWORD = 'demo-senha-123'
const THEMES = ['dark', 'light'] as const

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url)) {
  console.error(`RECUSADO: ${url} não é o Supabase local.`)
  process.exit(1)
}
const admin = createClient<Database>(url, process.env.SUPABASE_SERVICE_ROLE_KEY!)

async function firstId(table: 'contacts' | 'companies' | 'deals' | 'leads' | 'automations' | 'conversations', orgId: string) {
  const { data } = await admin.from(table).select('id').eq('organization_id', orgId).limit(1).maybeSingle()
  return data?.id ?? '00000000-0000-0000-0000-000000000000'
}

function slug(route: string) {
  return route === '/' ? 'inicio' : route.replace(/^\//, '').replace(/[/?=&]/g, '_')
}

async function shoot(page: Page, theme: string, route: string) {
  await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(400)
  const file = path.join(OUT, theme, `${slug(route)}.png`)
  await page.screenshot({ path: file, fullPage: false })
  return { route, file: path.relative(OUT, file) }
}

async function main() {
  const { data: user } = await admin.from('profiles').select('id').eq('email', EMAIL).single()
  const { data: membership } = await admin.from('memberships').select('organization_id').eq('user_id', user!.id).limit(1).single()
  const orgId = membership!.organization_id

  const [contact, company, deal, lead, automation, conversation] = await Promise.all([
    firstId('contacts', orgId), firstId('companies', orgId), firstId('deals', orgId),
    firstId('leads', orgId), firstId('automations', orgId), firstId('conversations', orgId),
  ])

  const publicRoutes = ['/login', '/signup', '/recuperar-senha', '/definir-senha', '/invite/token-invalido']
  const appRoutes = [
    '/', '/leads', `/leads/${lead}`, '/contacts', `/contacts/${contact}`, '/companies', `/companies/${company}`,
    '/deals', `/deals/${deal}`, '/pipeline', `/pipeline?negocio=${deal}`, '/tasks', '/calendar', '/conversations', `/conversations/${conversation}`,
    '/reports', '/reports/funnel', '/reports/pipeline', '/reports/forecast', '/reports/sellers', '/reports/sources',
    '/reports/losses', '/goals', '/automations', '/automations/new', `/automations/${automation}`, '/products',
    '/notifications', '/settings', '/settings/pipelines', '/settings/teams', '/settings/permissions', '/onboarding',
  ]

  const browser = await chromium.launch()
  const shots: Record<string, { route: string; file: string }[]> = {}

  for (const theme of THEMES) {
    mkdirSync(path.join(OUT, theme), { recursive: true })
    await admin.from('profiles').update({ ui_theme: theme }).eq('id', user!.id)
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await context.addCookies([{ name: 'ef_theme', value: theme, url: BASE }])
    const page = await context.newPage()
    shots[theme] = []

    for (const route of publicRoutes) shots[theme].push(await shoot(page, theme, route))

    await page.goto(`${BASE}/login`)
    await page.getByLabel('E-mail').fill(EMAIL)
    await page.getByLabel('Senha').fill(PASSWORD)
    await page.getByRole('button', { name: 'Entrar' }).click()
    await page.waitForURL(`${BASE}/`)

    for (const route of appRoutes) shots[theme].push(await shoot(page, theme, route))
    await context.close()
  }
  await browser.close()
  await admin.from('profiles').update({ ui_theme: 'dark' }).eq('id', user!.id)

  const rows = shots.dark.map((d, i) => `
    <section><h2>${d.route}</h2>
      <div class="pair"><figure><img src="${d.file}" loading="lazy"><figcaption>Petróleo</figcaption></figure>
      <figure><img src="${shots.light[i].file}" loading="lazy"><figcaption>Gelo</figcaption></figure></div>
    </section>`).join('')
  writeFileSync(path.join(OUT, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Capturas V.1</title>
    <style>body{font-family:system-ui;margin:24px;background:#222;color:#eee}h2{font-family:monospace;font-size:14px}
    .pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}img{width:100%;border:1px solid #444}
    figcaption{font-size:12px;opacity:.7}section{margin-bottom:36px}</style>${rows}`)
  console.log(`${shots.dark.length + shots.light.length} capturas em ${OUT}`)
}

main().catch((error) => { console.error(error); process.exit(1) })
