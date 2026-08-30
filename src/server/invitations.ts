import type { SupabaseClient } from '@supabase/supabase-js'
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
  const { error: inviteEmailError } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/invite/${invitation!.token}`,
  })

  // "email_exists" não é uma falha real: a pessoa já tem conta na plataforma
  // (fluxo normal em multi-tenant — convidar alguém para uma segunda
  // organização) e o link do convite continua válido para ela usar.
  if (inviteEmailError && inviteEmailError.code !== 'email_exists') {
    throw new Error('Não foi possível enviar o convite por e-mail. Tente novamente.')
  }

  return invitation!
}

export async function acceptInvitationWithClient(supabase: SupabaseClient<Database>, token: string) {
  const { data, error } = await supabase.rpc('accept_invitation', { p_token: token })
  if (error) throw new Error(error.message)
  return data!
}
