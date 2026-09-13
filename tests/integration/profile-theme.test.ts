import { describe, it, expect } from 'vitest'
import { getUserThemeWithClient, setUserThemeWithClient } from '@/server/theme'
import { takeIdentity, adminClient } from '../helpers/supabase'

describe('profiles.ui_theme', () => {
  it('começa no escuro e o próprio usuário troca para claro e volta', async () => {
    const identity = await takeIdentity()
    await adminClient().from('profiles').update({ ui_theme: 'dark' }).eq('id', identity.id)

    expect(await getUserThemeWithClient(identity.client, identity.id)).toBe('dark')
    await setUserThemeWithClient(identity.client, identity.id, 'light')
    expect(await getUserThemeWithClient(identity.client, identity.id)).toBe('light')
    await setUserThemeWithClient(identity.client, identity.id, 'dark')
    expect(await getUserThemeWithClient(identity.client, identity.id)).toBe('dark')
  })

  it('um usuário não consegue trocar o tema de outro, mesmo chamando a API direto', async () => {
    const a = await takeIdentity()
    const b = await takeIdentity()
    await adminClient().from('profiles').update({ ui_theme: 'dark' }).eq('id', b.id)

    await expect(setUserThemeWithClient(a.client, b.id, 'light')).rejects.toThrow('Não foi possível salvar o tema.')
    const { data } = await adminClient().from('profiles').select('ui_theme').eq('id', b.id).single()
    expect(data!.ui_theme).toBe('dark')
  })

  it('o banco recusa valor de tema inválido', async () => {
    const identity = await takeIdentity()
    const { error } = await identity.client.from('profiles').update({ ui_theme: 'roxo' }).eq('id', identity.id)
    expect(error?.code).toBe('23514')
  })
})
