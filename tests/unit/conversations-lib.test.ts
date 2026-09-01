import { describe, it, expect } from 'vitest'
import {
  defaultInboxFilter, filterConversations, totalUnread, CHANNEL_LABELS, CHANNEL_ORDER, CHANNEL_ICONS,
} from '@/lib/conversations'

const base = (over: Partial<{ id: string; assigneeId: string | null; lastMessageAt: string | null; createdAt: string; unreadCount: number; status: 'open' | 'closed' }>) => ({
  id: 'x', assigneeId: null, lastMessageAt: null, createdAt: '2026-08-01T00:00:00Z', unreadCount: 0, status: 'open' as const, ...over,
})

describe('defaultInboxFilter', () => {
  it('papéis de visão da organização abrem em "all"', () => {
    expect(defaultInboxFilter('admin')).toBe('all')
    expect(defaultInboxFilter('gestor')).toBe('all')
    expect(defaultInboxFilter('visualizador')).toBe('all')
  })
  it('vendedor e sdr abrem em "mine"', () => {
    expect(defaultInboxFilter('vendedor')).toBe('mine')
    expect(defaultInboxFilter('sdr')).toBe('mine')
  })
})

describe('filterConversations', () => {
  const me = 'user-me'
  const list = [
    base({ id: 'a', assigneeId: me, lastMessageAt: '2026-08-10T00:00:00Z' }),
    base({ id: 'b', assigneeId: 'user-other', lastMessageAt: '2026-08-20T00:00:00Z' }),
    base({ id: 'c', assigneeId: null, lastMessageAt: null, createdAt: '2026-08-05T00:00:00Z' }),
  ]

  it('"mine" traz só as atribuídas a mim', () => {
    expect(filterConversations(list, { filter: 'mine', currentUserId: me }).map((c) => c.id)).toEqual(['a'])
  })
  it('"unassigned" traz só as sem responsável', () => {
    expect(filterConversations(list, { filter: 'unassigned', currentUserId: me }).map((c) => c.id)).toEqual(['c'])
  })
  it('"all" traz tudo, ordenado por lastMessageAt desc com nulls por último', () => {
    expect(filterConversations(list, { filter: 'all', currentUserId: me }).map((c) => c.id)).toEqual(['b', 'a', 'c'])
  })
  it('desempata por createdAt desc quando lastMessageAt é igual/ausente', () => {
    const two = [
      base({ id: 'x', lastMessageAt: null, createdAt: '2026-08-01T00:00:00Z' }),
      base({ id: 'y', lastMessageAt: null, createdAt: '2026-08-09T00:00:00Z' }),
    ]
    expect(filterConversations(two, { filter: 'all', currentUserId: me }).map((c) => c.id)).toEqual(['y', 'x'])
  })

  it('achado 4: conversa fechada fica de fora de "mine"/"unassigned"/"all"', () => {
    const withClosed = [
      base({ id: 'aberta', assigneeId: me, lastMessageAt: '2026-08-10T00:00:00Z' }),
      base({ id: 'fechada-minha', assigneeId: me, status: 'closed', lastMessageAt: '2026-08-11T00:00:00Z' }),
      base({ id: 'fechada-sem-dono', assigneeId: null, status: 'closed', lastMessageAt: '2026-08-12T00:00:00Z' }),
    ]
    expect(filterConversations(withClosed, { filter: 'mine', currentUserId: me }).map((c) => c.id)).toEqual(['aberta'])
    expect(filterConversations(withClosed, { filter: 'unassigned', currentUserId: me }).map((c) => c.id)).toEqual([])
    expect(filterConversations(withClosed, { filter: 'all', currentUserId: me }).map((c) => c.id)).toEqual(['aberta'])
  })

  it('achado 4: filtro "archived" traz só as fechadas, ainda ordenadas por lastMessageAt desc', () => {
    const withClosed = [
      base({ id: 'aberta', assigneeId: me, lastMessageAt: '2026-08-10T00:00:00Z' }),
      base({ id: 'fechada-antiga', status: 'closed', lastMessageAt: '2026-08-05T00:00:00Z' }),
      base({ id: 'fechada-nova', status: 'closed', lastMessageAt: '2026-08-12T00:00:00Z' }),
    ]
    expect(filterConversations(withClosed, { filter: 'archived', currentUserId: me }).map((c) => c.id))
      .toEqual(['fechada-nova', 'fechada-antiga'])
  })
})

describe('totalUnread', () => {
  it('soma unreadCount', () => {
    expect(totalUnread([{ unreadCount: 2 }, { unreadCount: 0 }, { unreadCount: 5 }])).toBe(7)
  })
})

describe('CHANNEL_LABELS / CHANNEL_ORDER', () => {
  it('todo canal tem rótulo e o ORDER cobre todos', () => {
    for (const ch of CHANNEL_ORDER) expect(CHANNEL_LABELS[ch]).toBeTruthy()
    expect(CHANNEL_ORDER).toHaveLength(7)
  })
  it('todo canal tem um ícone distinto (sem dois canais compartilhando o mesmo ícone)', () => {
    const icons = CHANNEL_ORDER.map((ch) => CHANNEL_ICONS[ch])
    expect(new Set(icons).size).toBe(CHANNEL_ORDER.length)
  })
})
