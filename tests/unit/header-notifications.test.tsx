import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Header } from '@/components/layout/header'
import { renderWithTheme } from '../helpers/theme'
import * as notificationsActions from '@/server/notifications.actions'

const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock }) }))
vi.mock('@/server/search.actions', () => ({ searchEntities: vi.fn().mockResolvedValue({ ok: true, data: [] }) }))
vi.mock('@/server/theme.actions', () => ({ setTheme: vi.fn().mockResolvedValue({ ok: true, data: 'light' }) }))
vi.mock('@/server/notifications.actions', () => ({
  markNotificationRead: vi.fn().mockResolvedValue({ ok: true, data: null }),
  markAllNotificationsRead: vi.fn().mockResolvedValue({ ok: true, data: null }),
}))

const notifications = [
  { id: 'n1', organization_id: 'org-1', recipient_id: 'u1', type: 'task_due', title: 'Tarefa vencendo', body: null, link_record_type: null, link_record_id: null, is_read: false, created_at: '2026-09-01T10:00:00Z' },
  { id: 'n2', organization_id: 'org-1', recipient_id: 'u1', type: 'automation_alert', title: 'Lead quente', body: null, link_record_type: 'lead', link_record_id: 'l1', is_read: true, created_at: '2026-09-01T09:00:00Z' },
] as never

describe('Header — notificações', () => {
  beforeEach(() => pushMock.mockClear())

  it('mostra o contador de não lidas e lista os títulos', async () => {
    renderWithTheme(<Header userEmail="ana@empresa.com" organizationId="org-1" initialNotifications={notifications} />)
    expect(screen.getByText('1')).toBeInTheDocument() // badge de contagem
    await userEvent.click(screen.getByLabelText(/notificações/i))
    expect(screen.getByText('Tarefa vencendo')).toBeInTheDocument()
    expect(screen.getByText('Lead quente')).toBeInTheDocument()
  })

  it('marcar uma como lida chama a action e some do contador', async () => {
    renderWithTheme(<Header userEmail="ana@empresa.com" organizationId="org-1" initialNotifications={notifications} />)
    await userEvent.click(screen.getByLabelText(/notificações/i))
    await userEvent.click(screen.getByText('Tarefa vencendo'))
    expect(notificationsActions.markNotificationRead).toHaveBeenCalledWith('n1')
    expect(screen.queryByText('1')).not.toBeInTheDocument()
  })

  it('marcar todas como lidas chama a action', async () => {
    renderWithTheme(<Header userEmail="ana@empresa.com" organizationId="org-1" initialNotifications={notifications} />)
    await userEvent.click(screen.getByLabelText(/notificações/i))
    await userEvent.click(screen.getByRole('button', { name: /marcar todas/i }))
    expect(notificationsActions.markAllNotificationsRead).toHaveBeenCalled()
  })

  it('usa initialUnreadCount (contagem real) em vez de derivar da lista truncada', () => {
    renderWithTheme(<Header userEmail="ana@empresa.com" organizationId="org-1" initialNotifications={notifications} initialUnreadCount={12} />)
    expect(screen.getByText('12')).toBeInTheDocument()
  })

  it('clicar numa notificação com link_record_type navega pro registro', async () => {
    renderWithTheme(<Header userEmail="ana@empresa.com" organizationId="org-1" initialNotifications={notifications} />)
    await userEvent.click(screen.getByLabelText(/notificações/i))
    await userEvent.click(screen.getByText('Lead quente'))
    expect(pushMock).toHaveBeenCalledWith('/leads/l1')
  })

  it('clicar numa notificação task_due sem link navega pra /tasks', async () => {
    renderWithTheme(<Header userEmail="ana@empresa.com" organizationId="org-1" initialNotifications={notifications} />)
    await userEvent.click(screen.getByLabelText(/notificações/i))
    await userEvent.click(screen.getByText('Tarefa vencendo'))
    expect(pushMock).toHaveBeenCalledWith('/tasks')
  })
})
