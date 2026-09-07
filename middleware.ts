import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// `/definir-senha` e `/recuperar-senha` precisam ser públicas: quem chega por um link de
// recuperação ou de convite ainda não tem cookie de sessão (os tokens vêm no fragmento da
// URL, que o servidor nem enxerga), então o middleware mandaria a pessoa para o login —
// exatamente o beco sem saída que essas telas existem para resolver.
const PUBLIC_PATHS = ['/login', '/signup', '/invite', '/definir-senha', '/recuperar-senha']

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((path) => pathname.startsWith(path))
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()
  const pathIsPublic = isPublicPath(request.nextUrl.pathname)

  if (!user && !pathIsPublic) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  if (user && (request.nextUrl.pathname === '/login' || request.nextUrl.pathname === '/signup')) {
    return NextResponse.redirect(new URL('/', request.url))
  }

  return response
}

export const config = {
  // `api/automations` fica FORA do middleware: essa rota é chamada pelo `pg_cron` via `pg_net`,
  // que autentica pelo header `x-automation-secret` (a própria rota valida) e não tem cookie de
  // sessão nenhum. Enquanto ela era interceptada, o middleware devolvia 307 para /login mesmo
  // com o secret correto — descoberto no primeiro deploy real, com as automações silenciosamente
  // mortas em produção. Excluir no matcher (e não só em PUBLIC_PATHS) também evita rodar
  // `supabase.auth.getUser()` a cada minuto para uma requisição que nunca terá sessão.
  matcher: [
    '/((?!api/automations|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
