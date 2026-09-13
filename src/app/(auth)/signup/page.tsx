import { SignupForm } from '@/components/auth/signup-form'

export default function SignupPage() {
  return (
    <div className="flex flex-col items-center gap-6">
      <h1 className="text-lg font-semibold text-texto-forte">Crie sua conta no EasyFunnel CRM</h1>
      <SignupForm />
    </div>
  )
}
