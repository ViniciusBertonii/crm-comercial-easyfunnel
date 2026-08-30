'use server'

import { createClient } from '@/lib/supabase/server'
import { acceptInvitationWithClient, inviteMemberWithClient } from './invitations'
import type { MembershipRole } from './invitations'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type Invitation = Database['public']['Tables']['invitations']['Row']
type Membership = Database['public']['Tables']['memberships']['Row']

export async function inviteMember(
  organizationId: string,
  email: string,
  role: MembershipRole
): Promise<ActionResult<Invitation>> {
  try {
    const supabase = await createClient()
    const data = await inviteMemberWithClient(supabase, organizationId, email, role)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function acceptInvitation(token: string): Promise<ActionResult<Membership>> {
  try {
    const supabase = await createClient()
    const data = await acceptInvitationWithClient(supabase, token)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
