import { describe, it, expect } from 'vitest'
import { createGoalWithClient, updateGoalWithClient } from '@/server/goals'
import { createOrganizationWithClient } from '@/server/organizations'

import { takeIdentity } from '../helpers/supabase'

describe('updateGoalWithClient — coerência de período em update parcial', () => {
  it('recusa update parcial que torna o período incoerente, em português', async () => {
    const identity = await takeIdentity()
    const client = identity.client
    const org = await createOrganizationWithClient(client, `Goals Validation ${Date.now()}`)

    // Meta existente: 2026-09-01 a 2026-09-30.
    const { id: goalId } = await createGoalWithClient(
      client,
      {
        organizationId: org.id,
        metric: 'revenue_won',
        targetValue: 1000,
        periodStart: '2026-09-01',
        periodEnd: '2026-09-30',
        scopeType: 'organization',
      },
      identity.id,
    )

    // O patch move só o fim para antes do início.
    await expect(
      updateGoalWithClient(client, goalId, { periodEnd: '2026-08-01' }),
    ).rejects.toThrow(/período|periodo/i)
  }, 30_000)
})
