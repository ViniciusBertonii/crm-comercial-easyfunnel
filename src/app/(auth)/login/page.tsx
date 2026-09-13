import { Suspense } from 'react'
import { LoginForm } from '@/components/auth/login-form'

export default function LoginPage() {
  return (
    <div className="flex flex-col items-center gap-6">
      <h1 className="text-lg font-semibold text-texto-forte">Entrar no EasyFunnel CRM</h1>
      <Suspense>
        <LoginForm />
      </Suspense>
    </div>
  )
}
