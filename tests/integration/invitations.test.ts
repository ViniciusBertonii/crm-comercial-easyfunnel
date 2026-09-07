// tests/integration/invitations.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createOrganizationWithClient } from '@/server/organizations'
import { inviteMemberWithClient, acceptInvitationWithClient } from '@/server/invitations'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function signedInClient(email: string) {
  const { error: createError } = await admin.auth.admin.createUser({
    email,
    password: 'senha-teste-123',
    email_confirm: true,
  })

  if (createError) {
    // O e-mail já pode ter sido registrado por um convite real enviado via
    // admin.auth.admin.inviteUserByEmail (disparado por inviteMemberWithClient),
    // que cria o usuário no Auth sem senha utilizável neste teste. Nesse caso,
    // localizamos o usuário já existente e definimos a senha conhecida nele.
    const { data: usersPage } = await admin.auth.admin.listUsers({ perPage: 10000 })
    const existingUser = usersPage.users.find((user) => user.email === email)
    if (existingUser) {
      await admin.auth.admin.updateUserById(existingUser.id, {
        password: 'senha-teste-123',
        email_confirm: true,
      })
    }
  }

  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  await client.auth.signInWithPassword({ email, password: 'senha-teste-123' })
  return client
}

describe('convite de membro', () => {
  it('admin convida, convidado aceita e recebe o papel correto', async () => {
    const suffix = Date.now()
    const adminClient = await signedInClient(`admin-${suffix}@teste.local`)
    const organization = await createOrganizationWithClient(adminClient, 'Empresa Convite')

    // ESTE TESTE SÓ PASSA COM SMTP PRÓPRIO CONFIGURADO (ex.: Resend) no projeto Supabase.
    //
    // `inviteUserByEmail` usa o serviço de e-mail EMBUTIDO do Supabase enquanto não houver SMTP
    // customizado, e a documentação é explícita: "Unless you configure a custom SMTP server for
    // your project, Supabase Auth will refuse to deliver messages to addresses that are not part
    // of the project's team". Ou seja, qualquer convidado que não esteja na equipe do projeto é
    // recusado com `400: Email address ... is invalid` — mensagem enganosa, porque o endereço não
    // tem nada de errado. `@teste.local` falhava por isso, e `@example.com` também.
    //
    // Mantido `@example.com` (reservado pela RFC 2606, nunca entrega a ninguém de verdade) porque
    // é o endereço correto para um teste assim que o SMTP existir. Os demais e-mails deste arquivo
    // seguem em `@teste.local` porque vão pela API admin (`createUser`), que não envia nada.
    const invitedEmail = `convidado-${suffix}@example.com`
    const invitation = await inviteMemberWithClient(adminClient, organization.id, invitedEmail, 'sdr')

    const invitedClient = await signedInClient(invitedEmail)
    const membership = await acceptInvitationWithClient(invitedClient, invitation.token)

    expect(membership.role).toBe('sdr')
    expect(membership.organization_id).toBe(organization.id)
  })

  it('nao admin nao consegue convidar', async () => {
    const suffix = Date.now()
    const nonAdminClient = await signedInClient(`membro-comum-${suffix}@teste.local`)

    await expect(
      inviteMemberWithClient(nonAdminClient, '00000000-0000-0000-0000-000000000000', 'x@teste.local', 'vendedor')
    ).rejects.toThrow()
  })
})
