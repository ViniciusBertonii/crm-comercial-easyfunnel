import { describe, it, expect } from 'vitest'
import { createOrganizationWithClient } from '@/server/organizations'
import {
  listTeamsWithClient, createTeamWithClient, addTeamMemberWithClient,
  removeTeamMemberWithClient, deleteTeamWithClient, resolveTeamMemberIdsWithClient,
} from '@/server/teams'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('teams server layer', () => {
  it('cria time, adiciona/remove membros, lista com nomes, resolve memberIds', async () => {
    const s = Date.now()
    await createConfirmedUser(`tsl-admin-${s}@teste.local`)
    const a = await signIn(`tsl-admin-${s}@teste.local`)
    const org = await createOrganizationWithClient(a, 'TSL Org')
    const { data: m } = await a.from('memberships').select('user_id').eq('organization_id', org.id).single()

    const team = await createTeamWithClient(a, org.id, 'Closers')
    await addTeamMemberWithClient(a, team.id, m!.user_id)

    const listed = await listTeamsWithClient(a, org.id)
    expect(listed).toHaveLength(1)
    expect(listed[0].members.map((x) => x.userId)).toEqual([m!.user_id])

    expect(await resolveTeamMemberIdsWithClient(a, team.id)).toEqual([m!.user_id])

    await removeTeamMemberWithClient(a, team.id, m!.user_id)
    expect((await listTeamsWithClient(a, org.id))[0].members).toEqual([])

    await deleteTeamWithClient(a, team.id)
    expect(await listTeamsWithClient(a, org.id)).toEqual([])
  }, 15_000)
})
