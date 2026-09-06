// tests/integration/report-filters-pipeline-validation.test.ts
import { describe, it, expect } from 'vitest'
import { createOrganizationWithClient } from '@/server/organizations'
import { createDefaultPipelineWithClient } from '@/server/pipelines'
import { resolveReportFilters } from '@/server/reports/filters'
import { adminClient, takeIdentity } from '../helpers/supabase'

describe('resolveReportFilters — pipelineId cross-org', () => {
  it('ignora pipelineId que não pertence à organização do viewer', async () => {
    const admin = adminClient()
    const ownerA = await takeIdentity()
    const ownerB = await takeIdentity()

    const orgA = await createOrganizationWithClient(ownerA.client, `PipeA ${Date.now()}`)
    const orgB = await createOrganizationWithClient(ownerB.client, `PipeB ${Date.now()}`)
    const pipelineB = await createDefaultPipelineWithClient(admin, orgB.id, 'Pipeline B')

    const filters = await resolveReportFilters(
      ownerA.client,
      { pipeline: pipelineB.id },
      { viewerId: ownerA.id, role: 'admin', organizationId: orgA.id },
    )

    expect(filters.pipelineId).toBeNull()
  }, 30_000)
})
