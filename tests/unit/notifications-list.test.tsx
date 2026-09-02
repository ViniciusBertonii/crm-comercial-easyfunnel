import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NotificationsList } from '@/components/notifications/notifications-list'
import * as notificationsActions from '@/server/notifications.actions'

const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock }) }))
vi.mock('@/server/notifications.actions', () => ({
  markNotificationRead: vi.fn().mockResolvedValue({ ok: true, data: null }),
  markAllNotificationsRead: vi.fn().mockResolvedValue({ ok: true, data: null }),
}))

const notifications = [
  { id: 'n1', organization_id: 'org-1', recipient_id: 'u1', type: 'task_due', title: 'Tarefa vencendo', body: null, link_record_type: null, link_record_id: null, is_read: false, created_at: '2026-09-01T10:00:00Z' },
  { id: 'n2', organization_id: 'org-1', recipient_id: 'u1', type: 'automation_alert', title: 'Lead quente', body: null, link_record_type: 'lead', link_record_id: 'l1', is_read: true, created_at: '2026-09-01T09:00:00Z' },
] as never

describe('<NotificationsList>', () => {
  beforeEach(() => pushMock.mockClear())

  it('lista todas por padrão e filtra só não lidas ao marcar o checkbox', async () => {
    render(<NotificationsList initialNotifications={notifications} />)
    expect(screen.getByText('Tarefa vencendo')).toBeInTheDocument()
    expect(screen.getByText('Lead quente')).toBeInTheDocument()

    await userEvent.click(screen.getByLabelText(/só não lidas/i))
    expect(screen.getByText('Tarefa vencendo')).toBeInTheDocument()
    expect(screen.queryByText('Lead quente')).not.toBeInTheDocument()
  })

  it('marcar como lida chama a action e some o botão da linha', async () => {
    render(<NotificationsList initialNotifications={notifications} />)
    await userEvent.click(screen.getByRole('button', { name: /marcar como lida/i }))
    expect(notificationsActions.markNotificationRead).toHaveBeenCalledWith('n1')
    expect(screen.queryByRole('button', { name: /marcar como lida/i })).not.toBeInTheDocument()
  })

  it('clicar no título de uma notificação com link navega pro registro e marca como lida', async () => {
    render(<NotificationsList initialNotifications={notifications} />)
    await userEvent.click(screen.getByText('Lead quente'))
    expect(pushMock).toHaveBeenCalledWith('/leads/l1')
    expect(notificationsActions.markNotificationRead).toHaveBeenCalledWith('n2')
  })
})
