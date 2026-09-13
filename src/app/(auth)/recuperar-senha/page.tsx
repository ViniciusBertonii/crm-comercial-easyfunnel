import { ResetPasswordForm } from '@/components/auth/reset-password-form'

export default function ResetPasswordPage() {
  return (
    <div className="flex flex-col items-center gap-6">
      <h1 className="text-lg font-semibold text-texto-forte">Recuperar acesso</h1>
      <ResetPasswordForm />
    </div>
  )
}
