'use server'

import { createClient } from '@/lib/supabase/server'
import { acceptInvitationWithClient, inviteMemberWithClient } from './invitations'
import type { MembershipRole } from './invitations'

export async function inviteMember(organizationId: string, email: string, role: MembershipRole) {
  const supabase = await createClient()
  return inviteMemberWithClient(supabase, organizationId, email, role)
}

export async function acceptInvitation(token: string) {
  const supabase = await createClient()
  return acceptInvitationWithClient(supabase, token)
}
