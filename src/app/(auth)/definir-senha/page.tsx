import { Suspense } from 'react'
import { SetPasswordForm } from '@/components/auth/set-password-form'

export default function SetPasswordPage() {
  return (
    <div className="flex flex-col items-center gap-6">
      <h1 className="text-lg font-semibold text-texto-forte">Defina sua senha</h1>
      <Suspense>
        <SetPasswordForm />
      </Suspense>
    </div>
  )
}
