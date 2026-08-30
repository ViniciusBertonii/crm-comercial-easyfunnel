import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Database } from '@/types/database.types'

export type MembershipRole = Database['public']['Enums']['membership_role']

export async function inviteMemberWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  email: string,
  role: MembershipRole
) {
  const { data: invitation, error } = await supabase.rpc('create_invitation', {
    p_organization_id: organizationId,
    p_email: email,
    p_role: role,
  })

  if (error) throw new Error('Não foi possível criar o convite. Verifique se você é administrador.')

  const admin = createAdminClient()
  await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/invite/${invitation!.token}`,
  })

  return invitation!
}

export async function inviteMember(organizationId: string, email: string, role: MembershipRole) {
  'use server'
  const supabase = await createClient()
  return inviteMemberWithClient(supabase, organizationId, email, role)
}

export async function acceptInvitationWithClient(supabase: SupabaseClient<Database>, token: string) {
  const { data, error } = await supabase.rpc('accept_invitation', { p_token: token })
  if (error) throw new Error(error.message)
  return data!
}

export async function acceptInvitation(token: string) {
  'use server'
  const supabase = await createClient()
  return acceptInvitationWithClient(supabase, token)
}
