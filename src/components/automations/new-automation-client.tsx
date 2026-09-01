'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { TriggerPickerDialog } from '@/components/automations/trigger-picker-dialog'
import { createAutomation } from '@/server/automations.actions'
import type { AutomationGraph, AutomationTriggerType } from '@/lib/automation-graph'

const EMPTY_GRAPH: AutomationGraph = {
  nodes: [{ id: 'trigger', type: 'trigger', position: { x: 250, y: 50 }, data: {} }],
  edges: [],
}

export function NewAutomationClient({ organizationId }: { organizationId: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(true)

  useEffect(() => {
    if (!open) router.push('/automations')
  }, [open, router])

  async function handleCreate(input: {
    name: string; triggerType: AutomationTriggerType; triggerConfig: Record<string, unknown>
  }) {
    const result = await createAutomation(organizationId, { ...input, graph: EMPTY_GRAPH })
    if (!result.ok) return { ok: false as const, message: result.message }
    router.push(`/automations/${result.data.id}`)
    return { ok: true as const, id: result.data.id }
  }

  return <TriggerPickerDialog open={open} onOpenChange={setOpen} onCreate={handleCreate} />
}
