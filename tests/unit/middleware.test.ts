import { describe, it, expect } from 'vitest'
import { isPublicPath, config } from '../../middleware'

describe('isPublicPath', () => {
  it('trata /login, /signup e /invite/* como públicas', () => {
    expect(isPublicPath('/login')).toBe(true)
    expect(isPublicPath('/signup')).toBe(true)
    expect(isPublicPath('/invite/abc-123')).toBe(true)
  })

  // Quem chega por link de convite ou de recuperação traz a sessão no fragmento da URL, que
  // nunca chega ao servidor: sem estas duas públicas, o middleware devolve a pessoa ao login.
  it('trata as telas de senha como públicas', () => {
    expect(isPublicPath('/definir-senha')).toBe(true)
    expect(isPublicPath('/recuperar-senha')).toBe(true)
  })

  it('trata rotas do app como protegidas', () => {
    expect(isPublicPath('/')).toBe(false)
    expect(isPublicPath('/leads')).toBe(false)
  })
})

describe('config.matcher — rota do cron de automação', () => {
  // Bug encontrado no PRIMEIRO deploy real (2026-09-07): o matcher pegava tudo que não fosse
  // asset estático, então `POST /api/automations/tick` — chamado pelo pg_cron, que autentica por
  // header `x-automation-secret` e NÃO tem cookie de sessão — era redirecionado para /login.
  // Verificado em produção: 307 tanto com o secret correto quanto com um errado. As automações
  // nunca teriam rodado, mesmo com o cron configurado. Nenhum teste pegava porque o matcher só
  // é aplicado pelo runtime do Next.js, não pelas chamadas diretas à função `middleware`.
  const matcher = config.matcher[0]
  const applies = (path: string) => new RegExp(`^${matcher}$`).test(path)

  it('não intercepta a rota chamada pelo cron', () => {
    expect(applies('/api/automations/tick')).toBe(false)
  })

  it('continua interceptando rotas de aplicação e outras rotas de API', () => {
    expect(applies('/')).toBe(true)
    expect(applies('/deals')).toBe(true)
    expect(applies('/api/qualquer-outra')).toBe(true)
  })
})
