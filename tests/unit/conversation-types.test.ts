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

  it('ConversationStatus e MessageDirection têm fonte única: derivada do banco, não literal solto', () => {
    // Trava a fonte única: conversation-types.ts não pode redeclarar os dois nomes como union de
    // literais soltos (`'inbound' | 'outbound'`, `'open' | 'closed'`) — isso reintroduziria uma
    // segunda fonte de verdade que diverge em silêncio de um `alter type` no Postgres, porque o
    // `tsc` não acusa dois tipos homônimos estruturalmente iguais. A única fonte permitida é
    // `src/lib/conversations.ts`, que deriva ambos de `Database['public']['Enums']`.
    const src = readFileSync(path.resolve('src/lib/conversation-types.ts'), 'utf8')
    expect(src).not.toMatch(/type MessageDirection\s*=\s*'inbound'/)
    expect(src).not.toMatch(/type ConversationStatus\s*=\s*'open'/)
    expect(src).toMatch(/from ['"]@\/lib\/conversations['"]/)
  })
})
