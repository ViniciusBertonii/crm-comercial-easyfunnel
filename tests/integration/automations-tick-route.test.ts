import { describe, it, expect } from 'vitest'
import { POST } from '@/app/api/automations/tick/route'

describe('POST /api/automations/tick', () => {
  it('devolve 401 sem o header x-automation-secret correto', async () => {
    const request = new Request('http://localhost/api/automations/tick', {
      method: 'POST', headers: { 'x-automation-secret': 'errado' },
    })
    const response = await POST(request)
    expect(response.status).toBe(401)
  })

  it('devolve 401 sem nenhum header', async () => {
    const request = new Request('http://localhost/api/automations/tick', { method: 'POST' })
    const response = await POST(request)
    expect(response.status).toBe(401)
  })

  it('processa o tick e devolve 200 com { processed } quando o secret bate', async () => {
    const request = new Request('http://localhost/api/automations/tick', {
      method: 'POST', headers: { 'x-automation-secret': process.env.AUTOMATION_CRON_SECRET! },
    })
    const response = await POST(request)
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(typeof body.processed).toBe('number')
  }, 30000)
})
