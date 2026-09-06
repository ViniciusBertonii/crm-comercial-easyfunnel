import { describe, it, expect } from 'vitest'
import { truncatePreview } from '@/lib/conversation-types'

describe('truncatePreview', () => {
  it('corta em 120 caracteres e acrescenta reticências', () => {
    expect(truncatePreview('a'.repeat(200))).toEqual('a'.repeat(120) + '…')
  })
  it('deixa mensagens curtas intactas, sem reticências', () => {
    expect(truncatePreview('curta')).toEqual('curta')
  })
  it('não quebra em string vazia', () => {
    expect(truncatePreview('')).toEqual('')
  })
})
