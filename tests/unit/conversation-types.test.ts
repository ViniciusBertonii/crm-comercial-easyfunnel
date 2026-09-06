import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'
import type { MessageDirection, ConversationStatus } from '@/lib/conversation-types'

describe('tipos de Conversas', () => {
  it('os enums vivem num módulo compartilhado', () => {
    const d: MessageDirection = 'inbound'
    const s: ConversationStatus = 'open'
    expect([d, s]).toEqual(['inbound', 'open'])
  })

  it('nenhum consumidor repete os literais inline', () => {
    for (const f of ['src/server/conversations.ts', 'src/server/conversation-timeline.ts']) {
      const src = readFileSync(path.resolve(f), 'utf8')
      expect(src).not.toMatch(/direction: 'inbound' \| 'outbound'/)
    }
  })

  it('getConversationThreadWithClient não devolve mais o campo morto', () => {
    const src = readFileSync(path.resolve('src/server/conversations.ts'), 'utf8')
    expect(src).not.toMatch(/return \{[^}]*conversation,/)
  })
})
