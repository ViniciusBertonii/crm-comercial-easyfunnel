import Link from 'next/link'

// Página 404 do root: renderiza dentro do root layout (src/app/layout.tsx), então herda
// data-theme e as fontes do <html> — não é o 404 padrão do Next.js (que só segue
// prefers-color-scheme do SO e ignora o tema da aplicação).
export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-fundo text-center">
      <span className="font-mono text-[11px] tracking-[0.12em] text-texto-apagado">ERRO 404</span>
      <h1 className="text-2xl font-extrabold tracking-tight text-texto-forte">Página não encontrada</h1>
      <p className="text-texto-suave">O endereço pode estar errado, ou o registro foi removido.</p>
      <Link
        href="/"
        className="mt-2 inline-flex h-8 items-center rounded-sm bg-destaque px-3 font-bold text-sobre-destaque hover:bg-destaque/90"
      >
        Voltar ao início
      </Link>
    </div>
  )
}
